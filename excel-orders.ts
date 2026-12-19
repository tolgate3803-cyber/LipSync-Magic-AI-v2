/**
 * 건축견적 엑셀(.xlsx · 14시트) 유료 다운로드 주문 관리 (19,000원 · 무통장 입금)
 *
 * - 화면의 42개 공정 견적 계산·총 공사비 확인·A4 인쇄/PDF 저장·나라장터 입찰공고 조회는 무료입니다.
 *   유료로 잠그는 것은 서버가 만드는 14시트 엑셀(.xlsx) 원본 다운로드 하나뿐입니다.
 * - 손님은 [엑셀 다운로드]에서 신청자 이름·연락처(또는 이메일)를 남기고 주문번호를 받습니다.
 *   (POST /api/excel-orders — 공개)
 * - 입금 계좌는 국민은행 666202-01-980099 (예금주 김상술)이고,
 *   입금자명은 신청자 이름 뒤에 "(건축엑셀)"을 붙입니다. 예: 김영란(건축엑셀)
 * - 사장님이 #admin 에서 입금을 확인해 [입금 확인 · 승인]을 누르면,
 *   그 주문번호(orderId)로만 POST /api/download-excel 이 엑셀 파일을 만들어 줍니다.
 *   (승인 전·없는 주문번호는 402/403으로 막힙니다.)
 * - 주문 상태 조회: GET /api/excel-orders/:id — 상태·금액만 돌려주고 이름·연락처는 돌려주지 않습니다.
 * - 사장님 전용 관리: GET /api/admin/excel-orders,
 *   POST /api/admin/excel-orders/:id/approve, POST /api/admin/excel-orders/:id/reject
 *   (모두 기존 requireAdmin 쿠키 인증 사용)
 * - 저장은 bidding-applications.ts와 같은 방식으로 Firebase Firestore 문서
 *   (configs/jip1_excel_orders_v1)에 바로 저장하고, 같은 내용을 로컬
 *   data/excel-orders.json 에도 백업합니다. (Render 무료 플랜은 재시작 때 파일이 사라지므로
 *   Firestore가 영구 저장소이고 로컬 파일은 보조입니다.)
 * - 저장하는 개인정보는 신청자가 적은 이름·연락처(또는 이메일)·견적서 제목뿐입니다.
 *   접속 IP나 브라우저 정보는 저장하지 않습니다.
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { Express, Request, RequestHandler, Response } from "express";

const DEFAULT_PROJECT_ID = "gen-lang-client-0252291188";
const DEFAULT_DATABASE_ID = "ai-studio-43592f94-3fb9-49c8-9989-3d96e7fb1737";
// Firebase 웹 API 키는 공개 값입니다(브라우저 번들에 이미 포함됨). 비밀 키가 아닙니다.
const DEFAULT_WEB_API_KEY = "AIzaSyA5_NFlb1fgePmDS27ZKir0Hz1IXm6W1KI";
const DOC_ID = "jip1_excel_orders_v1";

export const EXCEL_PRICE = 19000;
export const EXCEL_PRODUCT_NAME = "42개 공정 맞춤 건축견적 엑셀 (.xlsx · 14시트)";
export const EXCEL_BANK_NAME = "국민은행";
export const EXCEL_BANK_ACCOUNT = "666202-01-980099";
export const EXCEL_ACCOUNT_HOLDER = "김상술";
export const EXCEL_DEPOSITOR_SUFFIX = "(건축엑셀)";

export const EXCEL_ORDER_STATUSES = ["pending", "approved", "rejected"] as const;
export type ExcelOrderStatus = (typeof EXCEL_ORDER_STATUSES)[number];

export type ExcelOrder = {
  id: string;
  createdAt: string;
  updatedAt: string;
  /** 신청자 이름 */
  name: string;
  /** 연락처(휴대폰 번호) 또는 이메일 */
  contact: string;
  /** 신청 시점의 견적서 제목(참고용) */
  estimateTitle: string;
  /** 결제 금액(원) — 항상 19,000원 */
  amount: number;
  status: ExcelOrderStatus;
  approvedAt: string;
  rejectedAt: string;
  rejectReason: string;
  downloadCount: number;
  lastDownloadedAt: string;
};

type StorageStatus = {
  enabled: boolean;
  state: "idle" | "ok" | "error";
  lastSyncAt: string | null;
  lastError: string | null;
};

export type ExcelDownloadGate = {
  ok: boolean;
  httpStatus?: number;
  code?: string;
  error?: string;
  order?: ExcelOrder;
};

const LIMIT = 1000;

function cfg() {
  return {
    enabled: String(process.env.STATS_SYNC || "on").toLowerCase() !== "off",
    projectId: String(process.env.STATS_FIREBASE_PROJECT || DEFAULT_PROJECT_ID).trim(),
    databaseId: String(process.env.STATS_FIREBASE_DB || DEFAULT_DATABASE_ID).trim(),
    apiKey: String(process.env.STATS_FIREBASE_KEY || DEFAULT_WEB_API_KEY).trim(),
  };
}

function docUrl(c: ReturnType<typeof cfg>) {
  return (
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(c.projectId)}` +
    `/databases/${encodeURIComponent(c.databaseId)}/documents/configs/${DOC_ID}` +
    `?key=${encodeURIComponent(c.apiKey)}`
  );
}

const clean = (value: unknown, max: number): string => {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
};

const normalizeId = (value: unknown): string =>
  String(typeof value === "string" ? value : "")
    .trim()
    .toUpperCase()
    .slice(0, 32);

const isEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/** 연락처는 휴대폰·일반전화(숫자 9~12자리) 또는 이메일을 받습니다. */
const isContact = (value: string): boolean => {
  const v = value.trim();
  if (!v) return false;
  if (isEmail(v)) return true;
  const digits = v.replace(/[^0-9]/g, "");
  return digits.length >= 9 && digits.length <= 12 && /^[0-9+\-()\s]+$/.test(v);
};

/** 헷갈리는 글자(0/O, 1/I)를 뺀 주문번호용 알파벳 */
const ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function makeOrderId(existing: Set<string>): string {
  for (let attempt = 0; attempt < 25; attempt++) {
    let raw = "";
    for (let i = 0; i < 8; i++) raw += ID_ALPHABET[crypto.randomInt(0, ID_ALPHABET.length)];
    const id = `JX-${raw.slice(0, 4)}-${raw.slice(4)}`;
    if (!existing.has(id)) return id;
  }
  return `JX-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
}

export function registerExcelOrders(
  app: Express,
  options: { requireAdmin: RequestHandler; event?: (name: string) => void },
): {
  ready: Promise<void>;
  verifyApprovedOrder: (orderId: unknown, ip?: string) => Promise<ExcelDownloadGate>;
  markDownloaded: (orderId: string) => Promise<void>;
} {
  const c = cfg();
  const dataFile =
    process.env.EXCEL_ORDERS_FILE || path.join(process.cwd(), "data", "excel-orders.json");
  let items: ExcelOrder[] = [];
  const storage: StorageStatus = { enabled: c.enabled, state: "idle", lastSyncAt: null, lastError: null };
  let saving: Promise<void> | null = null;
  let dirty = false;
  /** 저장 전에 꼭 한 번은 원격 문서를 읽어, 다른 서버가 남긴 주문을 덮어쓰지 않게 한다. */
  let loaded = false;
  let loading: Promise<void> | null = null;

  const parseArray = <T,>(raw: unknown): T[] => {
    if (typeof raw !== "string" || !raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  };

  const normalizeItem = (row: any): ExcelOrder => ({
    id: normalizeId(row?.id),
    createdAt: typeof row?.createdAt === "string" ? row.createdAt : new Date().toISOString(),
    updatedAt: typeof row?.updatedAt === "string" ? row.updatedAt : "",
    name: clean(row?.name, 40),
    contact: clean(row?.contact, 80),
    estimateTitle: clean(row?.estimateTitle, 120),
    amount: EXCEL_PRICE,
    status: (EXCEL_ORDER_STATUSES as readonly string[]).includes(row?.status)
      ? (row.status as ExcelOrderStatus)
      : "pending",
    approvedAt: typeof row?.approvedAt === "string" ? row.approvedAt : "",
    rejectedAt: typeof row?.rejectedAt === "string" ? row.rejectedAt : "",
    rejectReason: typeof row?.rejectReason === "string" ? row.rejectReason : "",
    downloadCount:
      Number.isFinite(Number(row?.downloadCount)) && Number(row.downloadCount) > 0
        ? Math.round(Number(row.downloadCount))
        : 0,
    lastDownloadedAt: typeof row?.lastDownloadedAt === "string" ? row.lastDownloadedAt : "",
  });

  const readLocal = (): ExcelOrder[] => {
    try {
      if (!fs.existsSync(dataFile)) return [];
      const parsed = JSON.parse(fs.readFileSync(dataFile, "utf-8"));
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : [];
      return arr
        .filter((row: any) => row && typeof row.id === "string")
        .slice(-LIMIT)
        .map(normalizeItem)
        .filter((row: ExcelOrder) => row.id);
    } catch (err) {
      console.warn("[excel-orders] 로컬 백업을 읽지 못했습니다:", (err as Error)?.message);
      return [];
    }
  };

  const writeLocal = () => {
    try {
      fs.mkdirSync(path.dirname(dataFile), { recursive: true });
      fs.writeFileSync(
        dataFile,
        JSON.stringify({ items, updatedAt: new Date().toISOString() }, null, 2),
        "utf-8",
      );
    } catch (err) {
      console.warn("[excel-orders] 로컬 백업 저장 실패:", (err as Error)?.message);
    }
  };

  const readRemote = async (): Promise<ExcelOrder[]> => {
    const res = await fetch(docUrl(c), {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12000),
    });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`GET ${res.status}`);
    const body: any = await res.json();
    return parseArray<ExcelOrder>(body?.fields?.payload?.stringValue)
      .filter((row) => row && typeof row.id === "string")
      .slice(-LIMIT)
      .map(normalizeItem)
      .filter((row) => row.id);
  };

  const writeRemote = async () => {
    const payload = JSON.stringify(items);
    const res = await fetch(docUrl(c), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fields: {
          payload: { stringValue: payload },
          updatedAt: { integerValue: String(Date.now()) },
          site: { stringValue: "jip1" },
          version: { integerValue: "1" },
          checksum: {
            stringValue: crypto.createHash("sha256").update(payload).digest("hex").slice(0, 32),
          },
        },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`PATCH ${res.status} ${text.slice(0, 160)}`);
    }
    storage.state = "ok";
    storage.lastSyncAt = new Date().toISOString();
  };

  /**
   * 저장은 한 번에 하나만 돌리고, 그 사이 변경은 이어서 한 번 더 저장합니다.
   * 원격 목록을 한 번도 읽지 못한 상태에서 저장하면 다른 주문을 덮어쓸 수 있으므로,
   * 먼저 읽기를 다시 시도하고 그래도 실패하면 이번 저장은 건너뜁니다.
   */
  const persist = async () => {
    writeLocal();
    if (!c.enabled) return;
    if (!loaded) {
      await ensureLoaded();
      if (!loaded) {
        storage.state = "error";
        storage.lastError = storage.lastError || "원격 저장소를 읽지 못해 저장을 건너뛰었습니다.";
        console.warn("[excel-orders] 원격 목록을 읽지 못해 이번 저장을 건너뜁니다(덮어쓰기 방지).");
        return;
      }
    }
    if (saving) {
      dirty = true;
      return saving;
    }
    saving = (async () => {
      try {
        do {
          dirty = false;
          await writeRemote();
        } while (dirty);
      } catch (err) {
        storage.state = "error";
        storage.lastError = (err as Error)?.message || String(err);
        console.warn("[excel-orders] 주문 내역 저장 실패:", storage.lastError);
      } finally {
        saving = null;
      }
    })();
    return saving;
  };

  /** 원격 문서를 한 번만 읽어 메모리에 올린다(첫 요청 전에 기다리지 않아도 되게 캐시). */
  const ensureLoaded = async (): Promise<void> => {
    if (loaded) return;
    if (!c.enabled) {
      items = readLocal();
      loaded = true;
      return;
    }
    if (loading) return loading;
    loading = (async () => {
      try {
        const remote = await readRemote();
        items = remote;
        storage.state = "ok";
        storage.lastSyncAt = new Date().toISOString();
        loaded = true;
        writeLocal();
        console.log(`[excel-orders] 저장된 엑셀 주문 ${items.length}건을 불러왔습니다.`);
      } catch (err) {
        storage.state = "error";
        storage.lastError = (err as Error)?.message || String(err);
        console.warn("[excel-orders] 주문 내역 불러오기 실패:", storage.lastError);
      } finally {
        loading = null;
      }
    })();
    return loading;
  };

  const ready = (async () => {
    if (!c.enabled) {
      await ensureLoaded();
      console.log("[excel-orders] STATS_SYNC=off — 엑셀 주문은 로컬 data/excel-orders.json 에만 보관합니다.");
      return;
    }
    await ensureLoaded();
  })();

  // ── 요청 속도 제한(같은 접속 주소 기준) ─────────────────────
  const ipOf = (req: Request): string => {
    const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    return forwarded || req.ip || "unknown";
  };
  const tooMany = (bucket: Map<string, number[]>, ip: string, limit: number, windowMs: number): boolean => {
    const now = Date.now();
    const list = (bucket.get(ip) || []).filter((t) => now - t < windowMs);
    if (list.length >= limit) {
      bucket.set(ip, list);
      return true;
    }
    list.push(now);
    bucket.set(ip, list);
    if (bucket.size > 2000) bucket.delete(bucket.keys().next().value as string);
    return false;
  };
  const createRecent = new Map<string, number[]>();
  const lookupRecent = new Map<string, number[]>();
  const badIdRecent = new Map<string, number[]>();

  const publicOrder = (row: ExcelOrder) => ({
    id: row.id,
    status: row.status,
    amount: row.amount,
    productName: EXCEL_PRODUCT_NAME,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    approvedAt: row.approvedAt,
    rejectedAt: row.rejectedAt,
  });

  // ── 주문 신청 (공개) ────────────────────────────────────────
  app.post("/api/excel-orders", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (tooMany(createRecent, ipOf(req), 8, 60 * 60 * 1000)) {
      res.status(429).json({
        ok: false,
        error: "짧은 시간에 여러 번 신청되었습니다. 잠시 뒤에 다시 시도해 주세요.",
      });
      return;
    }
    await ensureLoaded();
    if (c.enabled && !loaded) {
      res.status(503).json({
        ok: false,
        error: "지금 주문 저장소 연결이 잠시 불안정합니다. 1분 뒤에 다시 신청해 주세요.",
      });
      return;
    }
    const body = req.body || {};
    const name = clean(body.name, 40);
    const contact = clean(body.contact, 80);
    const estimateTitle = clean(body.estimateTitle, 120);
    if (name.length < 2 || !isContact(contact)) {
      res.status(400).json({
        ok: false,
        error: "신청자 이름(2자 이상)과 연락처(휴대폰 번호) 또는 이메일을 정확히 적어 주세요.",
      });
      return;
    }
    const now = new Date().toISOString();
    const existing = new Set(items.map((it) => it.id));
    const row: ExcelOrder = {
      id: makeOrderId(existing),
      createdAt: now,
      updatedAt: now,
      name,
      contact,
      estimateTitle,
      amount: EXCEL_PRICE,
      status: "pending",
      approvedAt: "",
      rejectedAt: "",
      rejectReason: "",
      downloadCount: 0,
      lastDownloadedAt: "",
    };
    items.push(row);
    if (items.length > LIMIT) items = items.slice(-LIMIT);
    options.event?.("excel_order_create");
    await persist();
    res.json({ ok: true, order: { ...publicOrder(row), name: row.name } });
  });

  // ── 주문 상태 조회 (공개) — 이름·연락처는 돌려주지 않는다 ──────
  app.get("/api/excel-orders/:id", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (tooMany(lookupRecent, ipOf(req), 120, 10 * 60 * 1000)) {
      res.status(429).json({
        ok: false,
        error: "조회를 너무 여러 번 시도했습니다. 잠시 뒤에 다시 시도해 주세요.",
      });
      return;
    }
    await ensureLoaded();
    if (c.enabled && !loaded) {
      res.status(503).json({
        ok: false,
        error: "지금 주문 저장소 연결이 잠시 불안정합니다. 1분 뒤에 다시 시도해 주세요.",
      });
      return;
    }
    const id = normalizeId(req.params.id);
    const row = items.find((it) => it.id === id);
    if (!row) {
      res.status(404).json({
        ok: false,
        error: "주문번호를 찾을 수 없습니다. 주문번호를 확인해 주세요.",
      });
      return;
    }
    res.json({ ok: true, order: publicOrder(row) });
  });

  // ── 사장님 전용 주문 관리 ────────────────────────────────────
  app.get("/api/admin/excel-orders", options.requireAdmin, async (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    await ensureLoaded();
    res.json({
      ok: true,
      price: EXCEL_PRICE,
      productName: EXCEL_PRODUCT_NAME,
      bank: {
        name: EXCEL_BANK_NAME,
        account: EXCEL_BANK_ACCOUNT,
        holder: EXCEL_ACCOUNT_HOLDER,
        depositorSuffix: EXCEL_DEPOSITOR_SUFFIX,
      },
      statuses: EXCEL_ORDER_STATUSES,
      items: [...items].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
      storage,
    });
  });

  app.post(
    "/api/admin/excel-orders/:id/approve",
    options.requireAdmin,
    async (req: Request, res: Response) => {
      res.setHeader("Cache-Control", "no-store");
      await ensureLoaded();
      if (c.enabled && !loaded) {
        res.status(503).json({ ok: false, error: "주문 저장소 연결이 잠시 불안정합니다. 잠시 뒤 다시 시도해 주세요." });
        return;
      }
      const row = items.find((it) => it.id === normalizeId(req.params.id));
      if (!row) {
        res.status(404).json({ ok: false, error: "주문을 찾지 못했습니다." });
        return;
      }
      const now = new Date().toISOString();
      row.status = "approved";
      row.approvedAt = now;
      row.rejectedAt = "";
      row.rejectReason = "";
      row.updatedAt = now;
      await persist();
      res.json({ ok: true, item: row });
    },
  );

  app.post(
    "/api/admin/excel-orders/:id/reject",
    options.requireAdmin,
    async (req: Request, res: Response) => {
      res.setHeader("Cache-Control", "no-store");
      await ensureLoaded();
      if (c.enabled && !loaded) {
        res.status(503).json({ ok: false, error: "주문 저장소 연결이 잠시 불안정합니다. 잠시 뒤 다시 시도해 주세요." });
        return;
      }
      const row = items.find((it) => it.id === normalizeId(req.params.id));
      if (!row) {
        res.status(404).json({ ok: false, error: "주문을 찾지 못했습니다." });
        return;
      }
      const now = new Date().toISOString();
      row.status = "rejected";
      row.rejectedAt = now;
      row.rejectReason = clean(req.body?.reason, 200) || "관리자 취소";
      row.updatedAt = now;
      await persist();
      res.json({ ok: true, item: row });
    },
  );

  // ── 엑셀 다운로드 잠금 확인 (server.ts의 /api/download-excel 에서 호출) ──
  const verifyApprovedOrder = async (orderId: unknown, ip?: string): Promise<ExcelDownloadGate> => {
    await ensureLoaded();
    if (c.enabled && !loaded) {
      return {
        ok: false,
        httpStatus: 503,
        code: "storage_unavailable",
        error: "지금 주문 확인 저장소 연결이 잠시 불안정합니다. 1분 뒤에 다시 시도해 주세요.",
      };
    }
    const id = normalizeId(orderId);
    if (!id) {
      return {
        ok: false,
        httpStatus: 402,
        code: "payment_required",
        error: `엑셀 파일(.xlsx · 14시트)은 ${EXCEL_PRICE.toLocaleString("ko-KR")}원 유료 상품입니다. [엑셀 다운로드]에서 주문·입금 후 입금 확인(승인)을 받아야 내려받을 수 있습니다.`,
      };
    }
    const key = ip || "unknown";
    const now = Date.now();
    const badIds = (badIdRecent.get(key) || []).filter((t) => now - t < 10 * 60 * 1000);
    if (badIds.length >= 40) {
      return {
        ok: false,
        httpStatus: 429,
        code: "too_many_attempts",
        error: "주문번호 확인을 너무 여러 번 시도했습니다. 10분 뒤에 다시 시도해 주세요.",
      };
    }
    const row = items.find((it) => it.id === id);
    if (!row) {
      badIds.push(now);
      badIdRecent.set(key, badIds);
      return {
        ok: false,
        httpStatus: 403,
        code: "order_not_found",
        error: "주문번호를 찾을 수 없습니다. 주문번호를 확인하거나 [엑셀 다운로드]에서 새로 신청해 주세요.",
      };
    }
    if (row.status === "pending") {
      return {
        ok: false,
        httpStatus: 402,
        code: "payment_pending",
        error:
          "아직 입금 확인 전입니다. 19,000원 입금 후 관리자 확인(승인)까지 잠시 걸릴 수 있습니다. [상태 조회]를 눌러 확인해 주세요.",
      };
    }
    if (row.status === "rejected") {
      return {
        ok: false,
        httpStatus: 403,
        code: "order_rejected",
        error: "취소된 주문입니다. [엑셀 다운로드]에서 새로 신청해 주세요.",
      };
    }
    return { ok: true, order: row };
  };

  const markDownloaded = async (orderId: string): Promise<void> => {
    const row = items.find((it) => it.id === normalizeId(orderId));
    if (!row) return;
    const now = new Date().toISOString();
    row.downloadCount = (row.downloadCount || 0) + 1;
    row.lastDownloadedAt = now;
    row.updatedAt = now;
    await persist();
  };

  return { ready, verifyApprovedOrder, markDownloaded };
}
