/**
 * 사장님 전용 방문·활동 통계 (관리자 #admin 화면용)
 *
 * - 방문 집계: HTML 페이지 GET 요청마다 '접속 수'를 세고, 같은 날 같은 IP(해시)는
 *   '방문자' 1명으로 셉니다. IP는 원문을 저장하지 않고 하루 단위 해시로만 보관합니다.
 * - 활동 집계: 서버 API에서 일어난 기능 이용(견적·엑셀·입찰 등)과 화면에서 보내는
 *   버튼 클릭 이벤트(/api/track)를 이름별로 셉니다.
 * - 순수 외부 고객 / 관리자·점검 분리 (2026-12-12부터):
 *   · 관리자·점검 = ①#admin에 들어온 브라우저(관리자 세션 쿠키 또는 admin_device 쿠키)
 *     ②자동 점검·봇 User-Agent(curl·python·HeadlessChrome·Playwright·Pickle·KeepAlive 등)
 *     ③내부 점검 헤더(x-internal-audit: 1)
 *   · 그 밖의 일반 브라우저 접속만 '순수 외부 고객'으로 셉니다.
 *   · 분리 이전 날짜는 나눈 값이 없으므로 '기존 합산'으로 그대로 둡니다.
 * - 보관: ①프로세스 메모리 ②JSON 파일(data/analytics.json) ③외부 저장소(Firebase Firestore).
 *   Render 무료 플랜은 재배포·재시작·절전 때 파일이 사라지므로, 45초에 한 번(그리고
 *   종료 신호를 받을 때) Firestore에 조용히 저장하고 서버가 켜질 때 다시 불러옵니다.
 *   덕분에 재배포를 해도 누적 숫자가 그대로 이어집니다.
 * - 관리자 인증: process.env.ADMIN_PASSWORD 하나로만 로그인합니다.
 *   비밀번호 값은 코드·로그·응답 어디에도 남기지 않습니다.
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { AsyncLocalStorage } from "async_hooks";
import type { Express, NextFunction, Request, RequestHandler, Response } from "express";
import {
  asRecord,
  mergeCountObjects,
  mergeStringSets,
  startStatsSync,
  type StatsSync,
} from "./stats-sync";

type DayRecord = {
  /** 전체 접속 수(고객 + 관리자·점검 사람. 자동 점검·봇은 따로 셈) */
  hits: number;
  /** 전체 방문자 해시(고객 + 관리자·점검 사람) */
  visitors: string[];
  /** 고객이 쓴 기능 이용 횟수(분리 이후에는 관리자·점검 몫은 internalEvents로) */
  events: Record<string, number>;
  /** ── 아래는 2026-12-12 분리 집계 이후에만 채워집니다 ── */
  customerHits?: number;
  customerVisitors?: string[];
  adminHits?: number;
  adminVisitors?: string[];
  /** 자동 점검·봇(합계에는 넣지 않고 참고용으로만 셈) */
  autoHits?: number;
  autoVisitors?: string[];
  /** 관리자·점검에서 일어난 기능 이용 */
  internalEvents?: Record<string, number>;
  /**
   * 2026-12-17부터: 날짜와 무관하게 같은 손님(IP)을 알아보는 해시.
   * '오늘 처음 방문한 신규 고객'을 세는 데에만 씁니다(순수 외부 고객만 기록).
   */
  customerUids?: string[];
  /**
   * 2026-12-24부터: 순수 외부 고객이 어디에서 들어왔는지(방문 1회마다 하나).
   * 주소의 utm_source 또는 Referer 호스트만 보고 짧은 이름으로 묶습니다.
   * 예: { naver: 12, instagram: 3, direct: 8, "site:example.com": 1 }
   */
  sources?: Record<string, number>;
  /**
   * 2027-01-02 반복 접속 필터: 그날 방문자 해시별 페이지 접속 수.
   * 짧은 시간에 너무 많이 다시 열거나(5분에 15회↑) 하루 20회↑이면서 기능 이벤트가 0건인
   * 방문자를 자동·반복 접속(auto)으로 분류하는 데만 씁니다.
   */
  visitorHitCounts?: Record<string, number>;
  /** 반복 패턴으로 자동(auto) 분류된 방문자 해시(그날) */
  autoRepeatVisitors?: string[];
  /** 기능 이벤트를 1건 이상 실행한 고객 방문자 해시(그날) — 이 손님은 절대 반복 접속으로 보내지 않음 */
  activeVisitors?: string[];
};

type Store = {
  salt: string;
  startedAt: string;
  /** 분리 집계를 시작한 시각(ISO). 이 날짜 이전 기록은 '기존 합산'입니다. */
  splitStartedAt?: string;
  /** 첫 방문 신규 고객 판별(날짜 무관 방문자 해시)을 시작한 시각(ISO) */
  uidTrackedFrom?: string;
  days: Record<string, DayRecord>;
};

export type AdminAnalytics = {
  event: (name: string) => void;
  /** 외부 저장소에서 누적 통계를 불러오는 작업(서버가 켜질 때 완료를 기다리는 데 쓴다). */
  ready: Promise<void>;
  /** 관리자 세션 쿠키를 확인하는 미들웨어 — 다른 관리자 전용 라우트에서 재사용한다. */
  requireAdmin: RequestHandler;
};

const KEEP_DAYS = 62;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_SESSIONS = 200;
/** '이 브라우저는 관리자·점검용' 표시를 유지하는 쿠키 이름 */
const DEVICE_COOKIE = "admin_device";
const DEVICE_COOKIE_DAYS = 400;

const BOT_RE =
  /bot|crawl|spider|slurp|preview|headless|monitor|uptime|pingdom|gtmetrix|lighthouse|curl|wget|python-requests|python-urllib|go-http-client|node-fetch|axios|okhttp|facebookexternalhit|kakaotalk-scrap|yeti|daumoa|bingpreview|google-inspection|adsbot|mediapartners/i;
/** 자동 점검용(절전 방지 크론·모니터링 스크립트) User-Agent 표시 */
const AUTO_CHECK_RE = /pickle|keepalive|render[-_ ]?check|healthcheck|statuscake|freshping|updown|site24x7/i;

type TrafficKind = "customer" | "admin" | "auto";

type TrafficContext = { kind: TrafficKind; visitorHash?: string; stableUid?: string };

/** 요청 하나가 처리되는 동안 '이 요청이 누구의 것인지'를 기억합니다(기능 이용 집계 분리용). */
const trafficContext = new AsyncLocalStorage<TrafficContext>();

/** 한국 시간(Asia/Seoul) 기준 날짜 키 */
export function kstDateKey(offsetDays = 0, now = new Date()): string {
  const t = new Date(now.getTime() + 9 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000);
  return t.toISOString().slice(0, 10);
}

function emptyDay(): DayRecord {
  return { hits: 0, visitors: [], events: {} };
}

function sanitizeEventName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  if (!/^[a-z0-9_:]{2,48}$/.test(v)) return null;
  return v;
}

/** 유입경로 분류용 별칭 표 — utm_source 값과 Referer 호스트에 함께 씁니다. */
const SOURCE_ALIASES: Array<[RegExp, string]> = [
  [/naver|blog\.me/, "naver"],
  [/instagram|insta|(^|[^a-z])ig([^a-z]|$)/, "instagram"],
  [/threads/, "threads"],
  [/youtube|youtu\.be|(^|[^a-z])yt([^a-z]|$)/, "youtube"],
  [/google|gclid/, "google"],
  [/tiktok/, "tiktok"],
  [/daum/, "daum"],
  [/kakao/, "kakao"],
  [/facebook|(^|[^a-z])fb([^a-z]|$)|meta\.com/, "facebook"],
  [/twitter|(^|[^a-z])x\.com/, "x"],
  [/band\.us|bandapp|(^|[^a-z])band([^a-z]|$)/, "band"],
  [/bing/, "bing"],
  [/tistory/, "tistory"],
  [/coupang/, "coupang"],
  [/disquiet/, "disquiet"],
  [/saaskr/, "saaskr"],
  [/pyeonhan|pyenhan|편한24|편한/, "pyeonhan24"],
  [/pinda|핀다/, "pinda24"],
  [/aipida/, "aipida"],
];

/** 알려진 유입처면 짧은 이름을, 처음 보는 곳이면 null을 돌려줍니다. */
function knownSourceName(text: string): string | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  for (const [re, name] of SOURCE_ALIASES) {
    if (re.test(t)) return name;
  }
  return null;
}

/**
 * 이 페이지 방문의 유입경로를 분류합니다.
 * 우선순위: 주소의 utm_source → Referer 호스트 → 직접 방문(direct).
 * 같은 사이트 안에서 옮겨 온 경우(자체 호스트 Referer)는 유입경로로 세지 않도록 null.
 */
function classifySource(req: Request): string | null {
  try {
    let utm = "";
    let refParam = "";
    try {
      const u = new URL(req.originalUrl || req.url || "/", "http://local");
      utm = String(u.searchParams.get("utm_source") || "").trim().toLowerCase();
      refParam = String(u.searchParams.get("ref") || u.searchParams.get("referral") || "")
        .trim()
        .toLowerCase();
    } catch {
      utm = "";
      refParam = "";
    }
    if (utm) {
      const known = knownSourceName(utm);
      if (known) return known;
      const safeUtm = utm.replace(/[^a-z0-9._-]/g, "").slice(0, 30);
      return safeUtm ? `site:${safeUtm}` : "other";
    }
    // 제휴 전용 링크의 ?ref=pyeonhan24 같은 유입 코드
    if (refParam) {
      const known = knownSourceName(refParam);
      if (known) return known;
      const safeRef = refParam.replace(/[^a-z0-9._-]/g, "").slice(0, 30);
      return safeRef ? `ref:${safeRef}` : "other";
    }
    const ref = String(req.headers.referer || req.headers.referrer || "").trim();
    if (!ref) return "direct";
    let host = "";
    try {
      host = new URL(ref).hostname.toLowerCase().replace(/^www\./, "");
    } catch {
      return "direct";
    }
    if (!host) return "direct";
    const selfHosts = new Set([
      String(req.headers.host || "").toLowerCase().replace(/^www\./, ""),
      "jip.ojust.kr",
      "jip1-hnrh.onrender.com",
      "jip1.onrender.com",
    ]);
    if (selfHosts.has(host)) return null;
    const known = knownSourceName(host);
    if (known) return known;
    const safeHost = host.replace(/[^a-z0-9.-]/g, "").slice(0, 30).replace(/^\.+|\.+$/g, "");
    return safeHost ? `site:${safeHost}` : "other";
  } catch {
    return "direct";
  }
}

function clientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const raw = (first || "").split(",")[0].trim() || req.socket.remoteAddress || "0.0.0.0";
  return raw.replace(/^::ffff:/, "");
}

function isPageView(req: Request): boolean {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  const url = (req.originalUrl || req.url || "").split("?")[0];
  if (!url || url === "/") return true;
  if (url.startsWith("/api/") || url.startsWith("/assets/") || url.startsWith("/static/")) return false;
  if (/\.(?:png|jpe?g|gif|webp|avif|svg|ico|css|js|mjs|json|xml|txt|map|woff2?|ttf|otf|mp4|webm|mp3|wav|pdf|zip|html?)$/i.test(url)) {
    return false;
  }
  const accept = String(req.headers.accept || "");
  return accept.includes("text/html") || accept === "" || accept === "*/*";
}

function parseCookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  const raw = String(req.headers.cookie || "");
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function nowIso(): string {
  return new Date().toISOString();
}

function totalHits(days: Record<string, DayRecord> | undefined): number {
  let total = 0;
  for (const day of Object.values(days || {})) total += Number((day as DayRecord)?.hits) || 0;
  return total;
}

function pushUnique(list: string[], hash: string, limit = 20000): void {
  if (!list.includes(hash)) {
    list.push(hash);
    if (list.length > limit) list.splice(0, list.length - limit);
  }
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? (value as unknown[]).filter((v): v is string => typeof v === "string") : [];
}

/** 외부 저장소에서 읽은 스냅샷을 안전한 모양으로 정리합니다. */
function pickRemoteStore(raw: unknown, fallbackSalt: string): Store | null {
  const rec = asRecord(raw);
  const daysRaw = asRecord(rec.days);
  if (Object.keys(daysRaw).length === 0) return null;
  const days: Record<string, DayRecord> = {};
  for (const [key, value] of Object.entries(daysRaw)) {
    const day = asRecord(value);
    const pick: DayRecord = {
      hits: Number(day.hits) || 0,
      visitors: stringArray(day.visitors),
      events: mergeCountObjects({}, asRecord(day.events)),
    };
    if (day.customerHits !== undefined || day.customerVisitors !== undefined) {
      pick.customerHits = Number(day.customerHits) || 0;
      pick.customerVisitors = stringArray(day.customerVisitors);
    }
    if (day.adminHits !== undefined || day.adminVisitors !== undefined) {
      pick.adminHits = Number(day.adminHits) || 0;
      pick.adminVisitors = stringArray(day.adminVisitors);
    }
    if (day.autoHits !== undefined || day.autoVisitors !== undefined) {
      pick.autoHits = Number(day.autoHits) || 0;
      pick.autoVisitors = stringArray(day.autoVisitors);
    }
    if (day.internalEvents !== undefined) {
      pick.internalEvents = mergeCountObjects({}, asRecord(day.internalEvents));
    }
    if (day.customerUids !== undefined) {
      pick.customerUids = stringArray(day.customerUids);
    }
    if (day.sources !== undefined) {
      pick.sources = mergeCountObjects({}, asRecord(day.sources));
    }
    if (day.visitorHitCounts !== undefined) {
      const counts: Record<string, number> = {};
      for (const [k, v] of Object.entries(asRecord(day.visitorHitCounts))) {
        const n = Number(v) || 0;
        if (n > 0) counts[k] = n;
      }
      pick.visitorHitCounts = counts;
    }
    if (day.autoRepeatVisitors !== undefined) {
      pick.autoRepeatVisitors = stringArray(day.autoRepeatVisitors);
    }
    if (day.activeVisitors !== undefined) {
      pick.activeVisitors = stringArray(day.activeVisitors);
    }
    days[key] = pick;
  }
  return {
    salt:
      typeof rec.salt === "string" && rec.salt.length >= 8 ? rec.salt : fallbackSalt,
    startedAt: typeof rec.startedAt === "string" ? rec.startedAt : nowIso(),
    splitStartedAt: typeof rec.splitStartedAt === "string" ? rec.splitStartedAt : undefined,
    uidTrackedFrom: typeof rec.uidTrackedFrom === "string" ? rec.uidTrackedFrom : undefined,
    days,
  };
}

/** 두 날짜 기록을 합칩니다(분리 집계 값도 함께). */
function mergeDayRecord(localDay: DayRecord, remoteDay: DayRecord): DayRecord {
  const merged: DayRecord = {
    hits: Math.max(Number(localDay.hits) || 0, remoteDay.hits),
    visitors: mergeStringSets(localDay.visitors, remoteDay.visitors, 20000),
    events: mergeCountObjects(localDay.events, remoteDay.events),
  };
  const mergePart = (key: "customer" | "admin" | "auto") => {
    const lh = (localDay as any)[`${key}Hits`];
    const rh = (remoteDay as any)[`${key}Hits`];
    const lv = (localDay as any)[`${key}Visitors`];
    const rv = (remoteDay as any)[`${key}Visitors`];
    if (lh === undefined && rh === undefined && lv === undefined && rv === undefined) return;
    (merged as any)[`${key}Hits`] = Math.max(Number(lh) || 0, Number(rh) || 0);
    (merged as any)[`${key}Visitors`] = mergeStringSets(lv, rv, 20000);
  };
  mergePart("customer");
  mergePart("admin");
  mergePart("auto");
  if (localDay.internalEvents || remoteDay.internalEvents) {
    merged.internalEvents = mergeCountObjects(localDay.internalEvents, remoteDay.internalEvents);
  }
  if (localDay.customerUids !== undefined || remoteDay.customerUids !== undefined) {
    merged.customerUids = mergeStringSets(localDay.customerUids, remoteDay.customerUids, 20000);
  }
  if (localDay.sources !== undefined || remoteDay.sources !== undefined) {
    merged.sources = mergeCountObjects(localDay.sources, remoteDay.sources);
  }
  if (localDay.visitorHitCounts !== undefined || remoteDay.visitorHitCounts !== undefined) {
    const counts: Record<string, number> = {};
    for (const source of [localDay.visitorHitCounts || {}, remoteDay.visitorHitCounts || {}]) {
      for (const [k, v] of Object.entries(source)) {
        counts[k] = Math.max(counts[k] || 0, Number(v) || 0);
      }
    }
    merged.visitorHitCounts = counts;
  }
  if (localDay.autoRepeatVisitors !== undefined || remoteDay.autoRepeatVisitors !== undefined) {
    merged.autoRepeatVisitors = mergeStringSets(
      localDay.autoRepeatVisitors,
      remoteDay.autoRepeatVisitors,
      20000,
    );
  }
  if (localDay.activeVisitors !== undefined || remoteDay.activeVisitors !== undefined) {
    merged.activeVisitors = mergeStringSets(localDay.activeVisitors, remoteDay.activeVisitors, 20000);
  }
  return merged;
}

/**
 * 메모리(로컬) 통계와 외부 저장소 통계를 합칩니다.
 * - 같은 날은 접속 수·이벤트를 큰 쪽으로, 방문자는 합집합으로 둡니다(중복 없이 이어짐).
 * - 방문자 해시 기준(salt)이 다르면 해시를 합칠 수 없으므로 더 많이 쌓인 쪽을 그대로 씁니다.
 */
function mergeAnalyticsStore(local: Store, raw: unknown): Store | null {
  const remote = pickRemoteStore(raw, local.salt);
  if (!remote) return null;
  const localHits = totalHits(local.days);
  const remoteHits = totalHits(remote.days);
  const localDaysCount = Object.keys(local.days).length;
  if (localHits === 0 && localDaysCount === 0) {
    return { ...remote, uidTrackedFrom: remote.uidTrackedFrom || local.uidTrackedFrom };
  }
  if (remote.salt !== local.salt) {
    if (remoteHits >= localHits) {
      return { ...remote, uidTrackedFrom: remote.uidTrackedFrom || local.uidTrackedFrom };
    }
    return null;
  }
  const days: Record<string, DayRecord> = { ...local.days };
  for (const [key, remoteDay] of Object.entries(remote.days)) {
    const localDay = days[key];
    if (!localDay) {
      days[key] = remoteDay;
      continue;
    }
    days[key] = mergeDayRecord(localDay, remoteDay);
  }
  const keys = Object.keys(days).sort();
  while (keys.length > KEEP_DAYS) {
    const oldest = keys.shift();
    if (oldest) delete days[oldest];
  }
  const splitA = remote.splitStartedAt;
  const splitB = local.splitStartedAt;
  const splitStartedAt =
    splitA && splitB ? (splitA < splitB ? splitA : splitB) : splitA || splitB;
  const trackedA = remote.uidTrackedFrom;
  const trackedB = local.uidTrackedFrom;
  const uidTrackedFrom =
    trackedA && trackedB ? (trackedA < trackedB ? trackedA : trackedB) : trackedA || trackedB;
  return {
    salt: local.salt,
    startedAt:
      remote.startedAt && remote.startedAt < local.startedAt ? remote.startedAt : local.startedAt,
    splitStartedAt,
    uidTrackedFrom,
    days,
  };
}

export function createAdminAnalytics(
  app: Express,
  options: {
    siteTitle: string;
    cookieName: string;
    dataFile?: string;
    /** 외부 저장소 문서 이름 구분자(ojust / jip1 / mwodun) */
    site?: string;
  },
): AdminAnalytics {
  const siteTitle = options.siteTitle;
  const cookieName = options.cookieName;
  const dataFile =
    options.dataFile ||
    process.env.ANALYTICS_FILE ||
    path.join(process.cwd(), "data", "analytics.json");

  let store: Store = {
    salt: crypto.randomBytes(16).toString("hex"),
    startedAt: nowIso(),
    splitStartedAt: nowIso(),
    uidTrackedFrom: nowIso(),
    days: {},
  };
  let dirty = false;

  try {
    if (fs.existsSync(dataFile)) {
      const raw = JSON.parse(fs.readFileSync(dataFile, "utf-8"));
      if (raw && typeof raw === "object" && raw.days && typeof raw.days === "object") {
        store = {
          salt: typeof raw.salt === "string" && raw.salt.length >= 8 ? raw.salt : store.salt,
          startedAt: typeof raw.startedAt === "string" ? raw.startedAt : store.startedAt,
          splitStartedAt:
            typeof raw.splitStartedAt === "string" ? raw.splitStartedAt : store.splitStartedAt,
          uidTrackedFrom:
            typeof raw.uidTrackedFrom === "string" ? raw.uidTrackedFrom : store.uidTrackedFrom,
          days: raw.days,
        };
      }
    }
  } catch (err) {
    console.warn("[admin-analytics] 기존 통계 파일을 읽지 못했습니다:", (err as Error)?.message);
  }
  if (!store.splitStartedAt) store.splitStartedAt = nowIso();

  const persist = () => {
    if (!dirty) return;
    try {
      fs.mkdirSync(path.dirname(dataFile), { recursive: true });
      fs.writeFileSync(dataFile, JSON.stringify(store), "utf-8");
      dirty = false;
    } catch (err) {
      console.warn("[admin-analytics] 통계 저장 실패:", (err as Error)?.message);
    }
    // 외부 저장소에도 반영(실제 전송은 45초 주기 또는 종료 시).
    sync.markDirty();
  };

  // ── 영구 저장(외부 저장소) ─────────────────────────────────
  const sync: StatsSync = startStatsSync({
    site: options.site || "unknown",
    label: "[admin-analytics]",
    getPayload: () => ({
      salt: store.salt,
      startedAt: store.startedAt,
      splitStartedAt: store.splitStartedAt,
      uidTrackedFrom: store.uidTrackedFrom,
      days: store.days,
    }),
    onRemote: (payload) => {
      const merged = mergeAnalyticsStore(store, payload);
      if (!merged) return;
      store.salt = merged.salt;
      store.startedAt = merged.startedAt;
      store.splitStartedAt = merged.splitStartedAt || store.splitStartedAt;
      store.uidTrackedFrom = merged.uidTrackedFrom || store.uidTrackedFrom;
      store.days = merged.days;
      dirty = true;
    },
  });
  const ready = sync.hydrate();

  const prune = () => {
    const keys = Object.keys(store.days).sort();
    while (keys.length > KEEP_DAYS) {
      const oldest = keys.shift();
      if (oldest) delete store.days[oldest];
    }
  };

  const dayFor = (key: string): DayRecord => {
    if (!store.days[key]) {
      store.days[key] = emptyDay();
      prune();
    }
    return store.days[key];
  };

  // ── 반복 접속 필터 (2027-01-02) ────────────────────────────────
  // 같은 방문자가 짧은 시간(5분)에 15회 이상, 또는 하루에 20회 이상 페이지를 다시 열면서
  // 기능 이벤트를 한 번도 쓰지 않으면 자동·반복 접속(auto)으로 분류합니다.
  // 기능 이벤트를 1건이라도 실행한 손님(activeVisitors)과 소수 페이지뷰의 일반 손님은 건드리지 않습니다.
  const REPEAT_WINDOW_MS = 5 * 60 * 1000;
  const REPEAT_WINDOW_HITS = 15;
  const REPEAT_DAY_HITS = 20;
  const recentHitTimes = new Map<string, number[]>();
  const noteRecentHit = (key: string, now: number): number => {
    const list = (recentHitTimes.get(key) || []).filter((ts) => now - ts <= REPEAT_WINDOW_MS);
    list.push(now);
    recentHitTimes.set(key, list);
    if (recentHitTimes.size > 5000) {
      for (const [k, times] of recentHitTimes) {
        const last = times[times.length - 1];
        if (!last || now - last > REPEAT_WINDOW_MS) recentHitTimes.delete(k);
        if (recentHitTimes.size <= 2500) break;
      }
    }
    return list.length;
  };

  const noteVisitorHitCount = (day: DayRecord, visitorHash: string): number => {
    const counts = (day.visitorHitCounts = day.visitorHitCounts || {});
    const next = (Number(counts[visitorHash]) || 0) + 1;
    counts[visitorHash] = next;
    const keys = Object.keys(counts);
    if (keys.length > 5000) {
      for (const k of keys.slice(0, keys.length - 4000)) delete counts[k];
    }
    return next;
  };

  /** 반복 접속으로 판단된 방문자의 그동안 고객으로 세었던 히트를 auto로 옮깁니다. */
  const moveRepeatedVisitorToAuto = (
    day: DayRecord,
    visitorHash: string,
    stableUid: string | undefined,
    moveCount: number,
  ) => {
    const moved = Math.max(0, moveCount);
    if (moved > 0) {
      day.customerHits = Math.max(0, (Number(day.customerHits) || 0) - moved);
      day.hits = Math.max(0, (Number(day.hits) || 0) - moved);
      if (day.customerVisitors) {
        day.customerVisitors = day.customerVisitors.filter((h) => h !== visitorHash);
      }
      if (day.visitors) day.visitors = day.visitors.filter((h) => h !== visitorHash);
      if (stableUid && day.customerUids) {
        day.customerUids = day.customerUids.filter((u) => u !== stableUid);
      }
      day.autoHits = (Number(day.autoHits) || 0) + moved;
      pushUnique((day.autoVisitors = day.autoVisitors || []), visitorHash);
    }
    pushUnique((day.autoRepeatVisitors = day.autoRepeatVisitors || []), visitorHash);
  };

  /** 반복 접속으로 auto에 넣어 둔 방문자가 기능 이벤트를 실행하면 고객으로 되돌립니다(오탐 방지). */
  const promoteRepeatedVisitorToCustomer = (
    day: DayRecord,
    visitorHash: string | undefined,
    stableUid: string | undefined,
  ) => {
    if (!visitorHash) return;
    if (!(day.autoRepeatVisitors || []).includes(visitorHash)) {
      pushUnique((day.activeVisitors = day.activeVisitors || []), visitorHash);
      return;
    }
    const total = Math.max(0, Number(day.visitorHitCounts?.[visitorHash]) || 0);
    day.autoRepeatVisitors = (day.autoRepeatVisitors || []).filter((h) => h !== visitorHash);
    if (day.autoVisitors) day.autoVisitors = day.autoVisitors.filter((h) => h !== visitorHash);
    if (total > 0) {
      day.autoHits = Math.max(0, (Number(day.autoHits) || 0) - total);
      day.customerHits = (Number(day.customerHits) || 0) + total;
      day.hits = (Number(day.hits) || 0) + total;
      pushUnique((day.customerVisitors = day.customerVisitors || []), visitorHash);
      pushUnique(day.visitors, visitorHash);
      if (stableUid) pushUnique((day.customerUids = day.customerUids || []), stableUid);
    }
    pushUnique((day.activeVisitors = day.activeVisitors || []), visitorHash);
  };

  const recordEvent = (name: string, kindArg?: TrafficKind) => {
    try {
      const ctx = trafficContext.getStore();
      const kind = kindArg || ctx?.kind || "customer";
      const day = dayFor(kstDateKey());
      if (kind === "customer") {
        // 기능 이벤트를 실행한 손님은 반복 접속이 아니므로, 혹시 auto로 옮겨 두었으면 고객으로 되돌립니다.
        promoteRepeatedVisitorToCustomer(day, ctx?.visitorHash, ctx?.stableUid);
        day.events[name] = (day.events[name] || 0) + 1;
      } else {
        const bucket = (day.internalEvents = day.internalEvents || {});
        bucket[name] = (bucket[name] || 0) + 1;
      }
      dirty = true;
    } catch {
      /* 통계 집계 실패가 서비스 요청을 막지 않게 한다 */
    }
  };

  const visitorHashFor = (req: Request) =>
    crypto
      .createHash("sha256")
      .update(`${store.salt}|${kstDateKey()}|${clientIp(req)}`)
      .digest("hex")
      .slice(0, 20);

  /** 날짜를 넣지 않은 해시 — 다른 날에도 같은 손님인지 알아보는 용도(첫 방문 판별) */
  const stableVisitorHashFor = (req: Request) =>
    crypto
      .createHash("sha256")
      .update(`${store.salt}|uid|${clientIp(req)}`)
      .digest("hex")
      .slice(0, 20);

  /** 이 요청이 순수 외부 고객 / 관리자·점검(사람) / 자동 점검·봇 중 무엇인지 판별합니다. */
  const classify = (req: Request): TrafficKind => {
    if (String(req.headers["x-internal-audit"] || "").trim() === "1") return "admin";
    const ua = String(req.headers["user-agent"] || "");
    if (!ua) return "auto";
    if (BOT_RE.test(ua) || AUTO_CHECK_RE.test(ua)) return "auto";
    const cookies = parseCookies(req);
    if (cookies[DEVICE_COOKIE] === "1" || cookies[cookieName]) return "admin";
    return "customer";
  };

  // ── 페이지 방문 집계(고객 / 관리자·점검 / 자동 분리) ─────────────
  app.use((req: Request, _res: Response, next: NextFunction) => {
    let kind: TrafficKind = "customer";
    let visitorHash = "";
    let stableUid = "";
    try {
      kind = classify(req);
      visitorHash = visitorHashFor(req);
      stableUid = stableVisitorHashFor(req);
      if (isPageView(req)) {
        const dayKey = kstDateKey();
        const day = dayFor(dayKey);
        if (kind === "customer") {
          const prevCount = Number(day.visitorHitCounts?.[visitorHash]) || 0;
          const nextCount = noteVisitorHitCount(day, visitorHash);
          const now = Date.now();
          const recentCount = noteRecentHit(`${dayKey}|${visitorHash}`, now);
          if ((day.autoRepeatVisitors || []).includes(visitorHash)) {
            kind = "auto";
          } else if (!(day.activeVisitors || []).includes(visitorHash)) {
            // 기능 이벤트 0건인 방문자가 짧은 시간·하루 기준을 넘으면 반복 접속(auto)으로 분류합니다.
            if (recentCount >= REPEAT_WINDOW_HITS || nextCount >= REPEAT_DAY_HITS) {
              moveRepeatedVisitorToAuto(day, visitorHash, stableUid, prevCount);
              kind = "auto";
            }
          }
        }
        if (kind === "auto") {
          day.autoHits = (Number(day.autoHits) || 0) + 1;
          pushUnique((day.autoVisitors = day.autoVisitors || []), visitorHash);
        } else if (kind === "admin") {
          day.adminHits = (Number(day.adminHits) || 0) + 1;
          pushUnique((day.adminVisitors = day.adminVisitors || []), visitorHash);
          day.hits += 1;
          pushUnique(day.visitors, visitorHash);
        } else {
          day.customerHits = (Number(day.customerHits) || 0) + 1;
          pushUnique((day.customerVisitors = day.customerVisitors || []), visitorHash);
          pushUnique((day.customerUids = day.customerUids || []), stableUid);
          day.hits += 1;
          pushUnique(day.visitors, visitorHash);
          // 유입경로(referrer·utm_source) — 순수 외부 고객 페이지 방문에만 가볍게 기록
          const source = classifySource(req);
          if (source) {
            const sources = (day.sources = day.sources || {});
            // 처음 보는 외부 사이트 이름이 너무 많이 쌓이지 않게 60개까지만 남기고 나머지는 other
            const key = sources[source] !== undefined || Object.keys(sources).length < 60 ? source : "other";
            sources[key] = (Number(sources[key]) || 0) + 1;
          }
        }
        dirty = true;
      }
    } catch {
      /* ignore */
    }
    // 이 요청 동안 일어난 기능 이용(analytics.event)도 같은 분류로 셉니다.
    trafficContext.run({ kind, visitorHash, stableUid }, next);
  });

  setInterval(persist, 20000).unref?.();

  // ── 관리자 세션 ─────────────────────────────────────────────
  const sessions = new Map<string, number>();
  const authFails = new Map<string, { count: number; windowStart: number; lockedUntil: number }>();

  const failedState = (ip: string) => {
    const now = Date.now();
    let entry = authFails.get(ip);
    if (!entry) {
      entry = { count: 0, windowStart: now, lockedUntil: 0 };
      authFails.set(ip, entry);
    }
    if (now - entry.windowStart > 10 * 60 * 1000) {
      entry.count = 0;
      entry.windowStart = now;
    }
    return entry;
  };

  const envPassword = (): string => String(process.env.ADMIN_PASSWORD || "").trim();

  const passwordMatches = (candidate: string): boolean => {
    const expected = envPassword();
    if (!expected) return false;
    const a = crypto.createHash("sha256").update(candidate, "utf8").digest();
    const b = crypto.createHash("sha256").update(expected, "utf8").digest();
    return crypto.timingSafeEqual(a, b);
  };

  const isAuthed = (req: Request): boolean => {
    const token = parseCookies(req)[cookieName];
    if (!token) return false;
    const exp = sessions.get(token);
    if (!exp) return false;
    if (Date.now() > exp) {
      sessions.delete(token);
      return false;
    }
    return true;
  };

  const appendCookie = (req: Request, res: Response, cookie: string) => {
    const secure =
      String(req.headers["x-forwarded-proto"] || "").includes("https") || (req as any).secure === true;
    res.append("Set-Cookie", secure ? `${cookie}; Secure` : cookie);
  };

  const setCookie = (req: Request, res: Response, token: string) => {
    appendCookie(
      req,
      res,
      `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    );
  };

  const clearCookie = (req: Request, res: Response) => {
    appendCookie(req, res, `${cookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  };

  /** '이 브라우저는 관리자·점검용' 표시를 켜고 끕니다(화면에서도 읽을 수 있게 HttpOnly 아님). */
  const setDeviceCookie = (req: Request, res: Response, on: boolean) => {
    const maxAge = on ? DEVICE_COOKIE_DAYS * 24 * 60 * 60 : 0;
    appendCookie(req, res, `${DEVICE_COOKIE}=${on ? "1" : ""}; Path=/; SameSite=Lax; Max-Age=${maxAge}`);
  };

  /**
   * 방금 이 브라우저의 첫 페이지 접속이 '고객'으로 세어졌다면 오늘 몫을 관리자·점검으로 옮깁니다.
   * (하루 한 번만 — 같은 기기에서 다시 부르면 숫자가 줄지 않게)
   */
  const moveTodaysHitToInternal = (req: Request, res: Response) => {
    const todayKey = kstDateKey();
    const already = parseCookies(req)[`${DEVICE_COOKIE}_moved`];
    if (already === todayKey) return;
    const day = store.days[todayKey];
    if (!day) return;
    const visitorHash = visitorHashFor(req);
    const idx = (day.customerVisitors || []).indexOf(visitorHash);
    if (idx >= 0 && (Number(day.customerHits) || 0) > 0) {
      day.customerVisitors!.splice(idx, 1);
      day.customerHits = Math.max(0, (Number(day.customerHits) || 0) - 1);
      day.adminHits = (Number(day.adminHits) || 0) + 1;
      pushUnique((day.adminVisitors = day.adminVisitors || []), visitorHash);
      dirty = true;
    }
    appendCookie(req, res, `${DEVICE_COOKIE}_moved=${todayKey}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`);
  };

  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    if (!isAuthed(req)) {
      res.status(401).json({ ok: false, error: "로그인이 필요합니다." });
      return;
    }
    next();
  };

  app.get("/api/admin/auth-status", (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, site: siteTitle, configured: envPassword().length > 0 });
  });

  app.post("/api/admin/login", (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const ip = clientIp(req);
    const state = failedState(ip);
    if (state.lockedUntil > Date.now()) {
      const waitMin = Math.ceil((state.lockedUntil - Date.now()) / 60000);
      res.status(429).json({ ok: false, error: `비밀번호를 여러 번 틀렸습니다. ${waitMin}분 뒤에 다시 시도해 주세요.` });
      return;
    }
    if (!envPassword()) {
      res.status(503).json({
        ok: false,
        error: "서버에 관리자 비밀번호(ADMIN_PASSWORD)가 아직 설정되지 않았습니다.",
      });
      return;
    }
    const candidate = typeof req.body?.password === "string" ? req.body.password : "";
    if (!candidate || !passwordMatches(candidate)) {
      state.count += 1;
      if (state.count >= 5) state.lockedUntil = Date.now() + 10 * 60 * 1000;
      res.status(401).json({ ok: false, error: "비밀번호가 맞지 않습니다." });
      return;
    }
    state.count = 0;
    state.lockedUntil = 0;
    const token = crypto.randomBytes(32).toString("hex");
    if (sessions.size >= MAX_SESSIONS) {
      const now = Date.now();
      for (const [k, exp] of sessions) if (exp <= now) sessions.delete(k);
      if (sessions.size >= MAX_SESSIONS) sessions.clear();
    }
    sessions.set(token, Date.now() + SESSION_TTL_MS);
    setCookie(req, res, token);
    // 로그인한 브라우저는 #admin 밖의 일반 페이지 접속도 '관리자·점검'으로 셉니다.
    setDeviceCookie(req, res, true);
    moveTodaysHitToInternal(req, res);
    res.json({ ok: true, site: siteTitle });
  });

  // 앱 안의 기존 관리자 인증 창에서도 같은 비밀번호(process.env.ADMIN_PASSWORD)로 확인한다.
  app.post("/api/admin/verify", (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const ip = clientIp(req);
    const state = failedState(ip);
    if (state.lockedUntil > Date.now()) {
      const waitMin = Math.ceil((state.lockedUntil - Date.now()) / 60000);
      res.status(429).json({ ok: false, error: `비밀번호를 여러 번 틀렸습니다. ${waitMin}분 뒤에 다시 시도해 주세요.` });
      return;
    }
    if (!envPassword()) {
      res.status(503).json({
        ok: false,
        error: "서버에 관리자 비밀번호(ADMIN_PASSWORD)가 아직 설정되지 않았습니다.",
      });
      return;
    }
    const candidate = typeof req.body?.password === "string" ? req.body.password : "";
    if (!candidate || !passwordMatches(candidate)) {
      state.count += 1;
      if (state.count >= 5) state.lockedUntil = Date.now() + 10 * 60 * 1000;
      res.status(401).json({ ok: false, error: "비밀번호가 맞지 않습니다." });
      return;
    }
    state.count = 0;
    state.lockedUntil = 0;
    res.json({ ok: true });
  });

  /**
   * #admin 화면을 연 브라우저를 '관리자·점검'으로 표시/해제합니다.
   * - 로그인 전(#admin 첫 화면)에도 부를 수 있습니다. 이 브라우저의 집계에만 영향을 줍니다.
   */
  app.post("/api/admin/device", (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const internal = req.body?.internal !== false;
    setDeviceCookie(req, res, internal);
    if (internal) moveTodaysHitToInternal(req, res);
    res.json({ ok: true, internal });
  });

  app.post("/api/admin/logout", (req: Request, res: Response) => {
    const token = parseCookies(req)[cookieName];
    if (token) sessions.delete(token);
    clearCookie(req, res);
    res.json({ ok: true });
  });

  app.get("/api/admin/stats", requireAdmin, (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const today = kstDateKey();

    type Totals = { visitors: number; hits: number };
    const pickPart = (key: string, part: "customer" | "admin" | "auto"): Totals => {
      const day = store.days[key];
      if (!day) return { visitors: 0, hits: 0 };
      const list =
        part === "customer"
          ? day.customerVisitors
          : part === "admin"
            ? day.adminVisitors
            : day.autoVisitors;
      const hits =
        part === "customer" ? day.customerHits : part === "admin" ? day.adminHits : day.autoHits;
      return { visitors: list ? list.length : 0, hits: Number(hits) || 0 };
    };
    /** 여러 날을 더합니다(기존 화면과 같은 '일별 방문자 합' 방식). */
    const sumPart = (keys: string[], part: "customer" | "admin" | "auto"): Totals => {
      let visitors = 0;
      let hits = 0;
      for (const key of keys) {
        const t = pickPart(key, part);
        visitors += t.visitors;
        hits += t.hits;
      }
      return { visitors, hits };
    };
    const dayKeys = (n: number) => Array.from({ length: n }, (_, i) => kstDateKey(-i));

    const pick = (key: string) => {
      const day = store.days[key];
      const split = Boolean(
        day &&
          (day.customerHits !== undefined ||
            day.customerVisitors !== undefined ||
            day.adminHits !== undefined ||
            day.autoHits !== undefined),
      );
      return {
        date: key,
        visitors: day ? day.visitors.length : 0,
        hits: day ? day.hits : 0,
        events: day ? day.events : {},
        sources: day && day.sources ? day.sources : {},
        /** 분리 집계가 있는 날인지(없으면 '기존 합산') */
        split,
        customer: pickPart(key, "customer"),
        internal: {
          visitors: pickPart(key, "admin").visitors + pickPart(key, "auto").visitors,
          hits: pickPart(key, "admin").hits + pickPart(key, "auto").hits,
        },
        admin: pickPart(key, "admin"),
        auto: pickPart(key, "auto"),
      };
    };

    const days: Array<ReturnType<typeof pick>> = [];
    for (let i = 13; i >= 0; i -= 1) days.push(pick(kstDateKey(-i)));

    const monthKeys: string[] = [];
    for (let i = 29; i >= 0; i -= 1) monthKeys.push(kstDateKey(-i));

    const sum = (list: string[], field: "visitors" | "hits") =>
      list.reduce((acc, key) => {
        const day = store.days[key];
        if (!day) return acc;
        return acc + (field === "visitors" ? day.visitors.length : day.hits);
      }, 0);

    /** 여러 날의 유입경로 합계 */
    const sumSources = (keys: string[]): Record<string, number> => {
      const out: Record<string, number> = {};
      for (const key of keys) {
        const src = store.days[key]?.sources || {};
        for (const [name, count] of Object.entries(src)) {
          out[name] = (out[name] || 0) + (Number(count) || 0);
        }
      }
      return out;
    };

    const eventTotals: Record<string, number> = {};
    const internalEventTotals: Record<string, number> = {};
    for (const key of Object.keys(store.days).sort().slice(-30)) {
      const day = store.days[key];
      for (const [name, count] of Object.entries(day.events || {})) {
        eventTotals[name] = (eventTotals[name] || 0) + count;
      }
      for (const [name, count] of Object.entries(day.internalEvents || {})) {
        internalEventTotals[name] = (internalEventTotals[name] || 0) + count;
      }
    }

    const allKeys = Object.keys(store.days).sort();
    const splitDayKey = store.splitStartedAt ? kstDateKey(0, new Date(store.splitStartedAt)) : today;
    const legacyKeys = allKeys.filter((key) => key < splitDayKey);
    const legacy = {
      visitors: legacyKeys.reduce((acc, key) => acc + (store.days[key]?.visitors.length || 0), 0),
      hits: legacyKeys.reduce((acc, key) => acc + (Number(store.days[key]?.hits) || 0), 0),
      days: legacyKeys.length,
    };

    /**
     * 그날 순수 외부 고객 중 '그날 이전 날짜에는 한 번도 기록이 없던' 첫 방문 신규 고객 수.
     * 날짜와 무관한 방문자 해시(customerUids)를 날짜별로 비교해 셉니다.
     */
    const countNewCustomers = (dayKey: string): number => {
      const day = store.days[dayKey];
      const todayUids = Array.isArray(day?.customerUids) ? day!.customerUids! : [];
      if (todayUids.length === 0) return 0;
      const seenBefore = new Set<string>();
      for (const key of allKeys) {
        if (key >= dayKey) continue;
        for (const uid of store.days[key]?.customerUids || []) seenBefore.add(uid);
      }
      return todayUids.filter((uid) => !seenBefore.has(uid)).length;
    };
    const todayNewVisitors = countNewCustomers(today);
    // 날짜 무관 방문자 해시를 남기기 시작한 날 이전은 '신규인지' 알 수 없으므로 null로 둡니다.
    const uidStartDay = store.uidTrackedFrom ? kstDateKey(0, new Date(store.uidTrackedFrom)) : today;
    const yesterdayKey = kstDateKey(-1);
    const yesterdayNewVisitors = yesterdayKey >= uidStartDay ? countNewCustomers(yesterdayKey) : null;

    res.json({
      ok: true,
      site: siteTitle,
      serverTimeKst: new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().replace("Z", "+09:00"),
      today: pick(today),
      yesterday: pick(kstDateKey(-1)),
      last7: { visitors: sum(dayKeys(7), "visitors"), hits: sum(dayKeys(7), "hits") },
      last30: { visitors: sum(monthKeys, "visitors"), hits: sum(monthKeys, "hits") },
      allTime: {
        visitors: sum(allKeys, "visitors"),
        hits: sum(allKeys, "hits"),
        firstRecordDate: allKeys[0] || today,
      },
      /** 순수 외부 고객 */
      customer: {
        today: pickPart(today, "customer"),
        yesterday: pickPart(kstDateKey(-1), "customer"),
        last7: sumPart(dayKeys(7), "customer"),
        last30: sumPart(monthKeys, "customer"),
        allTime: sumPart(allKeys, "customer"),
      },
      /** 관리자·점검(사람 + 자동 점검·봇) */
      internal: {
        today: pickPart(today, "admin"),
        yesterday: pickPart(kstDateKey(-1), "admin"),
        last7: sumPart(dayKeys(7), "admin"),
        last30: sumPart(monthKeys, "admin"),
        allTime: sumPart(allKeys, "admin"),
        auto: {
          today: pickPart(today, "auto"),
          yesterday: pickPart(kstDateKey(-1), "auto"),
          last7: sumPart(dayKeys(7), "auto"),
          last30: sumPart(monthKeys, "auto"),
        },
      },
      legacy,
      /** 순수 외부 고객 유입경로(방문 1회 기준) — 2026-12-24부터 기록 */
      sources: {
        today: sumSources([today]),
        yesterday: sumSources([kstDateKey(-1)]),
        last7: sumSources(dayKeys(7)),
        last30: sumSources(monthKeys),
      },
      /** 오늘 순수 외부 고객 중 첫 방문 신규 고객 수 (오늘 고객 옆 괄호 숫자) */
      todayNewVisitors,
      /** 어제 순수 외부 고객 중 첫 방문 신규 고객 수 (첫 방문 판별 기록이 없는 날은 null) */
      yesterdayNewVisitors,
      /** 날짜 무관 방문자 해시로 첫 방문을 세기 시작한 시각(ISO) */
      newVisitorTrackingStartedAt: store.uidTrackedFrom || null,
      splitStartedAt: store.splitStartedAt || null,
      /** 이 브라우저가 관리자 기기로 표시돼 있는지 */
      deviceMarked: parseCookies(req)[DEVICE_COOKIE] === "1",
      days,
      eventTotals,
      internalEventTotals,
      startedAt: store.startedAt,
      note:
        "2026-12-12부터 순수 외부 고객과 관리자·점검(사장님·사과·자동 점검)을 나눠 셉니다. " +
        "분리 이전 날짜는 나누기 전 기록이라 '기존 합산'으로 표시됩니다. 모든 수치는 외부 저장소에 영구 저장되어 재배포해도 유지됩니다.",
      storage: sync.status(),
    });
  });

  // ── 화면에서 오는 버튼 클릭 집계 ─────────────────────────────
  const trackHits = new Map<string, { count: number; windowStart: number }>();
  app.post("/api/track", (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const ip = clientIp(req);
    const now = Date.now();
    let hits = trackHits.get(ip);
    if (!hits || now - hits.windowStart > 60000) {
      hits = { count: 0, windowStart: now };
      trackHits.set(ip, hits);
    }
    hits.count += 1;
    if (hits.count > 120) {
      res.status(429).json({ ok: false });
      return;
    }
    const name = sanitizeEventName(req.body?.event);
    if (!name) {
      res.status(400).json({ ok: false });
      return;
    }
    recordEvent(name);
    res.json({ ok: true });
  });

  app.get("/api/admin/whoami", (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      authenticated: isAuthed(req),
      deviceMarked: parseCookies(req)[DEVICE_COOKIE] === "1",
    });
  });

  return {
    event: (name: string) => {
      const clean = sanitizeEventName(name);
      if (clean) recordEvent(clean);
    },
    ready,
    requireAdmin,
  };
}
