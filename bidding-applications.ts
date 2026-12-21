/**
 * 입찰 분석·자문 신청 접수 (제휴 업체 신청 관리) + 입찰 참여금 정산·미납 업체 차단
 *
 * - 방문자는 공고 카드에서 "이 공고 분석·자문 신청"을 눌러 회사명·사업자등록번호·담당자·연락처 등을 남깁니다.
 *   (POST /api/bidding/apply — 공개)
 * - 입찰 참여금은 공고의 추정가격(presmptPrce 등)의 0.1%를 천 원 단위로 반올림해 정하고(최소 50,000원 ~ 최대 1,000,000원),
 *   계약금 5%(소멸성·환불 불가)·잔금 95%로 나눠 estimatedPrice·feeAmount·contract5·balance95에 함께 저장합니다.
 *   공고 미선택 신청은 기본 약정금 100,000원, 금액 정보가 없는 공고는 최소 약정금 50,000원입니다.
 *   계산 규칙은 bid-fee.ts 한 곳에 있으며 화면도 같은 함수를 씁니다.
 *   ※ 실제 PG 자동결제·자동이체가 아닙니다. 사이트는 조건 안내와 정산 기록만 담당하고,
 *     입금은 관리자가 확인해 상태를 남깁니다. 단, 신청자가 입금 완료를 신고하면(금액·입금자명·본인확인 일치)
 *     관리자 확인 전이라도 추천 예상가가 자동 개방됩니다. 허위 신고는 관리자가 개방을 취소할 수 있습니다.
 * - 신청 목록·차단 목록은 사장님(#admin, ADMIN_PASSWORD 인증)만 읽고 고칠 수 있습니다.
 *   (GET/PATCH/DELETE /api/admin/bidding-applications, GET/POST/DELETE /api/admin/bidding-blocks)
 * - 사장님은 #admin 에서 신청 건마다 추천 예상가(원)·분석 메모를 저장할 수 있고(PATCH),
 *   그 값은 신청자가 자기 신청을 조회할 때만 보입니다.
 *   (POST /api/bidding/lookup — 사업자등록번호 또는 업체명 + 연락처 뒤 4자리 일치 건만 반환)
 * - 미납(낙찰 후 잔금 95% 미입금)으로 차단된 업체명·사업자등록번호는 영구 차단 목록에 남고,
 *   같은 이름 또는 같은 사업자등록번호로 다시 신청하면 서버가 403으로 거부합니다.
 * - Render 무료 플랜은 재시작 때 파일이 사라지므로 방문 통계와 같은 방식으로
 *   Firebase Firestore 문서(configs/jip1_bidding_apps_v1)에 바로 저장합니다.
 *   같은 문서의 payload 필드에 신청 목록, blocks 필드에 차단 목록을 함께 저장합니다.
 * - 저장하는 개인정보는 신청서에 적힌 회사명·사업자등록번호·담당자명·연락처·면허/업종·메모와 계약 동의·서명 기록뿐입니다.
 *   계약금은 소멸성이며 입찰에 떨어지더라도 입찰 참여수수료로 대체되고, 미낙찰 시에도 환불되지 않습니다.
 *   접속 IP나 브라우저 정보는 저장하지 않습니다.
 */
import crypto from "crypto";
import type { Express, Request, RequestHandler, Response } from "express";
import {
  BID_CONTRACT_VERSION,
  BID_FEE_DEFAULT,
  BID_FEE_MAX,
  BID_FEE_MIN,
  BID_FEE_RATE,
  splitBidFee,
  settleBidFee,
} from "./bid-fee";
import { RECOMMEND_DISCLAIMER_LONG, autoFillNote, floorReferencePrice } from "./recommend";

const DEFAULT_PROJECT_ID = "gen-lang-client-0252291188";
const DEFAULT_DATABASE_ID = "ai-studio-43592f94-3fb9-49c8-9989-3d96e7fb1737";
// Firebase 웹 API 키는 공개 값입니다(브라우저 번들에 이미 포함됨). 비밀 키가 아닙니다.
const DEFAULT_WEB_API_KEY = "AIzaSyA5_NFlb1fgePmDS27ZKir0Hz1IXm6W1KI";
const DOC_ID = "jip1_bidding_apps_v1";

/** 신청 진행 상태(상담·투찰 흐름) */
export const BIDDING_STATUSES = ["상담대기", "약정완료", "투찰진행", "낙찰·정산", "종료"] as const;
export type BiddingStatus = (typeof BIDDING_STATUSES)[number];

/** 참여금 정산 상태(계약금 5%(소멸성·환불 불가) · 잔금 95%) */
export const SETTLE_STATUSES = [
  "참여금 안내 전",
  "계약금 5% 확인",
  "미낙찰 · 계약금 환불 불가 종료",
  "낙찰 · 잔금 95% 완납",
  "95% 미납 · 차단",
] as const;
export type SettleStatus = (typeof SETTLE_STATUSES)[number];

/** 기본 참여 약정금(원). 공고를 고르지 않은 신청에 씁니다. 계약금 5%(소멸성·환불 불가) + 잔금 95%로 나뉩니다. */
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
  /** 계약금 5%(소멸성·환불 불가)(원) */
  depositAmount: number;
  /** 잔금 95%(원) */
  balanceAmount: number;
  /** 계산 기준 공고 추정가격(원). 0이면 금액 정보 없음 */
  estimatedPrice: number;
  /** 정산용 별칭 — 약정금 */
  feeAmount: number;
  /** 정산용 별칭 — 계약금 5%(소멸성·환불 불가) */
  deposit10: number;
  /** 정산용 별칭 — 잔금 95% */
  balance90: number;
  /** 계약금 5%(원, 소멸성·환불 불가) */
  contract5: number;
  /** 낙찰 시 잔금 95%(원) */
  balance95: number;
  /** 계약서 동의·서명 시각(ISO). 예전 신청은 빈 문자열 */
  contractAgreedAt: string;
  /** 동의한 계약서 버전 */
  contractVersion: string;
  /** 서명자 이름(담당자명) */
  signerName: string;
  /** 전자서명 이미지(data URL, PNG). 관리자만 조회 가능 */
  signatureDataUrl: string;
  settleStatus: SettleStatus;
  /** 계약금 확인 시각 */
  depositConfirmedAt: string;
  /** 신청자 입금 완료 신고 시각(자동 개방 근거) */
  depositDeclaredAt: string;
  depositDeclaredAmount: number;
  depositDeclaredName: string;
  /** 신고로 추천 예상가가 자동 개방된 시각 */
  autoUnlockedAt: string;
  /** 관리자가 허위 신고 등으로 자동 개방을 취소한 시각 */
  unlockRevokedAt: string;
  /** 미낙찰 종료 처리 시각(예전 환불 기록 호환) */
  refundedAt: string;
  /** 잔금 95% 완납 시각 */
  settledAt: string;
  /** 미납으로 차단된 시각 */
  blockedAt: string;
  /** 사장님이 입력한 추천 예상가(원). 0이면 미입력 */
  recommendedPrice: number;
  /** 추천 예상가 분석 메모 */
  recommendedNote: string;
  /** 추천 예상가 마지막 저장 시각 */
  recommendedUpdatedAt: string;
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
    // 새 기록은 estimatedPrice·feeAmount·contract5·balance95을 쓰고,
    // 예전 기록(예: 오주건설)은 없으므로 기본 100,000원(계약금 5,000/잔금 95,000)으로 보여 준다.
    const storedFee = Number(row?.feeAmount ?? row?.feeTotal);
    const parts = feeParts(
      Number.isFinite(storedFee) && storedFee > 0 ? storedFee : DEFAULT_FEE_TOTAL,
    );
    const legacySettle: Record<string, SettleStatus> = {
      "예치금 10% 확인": "계약금 5% 확인",
      "미낙찰 · 환불 완료": "미낙찰 · 계약금 환불 불가 종료",
      "낙찰 · 잔금 90% 완납": "낙찰 · 잔금 95% 완납",
      "90% 미납 · 차단": "95% 미납 · 차단",
    };
    const settle = (SETTLE_STATUSES as readonly string[]).includes(row?.settleStatus)
      ? (row.settleStatus as SettleStatus)
      : legacySettle[String(row?.settleStatus || "")] || "참여금 안내 전";
    return {
      ...row,
      bizNo: bizDigits(row?.bizNo),
      feeTotal: parts.feeTotal,
      depositAmount: parts.contract5,
      balanceAmount: parts.balance95,
      estimatedPrice: Number.isFinite(Number(row?.estimatedPrice)) && Number(row.estimatedPrice) > 0
        ? Math.round(Number(row.estimatedPrice))
        : 0,
      feeAmount: parts.feeTotal,
      deposit10: parts.contract5,
      contract5: parts.contract5,
      balance90: parts.balance95,
      balance95: parts.balance95,
      settleStatus: settle,
      status: (BIDDING_STATUSES as readonly string[]).includes(row?.status)
        ? (row.status as BiddingStatus)
        : "상담대기",
      adminMemo: typeof row?.adminMemo === "string" ? row.adminMemo : "",
      depositConfirmedAt: typeof row?.depositConfirmedAt === "string" ? row.depositConfirmedAt : "",
      depositDeclaredAt: typeof row?.depositDeclaredAt === "string" ? row.depositDeclaredAt : "",
      depositDeclaredAmount: Number.isFinite(Number(row?.depositDeclaredAmount)) ? Math.round(Number(row.depositDeclaredAmount)) : 0,
      depositDeclaredName: typeof row?.depositDeclaredName === "string" ? row.depositDeclaredName : "",
      autoUnlockedAt: typeof row?.autoUnlockedAt === "string" ? row.autoUnlockedAt : "",
      unlockRevokedAt: typeof row?.unlockRevokedAt === "string" ? row.unlockRevokedAt : "",
      refundedAt: typeof row?.refundedAt === "string" ? row.refundedAt : "",
      settledAt: typeof row?.settledAt === "string" ? row.settledAt : "",
      blockedAt: typeof row?.blockedAt === "string" ? row.blockedAt : "",
      recommendedPrice:
        Number.isFinite(Number(row?.recommendedPrice)) && Number(row.recommendedPrice) > 0
          ? Math.round(Number(row.recommendedPrice))
          : 0,
      recommendedNote: typeof row?.recommendedNote === "string" ? row.recommendedNote : "",
      recommendedUpdatedAt: typeof row?.recommendedUpdatedAt === "string" ? row.recommendedUpdatedAt : "",
      contractAgreedAt: typeof row?.contractAgreedAt === "string" ? row.contractAgreedAt : "",
      contractVersion: typeof row?.contractVersion === "string" ? row.contractVersion : "",
      signerName: typeof row?.signerName === "string" ? row.signerName : "",
      signatureDataUrl:
        typeof row?.signatureDataUrl === "string" &&
        row.signatureDataUrl.startsWith("data:image/png;base64,") &&
        row.signatureDataUrl.length <= 300000
          ? row.signatureDataUrl
          : "",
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

  /** 업체를 영구 차단 목록에 올리고 신청 상태를 '95% 미납 · 차단'으로 바꾼다. */
  const blockCompany = (row: Application, reason: string): BlockedCompany => {
    const now = new Date().toISOString();
    row.settleStatus = "95% 미납 · 차단";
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
    // 계약서 동의와 전자서명이 없으면 접수하지 않는다.
    // 계약금은 소멸성이며 입찰에 떨어지더라도 입찰 참여수수료로 대체되고 환불되지 않는다.
    const signatureDataUrl = typeof body.signatureDataUrl === "string" ? body.signatureDataUrl : "";
    if (
      body.contractAgreed !== true ||
      !signatureDataUrl.startsWith("data:image/png;base64,") ||
      signatureDataUrl.length < 200 ||
      signatureDataUrl.length > 300000
    ) {
      res.status(400).json({
        ok: false,
        error:
          "계약서를 확인하고 동의한 뒤 서명해 주세요. 계약금은 소멸성이며 입찰에 떨어지더라도 입찰 참여수수료로 대체되어 환불되지 않습니다.",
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
      depositAmount: fee.contract5,
      balanceAmount: fee.balance95,
      estimatedPrice: fee.estimatedPrice,
      feeAmount: fee.feeTotal,
      deposit10: fee.contract5,
      contract5: fee.contract5,
      balance90: fee.balance95,
      balance95: fee.balance95,
      settleStatus: "참여금 안내 전",
      depositConfirmedAt: "",
      depositDeclaredAt: "",
      depositDeclaredAmount: 0,
      depositDeclaredName: "",
      autoUnlockedAt: "",
      unlockRevokedAt: "",
      refundedAt: "",
      settledAt: "",
      blockedAt: "",
      recommendedPrice: 0,
      recommendedNote: "",
      recommendedUpdatedAt: "",
      contractAgreedAt: now,
      contractVersion: BID_CONTRACT_VERSION,
      signerName: manager,
      signatureDataUrl,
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
      deposit10: row.contract5,
        contract5: row.contract5,
      balance90: row.balance95,
        balance95: row.balance95,
    });
  });

  const lookupRecent = new Map<string, number[]>();
  const lookupTooMany = (req: Request): boolean => {
    const ip = ipOf(req);
    const now = Date.now();
    const list = (lookupRecent.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
    if (list.length >= 15) {
      lookupRecent.set(ip, list);
      return true;
    }
    list.push(now);
    lookupRecent.set(ip, list);
    if (lookupRecent.size > 2000) lookupRecent.delete(lookupRecent.keys().next().value as string);
    return false;
  };

  /** 추천 예상가 개방 여부: 관리자 입금 확인 또는 입금 신고 자동 개방(취소되지 않음) */
  const isUnlocked = (row: Application): boolean =>
    Boolean(row.depositConfirmedAt) ||
    row.settleStatus === "계약금 5% 확인" ||
    row.settleStatus === "낙찰 · 잔금 95% 완납" ||
    (Boolean(row.autoUnlockedAt) && !row.unlockRevokedAt);

  /** 개방 시 보여 줄 추천 예상가: 관리자 입력값 우선, 없으면 추정가격×낙찰하한율 자동 계산 */
  const effectiveRecommend = (row: Application): { price: number; note: string; auto: boolean } => {
    if (row.recommendedPrice > 0) return { price: row.recommendedPrice, note: row.recommendedNote, auto: false };
    const auto = floorReferencePrice(row.estimatedPrice);
    if (auto > 0) return { price: auto, note: autoFillNote(row.estimatedPrice, auto), auto: true };
    return { price: 0, note: "", auto: true };
  };

  // ── 계약금 입금 신고 → 자동 개방 ─────────────────────────────
  // 무통장 입금은 서버가 직접 확인할 수 없으므로, 신청자가 입금 완료를 신고하면
  // 본인확인(사업자번호/업체명+연락처 뒷4자리)·정확한 계약금 금액·입금자명(업체명 포함)이
  // 모두 맞을 때만 관리자 확인 없이 추천 예상가를 자동 개방한다.
  // 신고 기록은 관리자 화면에 남고, 허위 신고면 관리자가 개방을 취소할 수 있다.
  app.post("/api/bidding/deposit-declare", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (lookupTooMany(req)) {
      res.status(429).json({ ok: false, error: "시도가 너무 많습니다. 10분 뒤에 다시 시도해 주세요." });
      return;
    }
    await ensureLoaded();
    if (c.enabled && !loaded) {
      res.status(503).json({ ok: false, error: "지금 저장소 연결이 잠시 불안정합니다. 1분 뒤에 다시 시도해 주세요." });
      return;
    }
    const body = req.body || {};
    const id = clean(body.id, 40);
    const ref = clean(body.ref, 20);
    const bizNo = bizDigits(body.bizNo);
    const company = clean(body.company, 80);
    const last4 = String(body.contactLast4 ?? body.last4 ?? "").replace(/[^0-9]/g, "").slice(0, 4);
    const amount = Math.round(Number(String(body.amount ?? "").replace(/[^0-9]/g, "")) || 0);
    const depositorName = clean(body.depositorName, 80);
    if (body.declared !== true) {
      res.status(400).json({ ok: false, error: "입금 완료 신고에 동의해 주세요. 허위 신고 시 자동 개방이 취소되고 입찰 참여가 제한될 수 있습니다." });
      return;
    }
    const row = items
      .filter((it) => {
        if (id && it.id !== id) return false;
        if (!id && ref && !it.id.startsWith(ref)) return false;
        if (!id && !ref) return false;
        const bizOk = bizNo.length === 10 && it.bizNo === bizNo;
        const nameOk = company.length >= 2 && nameKey(it.company) === nameKey(company);
        if (!bizOk && !nameOk) return false;
        const digits = String(it.contact || "").replace(/[^0-9]/g, "");
        return last4.length === 4 && digits.endsWith(last4);
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
    if (!row) {
      res.status(404).json({ ok: false, error: "신청 내역과 본인 정보가 일치하지 않습니다. 사업자등록번호와 연락처 뒷 4자리를 확인해 주세요." });
      return;
    }
    if (findBlock(row.company, row.bizNo) || row.settleStatus === "95% 미납 · 차단") {
      res.status(403).json({ ok: false, blocked: true, error: BLOCKED_MESSAGE });
      return;
    }
    if (row.unlockRevokedAt && !row.depositConfirmedAt) {
      res.status(403).json({ ok: false, error: "자동 개방이 취소된 신청입니다. 관리자에게 연락해 주세요." });
      return;
    }
    if (amount !== row.contract5) {
      res.status(400).json({ ok: false, error: `입금 금액이 계약금 ${row.contract5.toLocaleString("ko-KR")}원과 다릅니다. 정확한 금액을 입금한 뒤 신고해 주세요.` });
      return;
    }
    if (!nameKey(depositorName).includes(nameKey(row.company))) {
      res.status(400).json({ ok: false, error: `입금자명은 업체명을 포함해 주세요. 예: ${row.company}(입찰계약금)` });
      return;
    }
    const now = new Date().toISOString();
    if (!row.depositDeclaredAt) {
      row.depositDeclaredAt = now;
      row.depositDeclaredAmount = amount;
      row.depositDeclaredName = depositorName;
    }
    if (!row.autoUnlockedAt) row.autoUnlockedAt = now;
    row.updatedAt = now;
    options.event?.("bidding_deposit_declare");
    await persist();
    const rec = effectiveRecommend(row);
    res.json({
      ok: true,
      unlocked: true,
      ref: row.id.slice(0, 8),
      depositDeclaredAt: row.depositDeclaredAt,
      autoUnlockedAt: row.autoUnlockedAt,
      estimatedPrice: row.estimatedPrice,
      recommendedPrice: rec.price,
      recommendedNote: rec.note,
      recommendedAuto: rec.auto,
      disclaimer: RECOMMEND_DISCLAIMER_LONG,
    });
  });

  // ── 신청자 본인 조회 ────────────────────────────────────────
  // 사업자등록번호(또는 업체명) + 신청 시 적은 연락처 뒷 4자리가 모두 맞을 때만
  // 그 신청 건의 정산 상태와 사장님이 입력한 추천 예상가·분석 메모를 돌려준다.
  // 전체 신청 목록이나 다른 업체 정보는 절대 내려보내지 않는다.

  /** 연락처는 가운데를 지워 보여 준다 (010-****-5678) */
  const maskContact = (value: string): string => {
    const digits = String(value || "").replace(/[^0-9]/g, "");
    if (digits.length < 7) return "****";
    return `${digits.slice(0, 3)}-****-${digits.slice(-4)}`;
  };

  app.post("/api/bidding/lookup", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (lookupTooMany(req)) {
      res.status(429).json({
        ok: false,
        error: "조회를 너무 여러 번 시도했습니다. 10분 뒤에 다시 시도해 주세요.",
      });
      return;
    }
    await ensureLoaded();
    if (c.enabled && !loaded) {
      res.status(503).json({
        ok: false,
        error: "지금 조회 저장소 연결이 잠시 불안정합니다. 1분 뒤에 다시 시도해 주세요.",
      });
      return;
    }
    const body = req.body || {};
    const bizNo = bizDigits(body.bizNo);
    const company = clean(body.company, 80);
    const last4 = String(body.contactLast4 ?? body.last4 ?? "")
      .replace(/[^0-9]/g, "")
      .slice(0, 4);
    if ((bizNo.length !== 10 && company.length < 2) || last4.length !== 4) {
      res.status(400).json({
        ok: false,
        error:
          "사업자등록번호(숫자 10자리) 또는 업체명과, 신청할 때 적은 연락처 뒷 4자리를 정확히 적어 주세요.",
      });
      return;
    }
    const nameQuery = nameKey(company);
    const matched = items
      .filter((row) => {
        const bizOk = bizNo.length === 10 && row.bizNo === bizNo;
        const nameOk = nameQuery.length >= 2 && nameKey(row.company) === nameQuery;
        if (!bizOk && !nameOk) return false;
        const digits = String(row.contact || "").replace(/[^0-9]/g, "");
        return digits.endsWith(last4);
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, 5);
    if (matched.length === 0) {
      res.status(404).json({
        ok: false,
        error:
          "일치하는 신청 내역이 없습니다. 사업자등록번호(또는 업체명)와 신청할 때 적은 연락처 뒷 4자리를 다시 확인해 주세요.",
      });
      return;
    }
    options.event?.("bidding_lookup");
    res.json({
      ok: true,
      count: matched.length,
      disclaimer: RECOMMEND_DISCLAIMER_LONG,
      items: matched.map((row) => {
        const unlocked = isUnlocked(row);
        const rec = unlocked ? effectiveRecommend(row) : { price: 0, note: "", auto: true };
        return {
        ref: row.id.slice(0, 8),
        company: row.company,
        contactMasked: maskContact(row.contact),
        noticeName: row.noticeName,
        noticeNo: row.noticeNo,
        createdAt: row.createdAt,
        status: row.status,
        settleStatus: row.settleStatus,
        feeTotal: row.feeTotal,
        deposit10: row.contract5,
        contract5: row.contract5,
        balance90: row.balance95,
        balance95: row.balance95,
        depositConfirmedAt: row.depositConfirmedAt,
        depositDeclaredAt: row.depositDeclaredAt,
        autoUnlockedAt: row.autoUnlockedAt,
        unlockRevokedAt: row.unlockRevokedAt,
        unlocked,
        estimatedPrice: row.estimatedPrice,
        refundedAt: row.refundedAt,
        settledAt: row.settledAt,
        contractAgreedAt: row.contractAgreedAt,
        contractVersion: row.contractVersion,
        recommendedPrice: rec.price,
        recommendedNote: rec.note,
        recommendedAuto: rec.auto,
        recommendedUpdatedAt: row.recommendedUpdatedAt,
        };
      }),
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
    // 추천 예상가·분석 메모 저장(사장님이 입력 → 신청자 조회·문자 전달에 쓰인다)
    const wantsPrice = req.body?.recommendedPrice !== undefined && req.body?.recommendedPrice !== null;
    const wantsNote = typeof req.body?.recommendedNote === "string";
    if (wantsPrice) {
      const digits = String(req.body.recommendedPrice).replace(/[^0-9]/g, "");
      const price = digits ? Number(digits) : 0;
      if (!Number.isFinite(price) || price < 0 || price > 1_000_000_000_000) {
        res.status(400).json({ ok: false, error: "추천 예상가는 원 단위 숫자로 적어 주세요. (비우면 삭제)" });
        return;
      }
      row.recommendedPrice = Math.round(price);
    }
    if (wantsNote) row.recommendedNote = clean(req.body.recommendedNote, 600);
    if (wantsPrice || wantsNote) {
      row.recommendedUpdatedAt = new Date().toISOString();
      options.event?.("bidding_recommend_save");
    }
    if (req.body?.revokeUnlock === true) {
      row.unlockRevokedAt = new Date().toISOString();
      row.autoUnlockedAt = "";
    }
    if (req.body?.revokeUnlock === false) row.unlockRevokedAt = "";
    let block: BlockedCompany | undefined;
    if (settleStatus === "95% 미납 · 차단") {
      block = blockCompany(row, clean(req.body?.reason, 200) || "낙찰 후 잔금 95% 미납");
    } else if (settleStatus) {
      const now = new Date().toISOString();
      row.settleStatus = settleStatus as SettleStatus;
      row.updatedAt = now;
      if (settleStatus === "계약금 5% 확인") {
        if (!row.depositConfirmedAt) row.depositConfirmedAt = now;
        row.unlockRevokedAt = "";
      }
      if (settleStatus === "미낙찰 · 계약금 환불 불가 종료" && !row.refundedAt) row.refundedAt = now; // 종료 기록(환불 아님)
      if (settleStatus === "낙찰 · 잔금 95% 완납" && !row.settledAt) row.settledAt = now;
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
    // 차단 해제한 신청은 '계약금 5% 확인' 상태로 되돌려 관리자가 다시 판단하게 한다.
    const linked = items.find(
      (it) =>
        (block.applicationId && it.id === block.applicationId) ||
        (block.bizNo && it.bizNo === block.bizNo) ||
        (nameKey(block.company) && nameKey(it.company) === nameKey(block.company)),
    );
    if (linked && linked.settleStatus === "95% 미납 · 차단") {
      linked.settleStatus = "계약금 5% 확인";
      linked.blockedAt = "";
      linked.updatedAt = new Date().toISOString();
    }
    await persist();
    res.json({ ok: true, blocks, item: linked || null });
  });

  // ── 나라장터 개찰결과(낙찰정보) 조회 ─────────────────────────
  // 입찰공고번호로 나라장터 낙찰정보서비스(ScsbidInfoService)를 조회해
  // 최종낙찰 업체·낙찰금액과 신청 업체를 대조한다.
  //
  // 2026-12-12 실측(handoffs/🔑-공공데이터포털-낙찰정보-활용신청/낙찰정보API-진단메모.md):
  //  - inqryBgnDt·inqryEndDt(최대 7일 창)가 없으면 resultCode 08(필수값 입력 에러)
  //  - 8일 이상 창은 07(입력범위값 초과)
  //  - 성공 응답은 response.body.items 가 배열이다(items.item 아님)
  //  - 오류는 nkoneps.com.response.ResponseError.header 로 온다
  //  - bidNtceNo 필터는 서버가 무시하므로, 창 안을 페이지로 훑어 공고번호를 직접 대조
  //  - numOfRows 상한 100, 개발계정 하루 1,000회
  // 그래서 (1) 공고정보에서 개찰일을 먼저 얻고 (2) 최근 7일 창과 개찰일 기준 창을
  // 공고번호가 나올 때까지 훑되 페이지 수와 하루 호출 수를 제한한다.
  type BizKind = "cnstwk" | "servc" | "thng";
  const RESULT_ENDPOINTS: Array<{ biz: BizKind; op: string }> = [
    { biz: "cnstwk", op: "getScsbidListSttusCnstwk" },
    { biz: "servc", op: "getScsbidListSttusServc" },
    { biz: "thng", op: "getScsbidListSttusThng" },
  ];
  const NOTICE_ENDPOINTS: Array<{ biz: BizKind; op: string }> = [
    { biz: "cnstwk", op: "getBidPblancListInfoCnstwk02" },
    { biz: "servc", op: "getBidPblancListInfoServc02" },
    { biz: "thng", op: "getBidPblancListInfoThng02" },
  ];
  const G2B_RESULT_BASE = "https://apis.data.go.kr/1230000/as/ScsbidInfoService";
  const G2B_NOTICE_BASE = "https://apis.data.go.kr/1230000/ad/BidPublicInfoService02";
  const RESULT_LINKS = [
    { label: "공공데이터포털 · 낙찰정보서비스", url: "https://www.data.go.kr/data/15129397/openapi.do" },
    { label: "나라장터에서 공고번호로 직접 확인", url: "https://www.g2b.go.kr" },
  ];
  const resultCache = new Map<string, { at: number; payload: Record<string, unknown> }>();
  const noticeCache = new Map<
    string,
    { at: number; biz: BizKind | null; opengYmd: string; name: string }
  >();
  /** 활용신청·권한 문제로 안내가 필요한 오류 코드 */
  const APPROVAL_CODES = new Set(["12", "20", "30"]);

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

  /** 하루 호출 한도(개발계정 1,000회)를 넘지 않도록 센다. */
  let callDay = "";
  let callsToday = 0;
  const CALL_BUDGET = 700;
  const spendCall = () => {
    const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
    if (callDay !== today) {
      callDay = today;
      callsToday = 0;
    }
    if (callsToday >= CALL_BUDGET) throw new Error("BUDGET");
    callsToday += 1;
  };

  /** 한국시간 오늘(YYYYMMDD) */
  const kstDay = (offsetDays = 0): string =>
    new Date(Date.now() + 9 * 3600 * 1000 + offsetDays * 86400000).toISOString().slice(0, 10).replace(/-/g, "");

  const ymdShift = (ymd: string, days: number): string => {
    const dt = new Date(`${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + days);
    return dt.toISOString().slice(0, 10).replace(/-/g, "");
  };

  /**
   * 공공데이터포털 응답 본문을 {items, total} 또는 {code, msg}로 정리한다.
   * items 배열/단일 객체, nkoneps.com.response.ResponseError, OpenAPI_ServiceResponse를 모두 처리한다.
   */
  const serviceBody = (body: any): { items: any[]; total: number } | { code: string; msg: string } => {
    const errHeader = body?.["nkoneps.com.response.ResponseError"]?.header;
    if (errHeader) {
      return { code: String(errHeader.resultCode ?? ""), msg: String(errHeader.resultMsg ?? "오류") };
    }
    const legacy = body?.OpenAPI_ServiceResponse?.cmmMsgHeader;
    if (legacy) {
      return {
        code: String(legacy.returnReasonCode ?? legacy.resultCode ?? ""),
        msg: String(legacy.errMsg ?? legacy.returnAuthMsg ?? "오류"),
      };
    }
    const header = body?.response?.header;
    const code = String(header?.resultCode ?? "");
    if (code && code !== "00" && code !== "0") {
      return { code, msg: String(header?.resultMsg ?? "오류") };
    }
    const raw = body?.response?.body?.items;
    let items: any[] = [];
    if (Array.isArray(raw)) items = raw;
    else if (raw && typeof raw === "object") {
      const inner = raw.item;
      if (Array.isArray(inner)) items = inner;
      else if (inner && typeof inner === "object") items = [inner];
      else if (!("item" in raw)) items = [raw];
    }
    const total = Number(body?.response?.body?.totalCount);
    return { items, total: Number.isFinite(total) && total > 0 ? total : items.length };
  };

  const fetchJson = async (url: string): Promise<any> => {
    spendCall();
    const upstream = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    const text = await upstream.text();
    try {
      return JSON.parse(text);
    } catch {
      if (/SERVICE_KEY_IS_NOT_REGISTERED|SERVICE_ACCESS_DENIED|PERMISSION_DENIED|LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS/i.test(text)) {
        return {
          "nkoneps.com.response.ResponseError": {
            header: { resultCode: "12", resultMsg: "인증키 권한(활용신청) 오류" },
          },
        };
      }
      return {
        "nkoneps.com.response.ResponseError": {
          header: { resultCode: "PARSE", resultMsg: "응답을 해석하지 못했습니다." },
        },
      };
    }
  };

  /** 공고정보에서 개찰일시(YYYYMMDD)와 업무구분을 찾는다. 6시간 기억한다. */
  const findNotice = async (
    bidNtceNo: string,
  ): Promise<{ biz: BizKind | null; opengYmd: string; name: string }> => {
    const cached = noticeCache.get(bidNtceNo);
    if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) {
      return { biz: cached.biz, opengYmd: cached.opengYmd, name: cached.name };
    }
    let found: { biz: BizKind | null; opengYmd: string; name: string } = {
      biz: null,
      opengYmd: "",
      name: "",
    };
    for (const target of NOTICE_ENDPOINTS) {
      const params = new URLSearchParams({
        pageNo: "1",
        numOfRows: "10",
        type: "json",
        inqryDiv: "2",
        bidNtceNo,
      });
      try {
        const body = await fetchJson(
          `${G2B_NOTICE_BASE}/${target.op}?${params.toString()}&serviceKey=${keyParamOf(g2bKey())}`,
        );
        const parsed = serviceBody(body);
        if ("code" in parsed) continue;
        const row = parsed.items.find((it) => String(it?.bidNtceNo ?? "") === bidNtceNo);
        if (row) {
          const raw = pick(row, ["opengDt", "bidClseDt", "bidNtceDt"]);
          const match = raw.match(/(\d{4})-(\d{2})-(\d{2})/);
          found = {
            biz: target.biz,
            opengYmd: match ? `${match[1]}${match[2]}${match[3]}` : "",
            name: pick(row, ["bidNtceNm"]),
          };
          break;
        }
      } catch (err) {
        if ((err as Error)?.message === "BUDGET") break;
      }
    }
    noticeCache.set(bidNtceNo, { at: Date.now(), ...found });
    if (noticeCache.size > 500) noticeCache.delete(noticeCache.keys().next().value as string);
    return found;
  };

  type ResultEntry = {
    company: string;
    bizNo: string;
    amount: number;
    rate: string;
    rank: string;
    openedAt: string;
    name: string;
    instt: string;
    rgstDt: string;
    finalDate: string;
  };

  const mapAwardRow = (row: any): ResultEntry => ({
    company: pick(row, ["bidwinnrNm", "bidwinnrCorpNm", "winnrNm", "corpNm"]),
    bizNo: bizDigits(pick(row, ["bidwinnrBizno", "bidwinnrBizNo", "winnrBizno", "bizno"])),
    amount:
      Number(
        pick(row, ["sucsfbidAmt", "sucsfBidAmt", "sbidAmt", "bidAmt"]).replace(/[^0-9]/g, ""),
      ) || 0,
    rate: pick(row, ["sucsfbidRate", "sucsfBidRate", "bidRate"]),
    rank: pick(row, ["rnk", "bidRnk", "opengRnk"]),
    openedAt: pick(row, ["rlOpengDt", "opengDt", "bidOpengDt"]),
    name: pick(row, ["bidNtceNm"]),
    instt: pick(row, ["dminsttNm", "ntceInsttNm"]),
    rgstDt: pick(row, ["rgstDt"]),
    finalDate: pick(row, ["fnlSucsfDate"]),
  });

  /** 7일 창 하나를 페이지로 훑어 공고번호가 정확히 일치하는 행만 고른다. */
  const CONCURRENCY = 8;
  const PAGE_BUDGET = 120;
  let pagesUsed = 0;

  const scanWindow = async (
    op: string,
    from: string,
    to: string,
    bidNtceNo: string,
    bidNtceOrd: string,
    maxPages: number,
  ): Promise<{
    hits: ResultEntry[];
    total: number;
    scanned: number;
    pages: number;
    error?: { code: string; msg: string };
  }> => {
    const urlOf = (page: number) => {
      const params = new URLSearchParams({
        pageNo: String(page),
        numOfRows: "100",
        inqryDiv: "1",
        inqryBgnDt: from,
        inqryEndDt: to,
        type: "json",
      });
      return `${G2B_RESULT_BASE}/${op}?${params.toString()}&serviceKey=${keyParamOf(g2bKey())}`;
    };
    const chase = (rows: any[]): ResultEntry[] =>
      rows
        .filter((row) => {
          if (String(row?.bidNtceNo ?? "") !== bidNtceNo) return false;
          if (!bidNtceOrd) return true;
          const rowOrd = String(row?.bidNtceOrd ?? "").trim();
          return !rowOrd || rowOrd === bidNtceOrd || Number(rowOrd) === Number(bidNtceOrd);
        })
        .map(mapAwardRow);

    const firstBody = await fetchJson(urlOf(1));
    pagesUsed += 1;
    const first = serviceBody(firstBody);
    if ("code" in first) {
      return { hits: [], total: 0, scanned: 1, pages: 0, error: first };
    }
    const hits = chase(first.items);
    const total = first.total;
    const pageCount = Math.min(maxPages, Math.max(1, Math.ceil(total / 100)));
    let scanned = 1;
    if (hits.length > 0) return { hits, total, scanned, pages: pageCount };

    for (let start = 2; start <= pageCount; start += CONCURRENCY) {
      if (pagesUsed >= PAGE_BUDGET) {
        throw new Error("SCAN_LIMIT");
      }
      const batch: number[] = [];
      for (let page = start; page < start + CONCURRENCY && page <= pageCount; page += 1) {
        if (pagesUsed + batch.length >= PAGE_BUDGET) break;
        batch.push(page);
      }
      if (batch.length === 0) throw new Error("SCAN_LIMIT");
      const results = await Promise.all(
        batch.map((page) =>
          fetchJson(urlOf(page))
            .then(serviceBody)
            .catch((err) => {
              if ((err as Error)?.message === "BUDGET") {
                return { code: "BUDGET", msg: "일일 호출 한도" };
              }
              return { code: "NET", msg: String((err as Error)?.message || err) };
            }),
        ),
      );
      pagesUsed += batch.length;
      scanned += batch.length;
      let error: { code: string; msg: string } | null = null;
      for (const result of results) {
        if ("code" in result) {
          error = error || result;
          continue;
        }
        hits.push(...chase(result.items));
      }
      if (hits.length > 0) return { hits, total, scanned, pages: pageCount };
      if (error?.code === "BUDGET") throw new Error("BUDGET");
    }
    return { hits, total, scanned, pages: pageCount };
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

    // 대조 결과는 신청 업체에 따라 달라지므로 업체·사업자번호까지 키에 넣는다.
    const cacheKey = `${bidNtceNo}|${bidNtceOrd}|${normCompany(company)}|${bizNo}`;
    const cached = resultCache.get(cacheKey);
    if (cached && Date.now() - cached.at < 3 * 60 * 1000) {
      res.json(cached.payload);
      return;
    }

    const notice = await findNotice(bidNtceNo);
    const todayYmd = kstDay(0);
    const windows: Array<{ from: string; to: string; label: string }> = [];
    const pushWindow = (startYmd: string, endYmd: string, label: string) => {
      const from = startYmd > todayYmd ? todayYmd : startYmd;
      const to = endYmd > todayYmd ? todayYmd : endYmd;
      if (!from || !to || from > to) return;
      // 이미 넣은 창이 이 범위를 통째로 덮으면 같은 페이지를 두 번 훑지 않는다.
      if (windows.some((w) => w.from <= from && to <= w.to)) return;
      for (let i = windows.length - 1; i >= 0; i -= 1) {
        if (from <= windows[i].from && windows[i].to <= to) windows.splice(i, 1);
      }
      windows.push({ from, to, label });
    };
    // 개찰일이 최근 7일 안이면 최근 창을 먼저, 오래됐으면 개찰일 기준 창을 먼저 본다.
    // (낙찰정보는 개찰 뒤 며칠 지나 등록되는 경우가 많아 호출을 아낄 수 있다)
    const daysSinceOpen = notice.opengYmd
      ? Math.round(
          (new Date(`${todayYmd.slice(0, 4)}-${todayYmd.slice(4, 6)}-${todayYmd.slice(6, 8)}T00:00:00Z`).getTime() -
            new Date(
              `${notice.opengYmd.slice(0, 4)}-${notice.opengYmd.slice(4, 6)}-${notice.opengYmd.slice(6, 8)}T00:00:00Z`,
            ).getTime()) /
            86400000,
        )
      : null;
    if (notice.opengYmd && daysSinceOpen !== null && daysSinceOpen >= 7) {
      pushWindow(notice.opengYmd, ymdShift(notice.opengYmd, 6), `개찰일(${notice.opengYmd})~+6일`);
      pushWindow(ymdShift(notice.opengYmd, 7), ymdShift(notice.opengYmd, 13), `개찰일+7~+13일`);
      pushWindow(ymdShift(todayYmd, -6), todayYmd, "최근 7일");
    } else {
      // 개찰일이 최근 7일 안이면 그 안에서 결과가 등록되므로 최근 창 하나로 충분하다.
      pushWindow(ymdShift(todayYmd, -6), todayYmd, "최근 7일");
      if (notice.opengYmd && (daysSinceOpen === null || daysSinceOpen >= 7)) {
        pushWindow(notice.opengYmd, ymdShift(notice.opengYmd, 6), `개찰일(${notice.opengYmd})~+6일`);
        pushWindow(ymdShift(notice.opengYmd, 7), ymdShift(notice.opengYmd, 13), `개찰일+7~+13일`);
      }
    }

    const ops = notice.biz
      ? RESULT_ENDPOINTS.filter((target) => target.biz === notice.biz)
      : RESULT_ENDPOINTS;

    let entries: ResultEntry[] = [];
    let apiError = "";
    let needApproval = false;
    let scannedPages = 0;
    let totalSeen = 0;
    let stopped = "";

    outer: for (const win of windows) {
      for (const target of ops) {
        try {
          const out = await scanWindow(
            target.op,
            `${win.from}0000`,
            `${win.to}2359`,
            bidNtceNo,
            bidNtceOrd,
            notice.biz ? 34 : 12,
          );
          scannedPages += out.scanned;
          if (out.error) {
            apiError = `${out.error.code} ${out.error.msg}`.trim();
            if (APPROVAL_CODES.has(out.error.code)) {
              needApproval = true;
              break outer;
            }
            if (out.error.code === "22" || out.error.code === "23") {
              apiError = "일일 호출 한도를 초과했습니다. 내일 다시 시도해 주세요.";
              break outer;
            }
            continue;
          }
          totalSeen = Math.max(totalSeen, out.total);
          if (out.hits.length > 0) {
            entries = out.hits;
            break outer;
          }
        } catch (err) {
          const msg = String((err as Error)?.message || err);
          if (msg === "BUDGET") {
            stopped = "오늘 낙찰정보 조회 호출 한도에 가까워 일부 기간만 확인했습니다.";
            apiError = apiError || stopped;
            break outer;
          }
          if (msg === "SCAN_LIMIT") {
            stopped = "조회 범위가 넓어 일부 기간만 확인했습니다.";
            break outer;
          }
          apiError = apiError || msg;
        }
      }
    }

    const links = RESULT_LINKS;
    const noticeInfo = { no: bidNtceNo, ord: bidNtceOrd, name: notice.name, opengYmd: notice.opengYmd };
    const searched = { windows: windows.length, pages: scannedPages };
    let payload: Record<string, unknown>;
    if (needApproval) {
      payload = {
        ok: true,
        status: "need-approval",
        message:
          "낙찰정보 API(조달청_나라장터 낙찰정보서비스) 활용신청·권한을 확인해 주세요. 공공데이터포털에서 승인되면 이 버튼으로 바로 개찰결과가 조회됩니다.",
        detail: apiError,
        notice: noticeInfo,
        searched,
        links,
      };
    } else if (entries.length === 0) {
      payload = {
        ok: true,
        status: apiError && !stopped ? "error" : "no-result",
        message:
          apiError && !stopped
            ? `낙찰정보를 불러오지 못했습니다. (${apiError})`
            : `개찰 결과가 아직 등록되지 않았거나 조회 기간에서 공고번호를 찾지 못했습니다.${
                stopped ? ` ${stopped}` : ""
              } 개찰 직후에는 나라장터 등록까지 며칠 걸릴 수 있으니, 조금 뒤 다시 눌러 확인해 주세요.`,
        notice: noticeInfo,
        searched,
        links,
      };
    } else {
      // 낙찰정보 행은 낙찰 건마다 한 줄이다. 순위가 있으면 1순위를 최종낙찰로 본다.
      const sorted = [...entries].sort((a, b) => (Number(a.rank) || 99) - (Number(b.rank) || 99));
      const winner = sorted.find((row) => row.company) || sorted[0];
      const winnerName = normCompany(winner.company);
      const applicantName = normCompany(company);
      const sameBizNo = Boolean(bizNo) && Boolean(winner.bizNo) && winner.bizNo === bizNo;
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
        notice: noticeInfo,
        applicant: { company, bizNo },
        winner,
        entries: sorted.slice(0, 5),
        searched,
        links,
      };
    }
    // 정상 결과는 3분간 기억해 호출 한도를 아낀다. 오류는 캐시하지 않는다.
    const payloadStatus = String(payload.status ?? "");
    if (payloadStatus !== "error") {
      resultCache.set(cacheKey, { at: Date.now(), payload });
      if (resultCache.size > 300) resultCache.delete(resultCache.keys().next().value as string);
    }
    res.json(payload);
  });

  return { ready };
}
