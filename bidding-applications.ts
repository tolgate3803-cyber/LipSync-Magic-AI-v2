/**
 * 입찰 분석·자문 신청 접수 (제휴 업체 신청 관리) + 입찰 참여금 정산·미납 업체 차단
 *
 * - 방문자는 공고 카드에서 "이 공고 분석·자문 신청"을 눌러 회사명·사업자등록번호·담당자·연락처 등을 남깁니다.
 *   (POST /api/bidding/apply — 공개)
 * - 입찰 참여금은 공고의 추정가격(presmptPrce 등)의 0.1%를 천 원 단위로 반올림해 정하고(최소 50,000원 ~ 최대 1,000,000원),
 *   예치금 10%·잔금 90%로 나눠 estimatedPrice·feeAmount·deposit10·balance90에 함께 저장합니다.
 *   공고 미선택 신청은 기본 약정금 100,000원, 금액 정보가 없는 공고는 최소 약정금 50,000원입니다.
 *   계산 규칙은 bid-fee.ts 한 곳에 있으며 화면도 같은 함수를 씁니다.
 *   ※ 실제 PG 자동결제·자동이체·자동환불이 아닙니다. 사이트는 조건 안내와 정산 기록만 담당하고,
 *     입금·환불은 관리자가 확인해 상태를 남깁니다.
 * - 신청 목록·차단 목록은 사장님(#admin, ADMIN_PASSWORD 인증)만 읽고 고칠 수 있습니다.
 *   (GET/PATCH/DELETE /api/admin/bidding-applications, GET/POST/DELETE /api/admin/bidding-blocks)
 * - 미납(낙찰 후 잔금 90% 미입금)으로 차단된 업체명·사업자등록번호는 영구 차단 목록에 남고,
 *   같은 이름 또는 같은 사업자등록번호로 다시 신청하면 서버가 403으로 거부합니다.
 * - Render 무료 플랜은 재시작 때 파일이 사라지므로 방문 통계와 같은 방식으로
 *   Firebase Firestore 문서(configs/jip1_bidding_apps_v1)에 바로 저장합니다.
 *   같은 문서의 payload 필드에 신청 목록, blocks 필드에 차단 목록을 함께 저장합니다.
 * - 저장하는 개인정보는 신청서에 적힌 회사명·사업자등록번호·담당자명·연락처·면허/업종·메모뿐입니다.
 *   접속 IP나 브라우저 정보는 저장하지 않습니다.
 */
import crypto from "crypto";
import type { Express, Request, RequestHandler, Response } from "express";
import { BID_FEE_DEFAULT, BID_FEE_MAX, BID_FEE_MIN, BID_FEE_RATE, splitBidFee, settleBidFee } from "./bid-fee";

const DEFAULT_PROJECT_ID = "gen-lang-client-0252291188";
const DEFAULT_DATABASE_ID = "ai-studio-43592f94-3fb9-49c8-9989-3d96e7fb1737";
// Firebase 웹 API 키는 공개 값입니다(브라우저 번들에 이미 포함됨). 비밀 키가 아닙니다.
const DEFAULT_WEB_API_KEY = "AIzaSyA5_NFlb1fgePmDS27ZKir0Hz1IXm6W1KI";
const DOC_ID = "jip1_bidding_apps_v1";

/** 신청 진행 상태(상담·투찰 흐름) */
export const BIDDING_STATUSES = ["상담대기", "약정완료", "투찰진행", "낙찰·정산", "종료"] as const;
export type BiddingStatus = (typeof BIDDING_STATUSES)[number];

/** 참여금 정산 상태(예치금 10% · 잔금 90%) */
export const SETTLE_STATUSES = [
  "참여금 안내 전",
  "예치금 10% 확인",
  "미낙찰 · 환불 완료",
  "낙찰 · 잔금 90% 완납",
  "90% 미납 · 차단",
] as const;
export type SettleStatus = (typeof SETTLE_STATUSES)[number];

/** 기본 참여 약정금(원). 공고를 고르지 않은 신청에 씁니다. 예치금 10% + 잔금 90%로 나뉩니다. */
export const DEFAULT_FEE_TOTAL = BID_FEE_DEFAULT;

export const BLOCKED_MESSAGE =
  "미납 이력으로 입찰 참여가 제한된 업체/사업자번호입니다. 본 사이트의 모든 입찰 참여가 제한되며, 문의는 사이트 관리자에게 연락해 주세요.";

type Application = {
  id: string;
  createdAt: string;
  updatedAt: string;
  company: string;
  bizNo: string;
  manager: string;
  contact: string;
  license: string;
  noticeName: string;
  noticeNo: string;
  memo: string;
  status: BiddingStatus;
  adminMemo: string;
  /** 참여 약정금(원) */
  feeTotal: number;
  /** 예치금 10%(원) */
  depositAmount: number;
  /** 잔금 90%(원) */
  balanceAmount: number;
  /** 계산 기준 공고 추정가격(원). 0이면 금액 정보 없음 */
  estimatedPrice: number;
  /** 정산용 별칭 — 약정금 */
  feeAmount: number;
  /** 정산용 별칭 — 예치금 10% */
  deposit10: number;
  /** 정산용 별칭 — 잔금 90% */
  balance90: number;
  settleStatus: SettleStatus;
  /** 예치금 확인 시각 */
  depositConfirmedAt: string;
  /** 미낙찰 환불 처리 시각 */
  refundedAt: string;
  /** 잔금 90% 완납 시각 */
  settledAt: string;
  /** 미납으로 차단된 시각 */
  blockedAt: string;
};

/** 미납으로 입찰 참여가 영구 제한된 업체 */
type BlockedCompany = {
  id: string;
  company: string;
  bizNo: string;
  reason: string;
  blockedAt: string;
  /** 차단을 발생시킨 신청 id(수동 등록이면 빈 문자열) */
  applicationId: string;
  noticeName: string;
};

type StorageStatus = {
  enabled: boolean;
  state: "idle" | "ok" | "error";
  lastSyncAt: string | null;
  lastError: string | null;
};

const LIMIT = 500;
const BLOCK_LIMIT = 1000;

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

/** 사업자등록번호는 숫자만 남겨 10자리로 비교합니다(하이픈 무시). */
const bizDigits = (value: unknown): string =>
  String(typeof value === "string" ? value : "")
    .replace(/[^0-9]/g, "")
    .slice(0, 10);

/** 업체명 비교용: 공백·대소문자 무시 */
const nameKey = (value: unknown): string =>
  String(typeof value === "string" ? value : "")
    .replace(/\s+/g, "")
    .toLowerCase();

const feeParts = (feeTotal: number) => splitBidFee(feeTotal);

export function registerBiddingApplications(
  app: Express,
  options: { requireAdmin: RequestHandler; event?: (name: string) => void },
): { ready: Promise<void> } {
  const c = cfg();
  let items: Application[] = [];
  let blocks: BlockedCompany[] = [];
  const storage: StorageStatus = { enabled: c.enabled, state: "idle", lastSyncAt: null, lastError: null };
  let saving: Promise<void> | null = null;
  let dirty = false;
  /** 저장 전에 꼭 한 번은 원격 문서를 읽어, 다른 서버가 남긴 차단 목록을 덮어쓰지 않게 한다. */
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

  const normalizeItem = (row: any): Application => {
    // 새 기록은 estimatedPrice·feeAmount·deposit10·balance90을 쓰고,
    // 예전 기록(예: 오주건설)은 없으므로 기본 100,000원(10,000/90,000)으로 보여 준다.
    const storedFee = Number(row?.feeAmount ?? row?.feeTotal);
    const parts = feeParts(
      Number.isFinite(storedFee) && storedFee > 0 ? storedFee : DEFAULT_FEE_TOTAL,
    );
    const settle = (SETTLE_STATUSES as readonly string[]).includes(row?.settleStatus)
      ? (row.settleStatus as SettleStatus)
      : "참여금 안내 전";
    return {
      ...row,
      bizNo: bizDigits(row?.bizNo),
      feeTotal: parts.feeTotal,
      depositAmount: parts.deposit10,
      balanceAmount: parts.balance90,
      estimatedPrice: Number.isFinite(Number(row?.estimatedPrice)) && Number(row.estimatedPrice) > 0
        ? Math.round(Number(row.estimatedPrice))
        : 0,
      feeAmount: parts.feeTotal,
      deposit10: parts.deposit10,
      balance90: parts.balance90,
      settleStatus: settle,
      status: (BIDDING_STATUSES as readonly string[]).includes(row?.status)
        ? (row.status as BiddingStatus)
        : "상담대기",
      adminMemo: typeof row?.adminMemo === "string" ? row.adminMemo : "",
      depositConfirmedAt: typeof row?.depositConfirmedAt === "string" ? row.depositConfirmedAt : "",
      refundedAt: typeof row?.refundedAt === "string" ? row.refundedAt : "",
      settledAt: typeof row?.settledAt === "string" ? row.settledAt : "",
      blockedAt: typeof row?.blockedAt === "string" ? row.blockedAt : "",
    };
  };

  const normalizeBlock = (row: any): BlockedCompany => ({
    id: typeof row?.id === "string" && row.id ? row.id : crypto.randomBytes(8).toString("hex"),
    company: typeof row?.company === "string" ? row.company : "",
    bizNo: bizDigits(row?.bizNo),
    reason: typeof row?.reason === "string" ? row.reason : "",
    blockedAt: typeof row?.blockedAt === "string" ? row.blockedAt : new Date().toISOString(),
    applicationId: typeof row?.applicationId === "string" ? row.applicationId : "",
    noticeName: typeof row?.noticeName === "string" ? row.noticeName : "",
  });

  const readRemote = async (): Promise<{ items: Application[]; blocks: BlockedCompany[] } | null> => {
    const res = await fetch(docUrl(c), { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
    if (res.status === 404) return { items: [], blocks: [] };
    if (!res.ok) throw new Error(`GET ${res.status}`);
    const body: any = await res.json();
    return {
      items: parseArray<Application>(body?.fields?.payload?.stringValue)
        .filter((row) => row && typeof row.id === "string")
        .slice(-LIMIT)
        .map(normalizeItem),
      blocks: parseArray<BlockedCompany>(body?.fields?.blocks?.stringValue)
        .filter((row) => row && typeof row === "object")
        .slice(-BLOCK_LIMIT)
        .map(normalizeBlock),
    };
  };

  const writeRemote = async () => {
    const payload = JSON.stringify(items);
    const blockPayload = JSON.stringify(blocks);
    const res = await fetch(docUrl(c), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fields: {
          payload: { stringValue: payload },
          blocks: { stringValue: blockPayload },
          updatedAt: { integerValue: String(Date.now()) },
          site: { stringValue: "jip1" },
          version: { integerValue: "2" },
          checksum: {
            stringValue: crypto.createHash("sha256").update(`${payload}|${blockPayload}`).digest("hex").slice(0, 32),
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
   * 원격 목록을 한 번도 읽지 못한 상태에서 저장하면 다른 신청·차단 내역을 덮어쓸 수 있으므로,
   * 먼저 읽기를 다시 시도하고 그래도 실패하면 이번 저장은 건너뜁니다.
   */
  const persist = async () => {
    if (!c.enabled) return;
    if (!loaded) {
      await ensureLoaded();
      if (!loaded) {
        storage.state = "error";
        storage.lastError = storage.lastError || "원격 저장소를 읽지 못해 저장을 건너뛰었습니다.";
        console.warn("[bidding-apps] 원격 목록을 읽지 못해 이번 저장을 건너뜁니다(덮어쓰기 방지).");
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
        console.warn("[bidding-apps] 신청·차단 내역 저장 실패:", storage.lastError);
      } finally {
        saving = null;
      }
    })();
    return saving;
  };

  /** 원격 문서를 한 번만 읽어 메모리에 올린다(첫 요청 전에 기다리지 않아도 되게 캐시). */
  const ensureLoaded = async (): Promise<void> => {
    if (loaded || !c.enabled) return;
    if (loading) return loading;
    loading = (async () => {
      try {
        const remote = await readRemote();
        if (remote) {
          items = remote.items;
          blocks = remote.blocks;
          storage.state = "ok";
          storage.lastSyncAt = new Date().toISOString();
          console.log(
            `[bidding-apps] 저장된 자문 신청 ${items.length}건 · 차단 업체 ${blocks.length}곳을 불러왔습니다.`,
          );
        }
        loaded = true;
      } catch (err) {
        storage.state = "error";
        storage.lastError = (err as Error)?.message || String(err);
        console.warn("[bidding-apps] 신청 내역 불러오기 실패:", storage.lastError);
      } finally {
        loading = null;
      }
    })();
    return loading;
  };

  const ready = (async () => {
    if (!c.enabled) {
      console.log("[bidding-apps] STATS_SYNC=off — 신청 내역은 서버 메모리에만 보관합니다.");
      return;
    }
    await ensureLoaded();
  })();

  /** 차단 목록에 같은 사업자등록번호 또는 같은 업체명이 있는지 */
  const findBlock = (company: string, bizNo: string): BlockedCompany | undefined => {
    const biz = bizDigits(bizNo);
    const name = nameKey(company);
    return blocks.find((block) => {
      if (biz && block.bizNo && block.bizNo === biz) return true;
      if (name && block.company && nameKey(block.company) === name) return true;
      return false;
    });
  };

  /** 업체를 영구 차단 목록에 올리고 신청 상태를 '90% 미납 · 차단'으로 바꾼다. */
  const blockCompany = (row: Application, reason: string): BlockedCompany => {
    const now = new Date().toISOString();
    row.settleStatus = "90% 미납 · 차단";
    row.blockedAt = now;
    row.updatedAt = now;
    const existing = blocks.find(
      (block) =>
        (row.id && block.applicationId === row.id) ||
        (row.bizNo && block.bizNo === row.bizNo) ||
        (nameKey(row.company) && nameKey(block.company) === nameKey(row.company)),
    );
    if (existing) {
      existing.company = row.company || existing.company;
      existing.bizNo = row.bizNo || existing.bizNo;
      existing.reason = reason || existing.reason;
      existing.applicationId = existing.applicationId || row.id;
      existing.noticeName = row.noticeName || existing.noticeName;
      return existing;
    }
    const block: BlockedCompany = {
      id: crypto.randomBytes(8).toString("hex"),
      company: row.company,
      bizNo: row.bizNo,
      reason,
      blockedAt: now,
      applicationId: row.id,
      noticeName: row.noticeName,
    };
    blocks.push(block);
    if (blocks.length > BLOCK_LIMIT) blocks = blocks.slice(-BLOCK_LIMIT);
    return block;
  };

  // ── 신청 접수 속도 제한(같은 접속 주소 기준) ─────────────────
  const recent = new Map<string, number[]>();
  const ipOf = (req: Request): string => {
    const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    return forwarded || req.ip || "unknown";
  };
  const tooMany = (req: Request): boolean => {
    const ip = ipOf(req);
    const now = Date.now();
    const list = (recent.get(ip) || []).filter((t) => now - t < 60 * 60 * 1000);
    if (list.length >= 6) {
      recent.set(ip, list);
      return true;
    }
    list.push(now);
    recent.set(ip, list);
    if (recent.size > 2000) recent.delete(recent.keys().next().value as string);
    return false;
  };

  app.post("/api/bidding/apply", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (tooMany(req)) {
      res.status(429).json({ ok: false, error: "짧은 시간에 여러 번 신청되었습니다. 잠시 뒤에 다시 시도해 주세요." });
      return;
    }
    await ensureLoaded();
    if (c.enabled && !loaded) {
      res.status(503).json({
        ok: false,
        error: "지금 접수 저장소 연결이 잠시 불안정합니다. 1분 뒤에 다시 신청해 주세요.",
      });
      return;
    }
    const body = req.body || {};
    const company = clean(body.company, 80);
    const manager = clean(body.manager, 40);
    const contact = clean(body.contact, 60);
    const bizNo = bizDigits(body.bizNo);
    if (company.length < 2 || manager.length < 2 || contact.replace(/[^0-9]/g, "").length < 7) {
      res.status(400).json({ ok: false, error: "회사명·담당자명·연락처를 정확히 적어 주세요." });
      return;
    }
    if (bizNo.length !== 10) {
      res
        .status(400)
        .json({ ok: false, error: "사업자등록번호는 숫자 10자리입니다. 예: 123-45-67890 (하이픈은 있어도 됩니다)" });
      return;
    }
    // 미납으로 차단된 업체(사업자등록번호 또는 업체명 일치)는 접수 자체를 거부한다.
    const blocked = findBlock(company, bizNo);
    if (blocked) {
      res.status(403).json({
        ok: false,
        blocked: true,
        error: BLOCKED_MESSAGE,
        blockedAt: blocked.blockedAt,
      });
      return;
    }
    // 참여금은 공고 추정가격의 0.1%(천 원 단위, 5만~100만 원)로 서버가 다시 계산한다.
    // 금액 정보가 없는 공고·공고 미선택 신청은 보낸 약정금이 범위 안일 때만 쓰고 아니면 기본 약정금.
    const fee = settleBidFee(body.estimatedPrice, body.feeTotal);
    const now = new Date().toISOString();
    const row: Application = {
      id: crypto.randomBytes(8).toString("hex"),
      createdAt: now,
      updatedAt: now,
      company,
      bizNo,
      manager,
      contact,
      license: clean(body.license, 120),
      noticeName: clean(body.noticeName, 200),
      noticeNo: clean(body.noticeNo, 60),
      memo: clean(body.memo, 600),
      status: "상담대기",
      adminMemo: "",
      feeTotal: fee.feeTotal,
      depositAmount: fee.deposit10,
      balanceAmount: fee.balance90,
      estimatedPrice: fee.estimatedPrice,
      feeAmount: fee.feeTotal,
      deposit10: fee.deposit10,
      balance90: fee.balance90,
      settleStatus: "참여금 안내 전",
      depositConfirmedAt: "",
      refundedAt: "",
      settledAt: "",
      blockedAt: "",
    };
    items.push(row);
    if (items.length > LIMIT) items = items.slice(-LIMIT);
    options.event?.("bidding_apply");
    await persist();
    res.json({
      ok: true,
      id: row.id,
      createdAt: now,
      feeTotal: row.feeTotal,
      depositAmount: row.depositAmount,
      balanceAmount: row.balanceAmount,
      estimatedPrice: row.estimatedPrice,
      feeAmount: row.feeAmount,
      deposit10: row.deposit10,
      balance90: row.balance90,
    });
  });

  app.get("/api/admin/bidding-applications", options.requireAdmin, async (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    await ensureLoaded();
    res.json({
      ok: true,
      statuses: BIDDING_STATUSES,
      settleStatuses: SETTLE_STATUSES,
      defaultFeeTotal: DEFAULT_FEE_TOTAL,
      feeRule: { rate: BID_FEE_RATE, min: BID_FEE_MIN, max: BID_FEE_MAX, defaultTotal: BID_FEE_DEFAULT },
      items: [...items].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
      blocks: [...blocks].sort((a, b) => (a.blockedAt < b.blockedAt ? 1 : -1)),
      storage,
    });
  });

  app.patch("/api/admin/bidding-applications/:id", options.requireAdmin, async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    await ensureLoaded();
    const row = items.find((it) => it.id === req.params.id);
    if (!row) {
      res.status(404).json({ ok: false, error: "신청 내역을 찾지 못했습니다." });
      return;
    }
    const status = clean(req.body?.status, 20);
    if (status && !(BIDDING_STATUSES as readonly string[]).includes(status)) {
      res.status(400).json({ ok: false, error: "알 수 없는 진행 상태입니다." });
      return;
    }
    const settleStatus = clean(req.body?.settleStatus, 30);
    if (settleStatus && !(SETTLE_STATUSES as readonly string[]).includes(settleStatus)) {
      res.status(400).json({ ok: false, error: "알 수 없는 정산 상태입니다." });
      return;
    }
    if (status) row.status = status as BiddingStatus;
    if (typeof req.body?.adminMemo === "string") row.adminMemo = clean(req.body.adminMemo, 600);
    let block: BlockedCompany | undefined;
    if (settleStatus === "90% 미납 · 차단") {
      block = blockCompany(row, clean(req.body?.reason, 200) || "낙찰 후 잔금 90% 미납");
    } else if (settleStatus) {
      const now = new Date().toISOString();
      row.settleStatus = settleStatus as SettleStatus;
      row.updatedAt = now;
      if (settleStatus === "예치금 10% 확인" && !row.depositConfirmedAt) row.depositConfirmedAt = now;
      if (settleStatus === "미낙찰 · 환불 완료" && !row.refundedAt) row.refundedAt = now;
      if (settleStatus === "낙찰 · 잔금 90% 완납" && !row.settledAt) row.settledAt = now;
    }
    row.updatedAt = new Date().toISOString();
    await persist();
    res.json({ ok: true, item: row, block: block || null, blocks });
  });

  app.delete("/api/admin/bidding-applications/:id", options.requireAdmin, async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    await ensureLoaded();
    const before = items.length;
    items = items.filter((it) => it.id !== req.params.id);
    if (items.length === before) {
      res.status(404).json({ ok: false, error: "신청 내역을 찾지 못했습니다." });
      return;
    }
    await persist();
    res.json({ ok: true });
  });

  // ── 미납 차단 목록 ───────────────────────────────────────────
  app.get("/api/admin/bidding-blocks", options.requireAdmin, async (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    await ensureLoaded();
    res.json({ ok: true, blocks: [...blocks].sort((a, b) => (a.blockedAt < b.blockedAt ? 1 : -1)), storage });
  });

  /** 관리자가 직접 차단 등록(사이트 밖에서 확인된 미납 업체 등) */
  app.post("/api/admin/bidding-blocks", options.requireAdmin, async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    await ensureLoaded();
    const company = clean(req.body?.company, 80);
    const bizNo = bizDigits(req.body?.bizNo);
    const reason = clean(req.body?.reason, 200) || "미납 이력";
    if (company.length < 2 && bizNo.length !== 10) {
      res.status(400).json({ ok: false, error: "업체명 또는 사업자등록번호(10자리) 중 하나는 정확히 적어 주세요." });
      return;
    }
    const now = new Date().toISOString();
    const existing = findBlock(company, bizNo);
    if (existing) {
      if (company) existing.company = company;
      if (bizNo) existing.bizNo = bizNo;
      existing.reason = reason;
      await persist();
      res.json({ ok: true, block: existing, blocks });
      return;
    }
    const block: BlockedCompany = {
      id: crypto.randomBytes(8).toString("hex"),
      company,
      bizNo,
      reason,
      blockedAt: now,
      applicationId: "",
      noticeName: "",
    };
    blocks.push(block);
    if (blocks.length > BLOCK_LIMIT) blocks = blocks.slice(-BLOCK_LIMIT);
    await persist();
    res.json({ ok: true, block, blocks });
  });

  app.delete("/api/admin/bidding-blocks/:id", options.requireAdmin, async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    await ensureLoaded();
    const block = blocks.find((b) => b.id === req.params.id);
    if (!block) {
      res.status(404).json({ ok: false, error: "차단 내역을 찾지 못했습니다." });
      return;
    }
    blocks = blocks.filter((b) => b.id !== block.id);
    // 차단 해제한 신청은 '예치금 10% 확인' 상태로 되돌려 관리자가 다시 판단하게 한다.
    const linked = items.find(
      (it) =>
        (block.applicationId && it.id === block.applicationId) ||
        (block.bizNo && it.bizNo === block.bizNo) ||
        (nameKey(block.company) && nameKey(it.company) === nameKey(block.company)),
    );
    if (linked && linked.settleStatus === "90% 미납 · 차단") {
      linked.settleStatus = "예치금 10% 확인";
      linked.blockedAt = "";
      linked.updatedAt = new Date().toISOString();
    }
    await persist();
    res.json({ ok: true, blocks, item: linked || null });
  });

  // ── 나라장터 개찰결과(낙찰정보) 조회 ─────────────────────────
  // 입찰공고번호로 나라장터 낙찰정보서비스(ScsbidInfoService)를 조회해
  // 최종낙찰 업체와 신청 업체를 대조한다. 인증키에 이 서비스 활용신청이 없으면
  // 오류로 멈추지 않고 '활용신청 필요' 안내와 직접 확인 링크를 돌려준다.
  const RESULT_ENDPOINTS: Array<{ biz: "cnstwk" | "servc" | "thng"; op: string }> = [
    { biz: "cnstwk", op: "getScsbidListSttusCnstwk" },
    { biz: "servc", op: "getScsbidListSttusServc" },
    { biz: "thng", op: "getScsbidListSttusThng" },
  ];
  const G2B_RESULT_BASE = "https://apis.data.go.kr/1230000/as/ScsbidInfoService";
  const RESULT_LINKS = [
    { label: "공공데이터포털 · 낙찰정보서비스 활용신청", url: "https://www.data.go.kr/data/15129397/openapi.do" },
    { label: "나라장터에서 공고번호로 직접 확인", url: "https://www.g2b.go.kr" },
  ];
  const resultCache = new Map<string, { at: number; payload: Record<string, unknown> }>();

  const g2bKey = (): string =>
    String(process.env.G2B_API_KEY || process.env.DATA_GO_KR_SERVICE_KEY || process.env.BID_API_KEY || "").trim();

  const keyParamOf = (key: string) => (/%[0-9A-Fa-f]{2}/.test(key) ? key : encodeURIComponent(key));

  const normCompany = (value: unknown): string =>
    String(typeof value === "string" ? value : "")
      .replace(/[^0-9a-z가-힣]/gi, "")
      .toLowerCase();

  const pick = (row: any, names: string[]): string => {
    for (const name of names) {
      const value = row?.[name];
      if (typeof value === "string" && value.trim()) return value.trim();
      if (typeof value === "number" && Number.isFinite(value)) return String(value);
    }
    return "";
  };

  type ResultEntry = { company: string; bizNo: string; amount: number; rank: string; openedAt: string };

  const parseG2bItems = (body: any): { items?: any[]; error?: { code: string; msg: string } } => {
    const headerError = body?.OpenAPI_ServiceResponse?.cmmMsgHeader;
    if (headerError) {
      return {
        error: {
          code: String(headerError.returnReasonCode || headerError.resultCode || ""),
          msg: String(headerError.errMsg || headerError.returnAuthMsg || "오류"),
        },
      };
    }
    const header = body?.response?.header;
    const code = String(header?.resultCode ?? "");
    if (code && code !== "00" && code !== "0") {
      return { error: { code, msg: String(header?.resultMsg || "오류") } };
    }
    let items = body?.response?.body?.items?.item;
    if (items && !Array.isArray(items)) items = [items];
    return { items: Array.isArray(items) ? items : [] };
  };

  app.get("/api/admin/bidding-result", options.requireAdmin, async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const bidNtceNo = clean(req.query.bidNtceNo, 30).replace(/[^0-9A-Za-z]/g, "");
    const bidNtceOrd = bizDigits(req.query.bidNtceOrd).slice(0, 3);
    const company = clean(req.query.company, 80);
    const bizNo = bizDigits(req.query.bizNo);
    if (bidNtceNo.length < 6) {
      res.status(400).json({ ok: false, status: "error", message: "공고번호가 없어 개찰결과를 조회할 수 없습니다." });
      return;
    }
    const key = g2bKey();
    if (key.length < 10) {
      res.json({
        ok: true,
        status: "no-key",
        message: "서버에 나라장터 인증키(G2B_API_KEY)가 없어 개찰결과를 자동으로 불러오지 못했습니다.",
        notice: { no: bidNtceNo, ord: bidNtceOrd },
        links: RESULT_LINKS,
      });
      return;
    }

    const cacheKey = `${bidNtceNo}|${bidNtceOrd}`;
    const cached = resultCache.get(cacheKey);
    if (cached && Date.now() - cached.at < 3 * 60 * 1000) {
      res.json(cached.payload);
      return;
    }

    let needApproval = false;
    let apiError = "";
    let entries: ResultEntry[] = [];
    for (const target of RESULT_ENDPOINTS) {
      const params = new URLSearchParams({
        pageNo: "1",
        numOfRows: "20",
        inqryDiv: "1",
        type: "json",
        bidNtceNo,
      });
      const url = `${G2B_RESULT_BASE}/${target.op}?${params.toString()}&serviceKey=${keyParamOf(key)}`;
      try {
        const upstream = await fetch(url, {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(20000),
        });
        const text = await upstream.text();
        let body: any = null;
        try {
          body = JSON.parse(text);
        } catch {
          // XML로 오는 오류 응답은 키워드로만 판별한다.
          if (/SERVICE_KEY_IS_NOT_REGISTERED|SERVICE_ACCESS_DENIED|PERMISSION_DENIED/i.test(text)) needApproval = true;
          apiError = apiError || "낙찰정보 응답을 해석하지 못했습니다.";
          if (needApproval) break;
          continue;
        }
        const parsed = parseG2bItems(body);
        if (parsed.error) {
          apiError = `${parsed.error.code} ${parsed.error.msg}`.trim();
          if (["30", "20", "12"].includes(parsed.error.code)) {
            needApproval = true;
            break;
          }
          continue;
        }
        const rows = (parsed.items || []).filter((row) => {
          const no = pick(row, ["bidNtceNo", "bidNtceNo"]) || bidNtceNo;
          return !no || String(no) === bidNtceNo;
        });
        const mapped: ResultEntry[] = rows.map((row) => ({
          company: pick(row, ["bidwinnrNm", "bidwinnrCorpNm", "winnrNm", "corpNm"]),
          bizNo: bizDigits(pick(row, ["bidwinnrBizno", "bidwinnrBizNo", "winnrBizno", "bizno"])),
          amount: Number(pick(row, ["sucsfbidAmt", "sucsfBidAmt", "sbidAmt", "bidAmt"]).replace(/[^0-9]/g, "")) || 0,
          rank: pick(row, ["rnk", "bidRnk", "opengRnk"]),
          openedAt: pick(row, ["rlOpengDt", "opengDt", "bidOpengDt"]),
        }));
        if (mapped.length > 0) {
          entries = mapped;
          break;
        }
      } catch (err) {
        apiError = (err as Error)?.message || String(err);
      }
    }

    const links = RESULT_LINKS;
    let payload: Record<string, unknown>;
    if (needApproval) {
      payload = {
        ok: true,
        status: "need-approval",
        message:
          "낙찰정보 API(조달청_나라장터 낙찰정보서비스) 추가 활용신청이 필요합니다. 공공데이터포털에서 활용신청(자동승인)하면 이 버튼으로 바로 개찰결과가 조회됩니다.",
        detail: apiError,
        notice: { no: bidNtceNo, ord: bidNtceOrd },
        links,
      };
    } else if (entries.length === 0) {
      payload = {
        ok: true,
        status: apiError ? "error" : "no-result",
        message: apiError
          ? `낙찰정보를 불러오지 못했습니다. (${apiError})`
          : "아직 개찰 전이거나 낙찰정보가 없습니다. 개찰이 끝난 뒤 다시 눌러 확인해 주세요.",
        notice: { no: bidNtceNo, ord: bidNtceOrd },
        links,
      };
    } else {
      // 최종낙찰(1순위) 업체를 골라 신청 업체와 대조한다.
      const sorted = [...entries].sort((a, b) => (Number(a.rank) || 99) - (Number(b.rank) || 99));
      const winner = sorted.find((row) => row.company) || sorted[0];
      const winnerName = normCompany(winner.company);
      const applicantName = normCompany(company);
      const sameBizNo = Boolean(bizNo) && winner.bizNo === bizNo;
      const sameName =
        Boolean(winnerName) &&
        Boolean(applicantName) &&
        (winnerName === applicantName ||
          winnerName.includes(applicantName) ||
          applicantName.includes(winnerName));
      payload = {
        ok: true,
        status: sameBizNo || sameName ? "won" : "lost",
        message:
          sameBizNo || sameName
            ? `당첨(낙찰 일치) — 최종낙찰 업체 ${winner.company}`
            : `탈락(타업체 낙찰) — 최종낙찰 업체 ${winner.company || "확인 불가"}`,
        notice: { no: bidNtceNo, ord: bidNtceOrd },
        applicant: { company, bizNo },
        winner,
        entries: sorted.slice(0, 5),
        links,
      };
    }
    // 활용신청 필요·오류는 짧게, 정상 결과는 3분간 기억해 호출 한도를 아낀다.
    resultCache.set(cacheKey, { at: Date.now(), payload });
    if (resultCache.size > 300) resultCache.delete(resultCache.keys().next().value as string);
    res.json(payload);
  });

  return { ready };
}
