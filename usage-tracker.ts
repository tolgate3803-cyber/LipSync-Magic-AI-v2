/**
 * 서버 자원(RAM) · 트래픽(전송 대역폭) 사용량 측정 (#admin 화면용)
 *
 * 왜 필요한가
 * - Render 무료 플랜은 메모리 512MB, 대역폭 월 5GB가 한도이고, 한도를 넘기면 서비스가 멈출 수 있습니다.
 * - #admin 화면에서 지금 서버가 메모리를 얼마나 쓰는지, 이번 달에 몇 MB를 내보냈는지 바로 보여 줍니다.
 *
 * 재는 방법
 * - 메모리: process.memoryUsage()의 rss(실제 점유) / heapUsed(JS 힙 사용) MB와 가동 시간.
 * - 트래픽: 모든 HTTP 응답이 실제로 내보낸 바이트(Express res.write / res.end로 나간 양)를 합산합니다.
 *   Render 대시보드의 공식 청구는 프록시·헤더 등이 포함되어 소폭 다를 수 있습니다.
 * - 보관: ①프로세스 메모리 ②로컬 JSON 파일 ③Firestore(configs/usage_<site>_v1).
 *   Render 무료 플랜은 재배포·절전 때 서버 파일이 사라지므로, 45초에 한 번 Firestore에 조용히 저장하고
 *   서버가 켜질 때 다시 불러와 재배포 후에도 이번 달 누적이 이어지게 합니다.
 * - 날짜·월 경계는 한국 시간(Asia/Seoul) 기준입니다.
 */
import fs from "fs";
import path from "path";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { startStatsSync, type StatsSync, type StatsSyncStatus } from "./stats-sync";

export type UsageTrackerOptions = {
  /** `ojust` | `jip1` — Firestore 문서 이름(configs/usage_<site>_v1)에 씁니다. */
  site: string;
  /** 로컬 백업 JSON 파일 경로 */
  dataFile: string;
  /** Render 무료 플랜 기준 메모리 한도(MB) */
  memoryLimitMB?: number;
  /** Render 무료 플랜 기준 월 대역폭 한도(MB) */
  monthlyTrafficLimitMB?: number;
  label?: string;
};

type MonthRecord = {
  /** 이번 달에 내보낸 총 바이트 */
  bytes: number;
  /** 날짜별(YYYY-MM-DD, KST) 전송 바이트 */
  days: Record<string, number>;
  /** 이 달의 집계를 시작한 시각(ISO) — 달 중간에 측정을 시작했으면 그 시각 */
  startedAt: string;
};

type UsageStore = {
  /** 측정을 처음 시작한 시각(ISO) */
  startedAt: string;
  /** 월별 누적: { "2026-12": { bytes, days, startedAt } } */
  months: Record<string, MonthRecord>;
};

export type UsageSnapshot = {
  ok: true;
  site: string;
  serverTime: string;
  memory: {
    rssMB: number;
    heapUsedMB: number;
    heapTotalMB: number;
    limitMB: number;
    /** rss / 한도 (%) */
    usedPercent: number;
    /** heapUsed / 한도 (%) */
    heapPercent: number;
    uptimeSeconds: number;
  };
  traffic: {
    todayKey: string;
    monthKey: string;
    todayBytes: number;
    todayMB: number;
    monthBytes: number;
    monthMB: number;
    monthGB: number;
    limitMB: number;
    limitGB: number;
    usedPercent: number;
    /** 측정을 처음 시작한 시각(ISO) */
    trackingStartedAt: string;
    /** 이번 달 집계를 시작한 시각(ISO) — 이번 달에 처음 켰다면 trackingStartedAt과 같습니다. */
    monthTrackingStartedAt: string | null;
    lastSyncAt: string | null;
    storageEnabled: boolean;
  };
};

export type UsageTracker = {
  /** 모든 응답(정적 파일 포함)의 바이트를 세는 Express 미들웨어 */
  middleware: RequestHandler;
  /** 서버 시작 시 Firestore에서 누적 사용량을 불러오는 작업 */
  ready: Promise<void>;
  snapshot: () => UsageSnapshot;
  flushNow: (reason?: string) => Promise<void>;
  status: () => StatsSyncStatus;
};

const KEEP_MONTHS = 4;
const LOCAL_SAVE_INTERVAL_MS = 15000;

/** 한국 시간(Asia/Seoul) 기준 날짜 키 YYYY-MM-DD */
export function usageKstDayKey(ms = Date.now()): string {
  return new Date(ms + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function isIsoString(value: unknown): value is string {
  return typeof value === "string" && value.length >= 10 && !Number.isNaN(Date.parse(value));
}

function earlierIso(a: string | undefined | null, b: string | undefined | null): string | null {
  if (isIsoString(a) && isIsoString(b)) {
    return Date.parse(a) <= Date.parse(b) ? a : b;
  }
  if (isIsoString(a)) return a;
  if (isIsoString(b)) return b;
  return null;
}

/** 저장된 값(로컬 파일·Firestore)을 안전하게 읽어 UsageStore 모양으로 맞춥니다. */
function sanitizeStore(raw: any, fallbackStartedAt: string): UsageStore | null {
  if (!raw || typeof raw !== "object" || !raw.months || typeof raw.months !== "object") return null;
  const months: Record<string, MonthRecord> = {};
  for (const [key, value] of Object.entries<any>(raw.months)) {
    if (!/^\d{4}-\d{2}$/.test(key) || !value || typeof value !== "object") continue;
    const days: Record<string, number> = {};
    if (value.days && typeof value.days === "object") {
      for (const [day, bytes] of Object.entries<any>(value.days)) {
        const num = Number(bytes);
        if (/^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(num) && num > 0) {
          days[day] = Math.max(days[day] || 0, Math.floor(num));
        }
      }
    }
    const sumDays = Object.values(days).reduce((sum, bytes) => sum + bytes, 0);
    months[key] = {
      bytes: Math.max(Number(value.bytes) || 0, sumDays),
      days,
      startedAt: isIsoString(value.startedAt) ? value.startedAt : fallbackStartedAt,
    };
  }
  return {
    startedAt: isIsoString(raw.startedAt) ? raw.startedAt : fallbackStartedAt,
    months,
  };
}

/**
 * 두 스냅샷을 합칩니다. 날짜별 값은 그날 누적 전송량이므로 큰 쪽을 고르고(이중 계산 방지),
 * 월 합계는 날짜별 합과 두 월 합계 중 가장 큰 값을 씁니다.
 */
function mergeStores(local: UsageStore, remote: UsageStore | null): UsageStore {
  if (!remote) return local;
  const months: Record<string, MonthRecord> = {};
  const keys = new Set([...Object.keys(local.months), ...Object.keys(remote.months)]);
  for (const key of keys) {
    const a = local.months[key];
    const b = remote.months[key];
    if (!a) {
      months[key] = { bytes: b.bytes, days: { ...b.days }, startedAt: b.startedAt };
      continue;
    }
    if (!b) {
      months[key] = { bytes: a.bytes, days: { ...a.days }, startedAt: a.startedAt };
      continue;
    }
    const days: Record<string, number> = { ...a.days };
    for (const [day, bytes] of Object.entries(b.days)) {
      days[day] = Math.max(days[day] || 0, bytes);
    }
    const sumDays = Object.values(days).reduce((sum, bytes) => sum + bytes, 0);
    months[key] = {
      bytes: Math.max(a.bytes, b.bytes, sumDays),
      days,
      startedAt: earlierIso(a.startedAt, b.startedAt) || a.startedAt,
    };
  }
  return {
    startedAt: earlierIso(local.startedAt, remote.startedAt) || local.startedAt,
    months,
  };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function percentOf(part: number, whole: number): number {
  if (!(whole > 0) || !(part > 0)) return 0;
  // 1% 미만의 작은 사용률도 0%로 보이지 않게 소수 둘째 자리까지 계산합니다.
  return Math.round((part / whole) * 10000) / 100;
}

export function createUsageTracker(options: UsageTrackerOptions): UsageTracker {
  const label = options.label || `[usage:${options.site}]`;
  const dataFile = options.dataFile;
  const memoryLimitMB = options.memoryLimitMB ?? 512;
  const monthlyTrafficLimitMB = options.monthlyTrafficLimitMB ?? 5120;
  const nowIso = () => new Date().toISOString();

  let store: UsageStore = { startedAt: nowIso(), months: {} };
  try {
    if (dataFile && fs.existsSync(dataFile)) {
      const raw = JSON.parse(fs.readFileSync(dataFile, "utf-8"));
      const loaded = sanitizeStore(raw, store.startedAt);
      if (loaded) store = loaded;
    }
  } catch (err) {
    console.warn(`${label} 기존 사용량 파일을 읽지 못했습니다:`, (err as Error)?.message);
  }

  /** 로컬 JSON 파일에 아직 저장하지 못한 변경이 있는지 */
  let dirty = false;

  const persistLocal = () => {
    if (!dirty || !dataFile) return;
    try {
      fs.mkdirSync(path.dirname(dataFile), { recursive: true });
      fs.writeFileSync(dataFile, JSON.stringify(store), "utf-8");
      dirty = false;
    } catch (err) {
      console.warn(`${label} 사용량 파일 저장 실패:`, (err as Error)?.message);
    }
  };

  // ── Firestore 영구 저장(기존 stats-sync 재사용: 45초 주기 + 종료 신호 때 저장) ──
  const sync: StatsSync = startStatsSync({
    site: `${options.site}_usage`,
    docId: `usage_${options.site}_v1`,
    label,
    getPayload: () => store,
    onRemote: (payload) => {
      const remote = sanitizeStore(payload, store.startedAt);
      if (!remote) return;
      store = mergeStores(store, remote);
      dirty = true;
      persistLocal();
    },
  });
  const ready = sync.hydrate();

  const prune = () => {
    const keys = Object.keys(store.months).sort();
    while (keys.length > KEEP_MONTHS) {
      const oldest = keys.shift();
      if (oldest) delete store.months[oldest];
    }
  };

  /** 응답 하나가 내보낸 바이트를 오늘·이번 달 누적에 더합니다. */
  const recordBytes = (bytes: number) => {
    try {
      if (!Number.isFinite(bytes) || bytes <= 0) return;
      const now = Date.now();
      const dayKey = usageKstDayKey(now);
      const monthKey = dayKey.slice(0, 7);
      let month = store.months[monthKey];
      if (!month) {
        month = { bytes: 0, days: {}, startedAt: new Date(now).toISOString() };
        store.months[monthKey] = month;
        prune();
      }
      month.bytes += bytes;
      month.days[dayKey] = (month.days[dayKey] || 0) + bytes;
      if (!dirty) {
        dirty = true;
        sync.markDirty();
      }
    } catch {
      /* 사용량 집계 실패가 응답을 막지 않게 합니다. */
    }
  };

  /**
   * Express 응답 미들웨어.
   * res.write / res.end 로 실제로 나간 chunk 바이트를 합산합니다(헤더·상태줄 제외).
   * 압축 미들웨어가 없으므로 여기서 센 값이 그대로 클라이언트로 나간 본문 바이트입니다.
   */
  const middleware: RequestHandler = (_req: Request, res: Response, next: NextFunction) => {
    let bytes = 0;
    let done = false;

    const finish = () => {
      if (done) return;
      done = true;
      recordBytes(bytes);
    };

    const sizeOf = (chunk: any, encoding?: any): number => {
      if (chunk === undefined || chunk === null || typeof chunk === "function") return 0;
      if (Buffer.isBuffer(chunk)) return chunk.length;
      if (typeof chunk === "string") {
        return Buffer.byteLength(chunk, typeof encoding === "string" ? (encoding as BufferEncoding) : "utf8");
      }
      if (ArrayBuffer.isView(chunk)) return (chunk as ArrayBufferView).byteLength;
      if (Array.isArray(chunk)) return chunk.reduce((sum: number, part: any) => sum + sizeOf(part), 0);
      return 0;
    };

    const rawWrite = res.write.bind(res) as (...args: any[]) => boolean;
    const rawEnd = res.end.bind(res) as (...args: any[]) => any;

    (res as any).write = function (chunk: any, encoding?: any, callback?: any): boolean {
      bytes += sizeOf(chunk, encoding);
      return rawWrite(chunk, encoding, callback);
    };

    (res as any).end = function (chunk?: any, encoding?: any, callback?: any): any {
      if (typeof chunk === "function") {
        callback = chunk;
        chunk = undefined;
        encoding = undefined;
      }
      bytes += sizeOf(chunk, encoding);
      finish();
      return rawEnd(chunk, encoding, callback);
    };

    // 응답이 끝나기 전에 연결이 끊긴 경우에도 지금까지 나간 바이트는 셉니다.
    res.once("close", finish);
    next();
  };

  const localTimer = setInterval(persistLocal, LOCAL_SAVE_INTERVAL_MS);
  localTimer.unref?.();

  const snapshot = (): UsageSnapshot => {
    const mem = process.memoryUsage();
    const bytesToMB = (bytes: number) => round1(bytes / (1024 * 1024));
    const dayKey = usageKstDayKey();
    const monthKey = dayKey.slice(0, 7);
    const month = store.months[monthKey];
    const monthBytes = month?.bytes || 0;
    const todayBytes = month?.days?.[dayKey] || 0;
    const limitBytes = monthlyTrafficLimitMB * 1024 * 1024;
    const rssMB = bytesToMB(mem.rss);
    const heapUsedMB = bytesToMB(mem.heapUsed);
    const status = sync.status();

    return {
      ok: true,
      site: options.site,
      serverTime: new Date().toISOString(),
      memory: {
        rssMB,
        heapUsedMB,
        heapTotalMB: bytesToMB(mem.heapTotal),
        limitMB: memoryLimitMB,
        usedPercent: percentOf(rssMB, memoryLimitMB),
        heapPercent: percentOf(heapUsedMB, memoryLimitMB),
        uptimeSeconds: Math.round(process.uptime()),
      },
      traffic: {
        todayKey: dayKey,
        monthKey,
        todayBytes,
        todayMB: bytesToMB(todayBytes),
        monthBytes,
        monthMB: bytesToMB(monthBytes),
        monthGB: Math.round((monthBytes / (1024 * 1024 * 1024)) * 100) / 100,
        limitMB: monthlyTrafficLimitMB,
        limitGB: Math.round((monthlyTrafficLimitMB / 1024) * 100) / 100,
        usedPercent: percentOf(monthBytes, limitBytes),
        trackingStartedAt: store.startedAt,
        monthTrackingStartedAt: month?.startedAt || null,
        lastSyncAt: status.lastSyncAt,
        storageEnabled: status.enabled,
      },
    };
  };

  return {
    middleware,
    ready,
    snapshot,
    flushNow: async (reason = "manual") => {
      persistLocal();
      await sync.flushNow(reason);
    },
    status: () => sync.status(),
  };
}
