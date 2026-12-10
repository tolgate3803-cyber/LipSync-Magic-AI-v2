/**
 * 사장님 전용 방문·활동 통계 (관리자 #admin 화면용)
 *
 * - 방문 집계: HTML 페이지 GET 요청마다 '접속 수'를 세고, 같은 날 같은 IP(해시)는
 *   '방문자' 1명으로 셉니다. IP는 원문을 저장하지 않고 하루 단위 해시로만 보관합니다.
 * - 활동 집계: 서버 API에서 일어난 기능 이용(견적·엑셀·입찰 등)과 화면에서 보내는
 *   버튼 클릭 이벤트(/api/track)를 이름별로 셉니다.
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
import type { Express, NextFunction, Request, RequestHandler, Response } from "express";
import {
  asRecord,
  mergeCountObjects,
  mergeStringSets,
  startStatsSync,
  type StatsSync,
} from "./stats-sync";

type DayRecord = {
  hits: number;
  visitors: string[];
  events: Record<string, number>;
};

type Store = {
  salt: string;
  startedAt: string;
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

const BOT_RE =
  /bot|crawl|spider|slurp|preview|headless|monitor|uptime|pingdom|gtmetrix|lighthouse|curl|wget|python-requests|python-urllib|go-http-client|node-fetch|axios|okhttp|facebookexternalhit|kakaotalk-scrap|yeti|daumoa|bingpreview|google-inspection|adsbot|mediapartners/i;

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

function isBot(req: Request): boolean {
  const ua = String(req.headers["user-agent"] || "");
  if (!ua) return true;
  return BOT_RE.test(ua);
}

function nowIso(): string {
  return new Date().toISOString();
}

function totalHits(days: Record<string, DayRecord> | undefined): number {
  let total = 0;
  for (const day of Object.values(days || {})) total += Number((day as DayRecord)?.hits) || 0;
  return total;
}

/** 외부 저장소에서 읽은 스냅샷을 안전한 모양으로 정리합니다. */
function pickRemoteStore(raw: unknown, fallbackSalt: string): Store | null {
  const rec = asRecord(raw);
  const daysRaw = asRecord(rec.days);
  if (Object.keys(daysRaw).length === 0) return null;
  const days: Record<string, DayRecord> = {};
  for (const [key, value] of Object.entries(daysRaw)) {
    const day = asRecord(value);
    days[key] = {
      hits: Number(day.hits) || 0,
      visitors: Array.isArray(day.visitors)
        ? (day.visitors as unknown[]).filter((v): v is string => typeof v === "string")
        : [],
      events: mergeCountObjects({}, asRecord(day.events)),
    };
  }
  return {
    salt:
      typeof rec.salt === "string" && rec.salt.length >= 8 ? rec.salt : fallbackSalt,
    startedAt: typeof rec.startedAt === "string" ? rec.startedAt : nowIso(),
    days,
  };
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
  if (localHits === 0 && localDaysCount === 0) return remote;
  if (remote.salt !== local.salt) return remoteHits >= localHits ? remote : null;
  const days: Record<string, DayRecord> = { ...local.days };
  for (const [key, remoteDay] of Object.entries(remote.days)) {
    const localDay = days[key];
    if (!localDay) {
      days[key] = remoteDay;
      continue;
    }
    days[key] = {
      hits: Math.max(Number(localDay.hits) || 0, remoteDay.hits),
      visitors: mergeStringSets(localDay.visitors, remoteDay.visitors, 20000),
      events: mergeCountObjects(localDay.events, remoteDay.events),
    };
  }
  const keys = Object.keys(days).sort();
  while (keys.length > KEEP_DAYS) {
    const oldest = keys.shift();
    if (oldest) delete days[oldest];
  }
  return {
    salt: local.salt,
    startedAt:
      remote.startedAt && remote.startedAt < local.startedAt ? remote.startedAt : local.startedAt,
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

  let store: Store = { salt: crypto.randomBytes(16).toString("hex"), startedAt: nowIso(), days: {} };
  let dirty = false;

  try {
    if (fs.existsSync(dataFile)) {
      const raw = JSON.parse(fs.readFileSync(dataFile, "utf-8"));
      if (raw && typeof raw === "object" && raw.days && typeof raw.days === "object") {
        store = {
          salt: typeof raw.salt === "string" && raw.salt.length >= 8 ? raw.salt : store.salt,
          startedAt: typeof raw.startedAt === "string" ? raw.startedAt : store.startedAt,
          days: raw.days,
        };
      }
    }
  } catch (err) {
    console.warn("[admin-analytics] 기존 통계 파일을 읽지 못했습니다:", (err as Error)?.message);
  }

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
    getPayload: () => ({ salt: store.salt, startedAt: store.startedAt, days: store.days }),
    onRemote: (payload) => {
      const merged = mergeAnalyticsStore(store, payload);
      if (!merged) return;
      store.salt = merged.salt;
      store.startedAt = merged.startedAt;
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

  const recordEvent = (name: string) => {
    try {
      const day = dayFor(kstDateKey());
      day.events[name] = (day.events[name] || 0) + 1;
      dirty = true;
    } catch {
      /* 통계 집계 실패가 서비스 요청을 막지 않게 한다 */
    }
  };

  // ── 페이지 방문 집계 ─────────────────────────────────────────
  app.use((req: Request, _res: Response, next: NextFunction) => {
    try {
      if (isPageView(req) && !isBot(req)) {
        const day = dayFor(kstDateKey());
        day.hits += 1;
        const visitorHash = crypto
          .createHash("sha256")
          .update(`${store.salt}|${kstDateKey()}|${clientIp(req)}`)
          .digest("hex")
          .slice(0, 20);
        if (!day.visitors.includes(visitorHash)) {
          day.visitors.push(visitorHash);
          if (day.visitors.length > 20000) day.visitors = day.visitors.slice(-20000);
        }
        dirty = true;
      }
    } catch {
      /* ignore */
    }
    next();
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

  const parseCookies = (req: Request): Record<string, string> => {
    const out: Record<string, string> = {};
    const raw = String(req.headers.cookie || "");
    for (const part of raw.split(";")) {
      const idx = part.indexOf("=");
      if (idx < 0) continue;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k) out[k] = decodeURIComponent(v);
    }
    return out;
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

  const setCookie = (req: Request, res: Response, token: string) => {
    const secure =
      String(req.headers["x-forwarded-proto"] || "").includes("https") || (req as any).secure === true;
    const parts = [
      `${cookieName}=${token}`,
      "Path=/",
      "HttpOnly",
      "SameSite=Lax",
      `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    ];
    if (secure) parts.push("Secure");
    res.setHeader("Set-Cookie", parts.join("; "));
  };

  const clearCookie = (req: Request, res: Response) => {
    const secure =
      String(req.headers["x-forwarded-proto"] || "").includes("https") || (req as any).secure === true;
    const parts = [`${cookieName}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
    if (secure) parts.push("Secure");
    res.setHeader("Set-Cookie", parts.join("; "));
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
      res.status(503).json({ ok: false, error: "서버에 관리자 비밀번호(ADMIN_PASSWORD)가 아직 설정되지 않았습니다." });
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

  app.post("/api/admin/logout", (req: Request, res: Response) => {
    const token = parseCookies(req)[cookieName];
    if (token) sessions.delete(token);
    clearCookie(req, res);
    res.json({ ok: true });
  });

  app.get("/api/admin/stats", requireAdmin, (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const today = kstDateKey();
    const pick = (key: string) => {
      const day = store.days[key];
      return {
        date: key,
        visitors: day ? day.visitors.length : 0,
        hits: day ? day.hits : 0,
        events: day ? day.events : {},
      };
    };

    const days: Array<{ date: string; visitors: number; hits: number; events: Record<string, number> }> = [];
    for (let i = 13; i >= 0; i -= 1) days.push(pick(kstDateKey(-i)));

    const monthKeys: string[] = [];
    for (let i = 29; i >= 0; i -= 1) monthKeys.push(kstDateKey(-i));

    const sum = (list: string[], field: "visitors" | "hits") =>
      list.reduce((acc, key) => {
        const day = store.days[key];
        if (!day) return acc;
        return acc + (field === "visitors" ? day.visitors.length : day.hits);
      }, 0);

    const eventTotals: Record<string, number> = {};
    for (const key of Object.keys(store.days).sort().slice(-30)) {
      const day = store.days[key];
      for (const [name, count] of Object.entries(day.events || {})) {
        eventTotals[name] = (eventTotals[name] || 0) + count;
      }
    }

    const allKeys = Object.keys(store.days).sort();
    res.json({
      ok: true,
      site: siteTitle,
      serverTimeKst: new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().replace("Z", "+09:00"),
      today: pick(today),
      yesterday: pick(kstDateKey(-1)),
      last7: { visitors: sum(Array.from({ length: 7 }, (_, i) => kstDateKey(-i)), "visitors"), hits: sum(Array.from({ length: 7 }, (_, i) => kstDateKey(-i)), "hits") },
      last30: { visitors: sum(monthKeys, "visitors"), hits: sum(monthKeys, "hits") },
      allTime: {
        visitors: sum(allKeys, "visitors"),
        hits: sum(allKeys, "hits"),
        firstRecordDate: allKeys[0] || today,
      },
      days,
      eventTotals,
      startedAt: store.startedAt,
      note: "모든 수치가 외부 저장소에 영구 누적 저장됩니다. 서버가 다시 시작되거나 다시 배포되어도 유지됩니다.",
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
    res.json({ ok: true, authenticated: isAuthed(req) });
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
