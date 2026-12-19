/**
 * 방문·활동 통계 영구 저장 (Firebase Firestore 동기화)
 *
 * 왜 필요한가
 * - Render 무료 플랜은 재배포·재시작·절전 때 서버 파일이 사라집니다.
 * - 그래서 통계는 ①서버 메모리 ②로컬 JSON 파일 ③Firestore 문서 세 곳에 보관하고,
 *   30초~1분에 한 번(그리고 종료 신호를 받을 때) 조용히 Firestore에 저장합니다.
 * - 사이트가 느려지지 않도록 요청 처리 경로에서는 외부 저장소를 기다리지 않습니다.
 *
 * 안전 규칙
 * - 비밀 키를 코드·깃에 넣지 않습니다. 여기 쓰는 Firebase '웹 API 키'는 원래
 *   브라우저 번들에 공개되는 값(비밀 아님)이고, 프로젝트/DB/키는 필요하면
 *   환경변수(STATS_FIREBASE_PROJECT / STATS_FIREBASE_DB / STATS_FIREBASE_KEY)로 바꿀 수 있습니다.
 * - 방문자 IP 원문은 저장하지 않습니다(해시만). 이 모듈은 집계값만 주고받습니다.
 */
import crypto from "crypto";

const DEFAULT_PROJECT_ID = "gen-lang-client-0252291188";
const DEFAULT_DATABASE_ID = "ai-studio-43592f94-3fb9-49c8-9989-3d96e7fb1737";
// Firebase 웹 API 키는 공개 값입니다(브라우저 번들에 이미 포함됨). 비밀 키가 아닙니다.
const DEFAULT_WEB_API_KEY = "AIzaSyA5_NFlb1fgePmDS27ZKir0Hz1IXm6W1KI";

export type StatsSyncStatus = {
  enabled: boolean;
  state: "idle" | "ok" | "error";
  lastSyncAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
  remoteUpdatedAt: string | null;
};

export type StatsSync = {
  /** 서버 시작 시 한 번: 외부 저장소의 최신 통계를 메모리로 합칩니다. 실패해도 서비스는 계속됩니다. */
  hydrate: () => Promise<void>;
  /** 통계가 바뀌었음을 알립니다(다음 flush 때 저장). */
  markDirty: () => void;
  /** 지금 바로 저장합니다(관리자 요청·종료 시). */
  flushNow: (reason?: string) => Promise<void>;
  status: () => StatsSyncStatus;
};

type Options = {
  /** `ojust` | `jip1` | `mwodun` — 사이트별로 다른 문서에 저장합니다. */
  site: string;
  /** Firestore 문서 이름을 직접 지정(기본 `analytics_<site>_v1`). 예: `usage_ojust_v1` */
  docId?: string;
  /** 지금 메모리에 있는 통계 스냅샷(직렬화 가능한 객체). */
  getPayload: () => unknown;
  /** 외부 저장소에서 읽은 스냅샷을 메모리에 합칩니다. */
  onRemote: (payload: any) => void;
  /** 저장 주기(기본 45초). */
  intervalMs?: number;
  /** 로그 접두사(기본 `[stats-sync:<site>]`). */
  label?: string;
};

type RemoteDoc = { payload: any; updatedAt: number };

function resolveConfig() {
  const enabled = String(process.env.STATS_SYNC || "on").toLowerCase() !== "off";
  return {
    enabled,
    projectId: String(process.env.STATS_FIREBASE_PROJECT || DEFAULT_PROJECT_ID).trim(),
    databaseId: String(process.env.STATS_FIREBASE_DB || DEFAULT_DATABASE_ID).trim(),
    apiKey: String(process.env.STATS_FIREBASE_KEY || DEFAULT_WEB_API_KEY).trim(),
  };
}

function docUrl(cfg: ReturnType<typeof resolveConfig>, docId: string) {
  return (
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}` +
    `/databases/${encodeURIComponent(cfg.databaseId)}/documents/configs/${encodeURIComponent(docId)}` +
    `?key=${encodeURIComponent(cfg.apiKey)}`
  );
}

function isPlainObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function startStatsSync(options: Options): StatsSync {
  const label = options.label || `[stats-sync:${options.site}]`;
  const intervalMs = options.intervalMs ?? 45000;
  const cfg = resolveConfig();
  const docId = (options.docId || `analytics_${options.site}_v1`).replace(/[^a-zA-Z0-9_-]/g, "_");

  let dirty = false;
  let flushing: Promise<void> | null = null;
  let lastErrorLoggedAt = 0;
  const status: StatsSyncStatus = {
    enabled: cfg.enabled,
    state: "idle",
    lastSyncAt: null,
    lastErrorAt: null,
    lastError: null,
    remoteUpdatedAt: null,
  };

  const noteError = (err: unknown) => {
    const message = (err as Error)?.message || String(err);
    status.state = "error";
    status.lastError = message;
    status.lastErrorAt = new Date().toISOString();
    // 같은 오류로 로그를 계속 채우지 않습니다(5분에 한 번만).
    if (Date.now() - lastErrorLoggedAt > 5 * 60 * 1000) {
      lastErrorLoggedAt = Date.now();
      console.warn(`${label} 외부 저장소 동기화 실패(로컬 파일은 정상):`, message);
    }
  };

  const readRemote = async (): Promise<RemoteDoc | null> => {
    const res = await fetch(docUrl(cfg, docId), {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12000),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GET ${res.status}`);
    const body: any = await res.json();
    const raw = body?.fields?.payload?.stringValue;
    if (typeof raw !== "string" || raw.length === 0) return null;
    let payload: any;
    try {
      payload = JSON.parse(raw);
    } catch {
      throw new Error("원격 통계 JSON 해석 실패");
    }
    const updatedAt = Number(body?.fields?.updatedAt?.integerValue || 0) || 0;
    if (updatedAt) status.remoteUpdatedAt = new Date(updatedAt).toISOString();
    return { payload, updatedAt };
  };

  const writeRemote = async () => {
    const payload = options.getPayload();
    const serialized = JSON.stringify(payload);
    if (serialized.length > 900_000) {
      throw new Error(`통계가 너무 큽니다(${serialized.length} bytes) — 저장 생략`);
    }
    const now = Date.now();
    const res = await fetch(docUrl(cfg, docId), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fields: {
          payload: { stringValue: serialized },
          updatedAt: { integerValue: String(now) },
          site: { stringValue: options.site },
          version: { integerValue: "1" },
          checksum: { stringValue: crypto.createHash("sha256").update(serialized).digest("hex").slice(0, 32) },
        },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`PATCH ${res.status} ${text.slice(0, 160)}`);
    }
    status.state = "ok";
    status.lastSyncAt = new Date(now).toISOString();
    status.remoteUpdatedAt = status.lastSyncAt;
  };

  const hydrate = async () => {
    if (!cfg.enabled) {
      console.log(`${label} STATS_SYNC=off — 외부 저장소를 쓰지 않습니다.`);
      return;
    }
    try {
      const remote = await readRemote();
      if (!remote) {
        console.log(`${label} 외부 저장소에 아직 기록이 없습니다(첫 저장 때 만듭니다).`);
        return;
      }
      options.onRemote(remote.payload);
      status.state = "ok";
      status.lastSyncAt = new Date().toISOString();
      console.log(`${label} 외부 저장소 통계를 불러왔습니다.`);
    } catch (err) {
      noteError(err);
    }
  };

  const flushNow = async (reason = "manual") => {
    if (!cfg.enabled) return;
    if (flushing) return flushing;
    if (!dirty && reason === "timer") return;
    flushing = (async () => {
      try {
        await writeRemote();
        dirty = false;
      } catch (err) {
        noteError(err);
      } finally {
        flushing = null;
      }
    })();
    return flushing;
  };

  if (cfg.enabled) {
    const timer = setInterval(() => {
      void flushNow("timer");
    }, intervalMs);
    timer.unref?.();

    // Render가 재배포·절전으로 보내는 종료 신호에서 마지막 저장을 시도합니다.
    let closing = false;
    const onSignal = (signal: NodeJS.Signals) => {
      if (closing) return;
      closing = true;
      console.log(`${label} ${signal} 수신 — 마지막 통계 저장 시도`);
      const done = () => process.exit(0);
      flushNow("shutdown").then(done, done);
      setTimeout(done, 8000).unref?.();
    };
    process.once("SIGTERM", onSignal);
    process.once("SIGINT", onSignal);
  }

  return {
    hydrate,
    markDirty: () => {
      dirty = true;
    },
    flushNow,
    status: () => ({ ...status }),
  };
}

/** 두 집계 스냅샷을 합칠 때 쓰는 작은 도우미들 */
export function mergeCountObjects(a?: Record<string, number>, b?: Record<string, number>) {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(a || {})) out[k] = Number(v) || 0;
  for (const [k, v] of Object.entries(b || {})) out[k] = Math.max(out[k] || 0, Number(v) || 0);
  return out;
}

export function mergeStringSets(a?: string[], b?: string[], limit = 50000): string[] {
  const set = new Set<string>();
  for (const v of a || []) if (typeof v === "string") set.add(v);
  for (const v of b || []) if (typeof v === "string") set.add(v);
  return Array.from(set).slice(-limit);
}

export function asRecord(value: unknown): Record<string, any> {
  return isPlainObject(value) ? value : {};
}
