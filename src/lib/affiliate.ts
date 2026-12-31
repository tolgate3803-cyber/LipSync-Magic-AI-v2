/**
 * 제휴 할인 공통 — 편한24(PYEONHAN24 / ?ref=pyeonhan24) · 핀다구독(PINDA24 / ?ref=pinda24) · AIPida(AIPIDA24 / ?ref=aipida · ?ref=aipida24)
 *
 * - 전용 링크로 들어오면 그 제휴 코드를 localStorage 와 sessionStorage 에 기억해 두어
 *   새로고침 · 페이지 이동 뒤에도 자동으로 할인코드가 적용된다. 마지막에 들어온 제휴 링크가 남는다.
 * - 실제 금액·유효기간·사용 여부는 서버(/api/discount-code/validate · /api/excel-orders)가 확인한다.
 *   여기서는 화면 표시용 값만 계산한다.
 */
export type AffiliateKey = "pyeonhan24" | "pinda24" | "aipida";

export type AffiliateInfo = {
  key: AffiliateKey;
  /** 화면에 보여 주는 이름 */
  label: string;
  /** 결제창 할인코드 */
  code: string;
  /** 전용 링크의 ref 값 */
  ref: string;
  /** 같은 파트너로 인정하는 다른 링크 코드 (예: pinda24 의 예전 링크 pinda, AIPida 의 ?ref=aipida24) */
  refAliases?: string[];
  /** 상단 배너·적용 안내 문구 */
  banner: string;
  refStorageKey: string;
  usedStorageKey: string;
  bannerId: string;
};

export const AFFILIATE_DISCOUNT_RATE = 0.2;
export const AFFILIATE_EXPIRES_AT = "2027-03-31T23:59:59+09:00";
export const AFFILIATE_EXPIRES_AT_MS = Date.parse(AFFILIATE_EXPIRES_AT);
export const AFFILIATE_EXPIRES_LABEL = "2027.03.31 23:59";
export const AFFILIATE_INVALID_MESSAGE =
  "할인코드가 올바르지 않습니다. 사용 가능한 할인코드는 PYEONHAN24(편한24) · PINDA24(핀다구독) · AIPIDA24(AIPida) 입니다.";
export const AFFILIATE_EMPTY_MESSAGE = "할인코드를 입력해 주세요.";

export const AFFILIATE_PARTNERS: Record<AffiliateKey, AffiliateInfo> = {
  pyeonhan24: {
    key: "pyeonhan24",
    label: "편한24",
    code: "PYEONHAN24",
    ref: "pyeonhan24",
    banner: "편한24 전용 20% 할인 자동 적용 (첫 결제 통틀어 1회 · ~2027.03.31)",
    refStorageKey: "jip1_pyeonhan24_ref_v1",
    usedStorageKey: "jip1_pyeonhan24_used_v1",
    bannerId: "pyeonhan24-banner",
  },
  pinda24: {
    key: "pinda24",
    label: "핀다구독",
    code: "PINDA24",
    ref: "pinda24",
    refAliases: ["pinda"],
    banner: "핀다구독 전용 20% 할인 자동 적용 (첫 결제 통틀어 1회 · ~2027.03.31)",
    refStorageKey: "jip1_pinda24_ref_v1",
    usedStorageKey: "jip1_pinda24_used_v1",
    bannerId: "pinda24-banner",
  },
  aipida: {
    key: "aipida",
    label: "AIPida",
    code: "AIPIDA24",
    ref: "aipida",
    refAliases: ["aipida24"],
    banner: "AIPida 전용 20% 할인 자동 적용 (첫 결제 통틀어 1회 · ~2027.03.31)",
    refStorageKey: "jip1_aipida_ref_v1",
    usedStorageKey: "jip1_aipida_used_v1",
    bannerId: "aipida-banner",
  },
};

export const AFFILIATE_LIST: AffiliateInfo[] = [AFFILIATE_PARTNERS.pyeonhan24, AFFILIATE_PARTNERS.pinda24, AFFILIATE_PARTNERS.aipida];

/** 마지막으로 들어온 제휴 링크 (한 곳에만 기억한다) */
const ACTIVE_STORAGE_KEY = "jip1_affiliate_ref_v1";
const ACTIVE_SESSION_KEY = "jip1_affiliate_ref_v1";

const safeGet = (storage: "local" | "session", key: string): string => {
  try {
    const store = storage === "local" ? window.localStorage : window.sessionStorage;
    return String(store.getItem(key) || "").trim();
  } catch {
    return "";
  }
};

const safeSet = (storage: "local" | "session", key: string, value: string): void => {
  try {
    const store = storage === "local" ? window.localStorage : window.sessionStorage;
    store.setItem(key, value);
  } catch {
    /* 저장 실패해도 이번 화면에서는 URL 로 판단할 수 있다 */
  }
};

const safeRemove = (storage: "local" | "session", key: string): void => {
  try {
    const store = storage === "local" ? window.localStorage : window.sessionStorage;
    store.removeItem(key);
  } catch {
    /* ignore */
  }
};

export function normalizeDiscountInput(value: string): string {
  return String(value || "")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();
}

/** 할인코드로 제휴 정보 찾기 */
export function affiliateByCode(code: string | undefined | null): AffiliateInfo | null {
  const norm = normalizeDiscountInput(String(code || ""));
  if (!norm) return null;
  return AFFILIATE_LIST.find((p) => p.code === norm) || null;
}

/** ref 값으로 제휴 정보 찾기 — 예전 링크 별칭(refAliases)도 같은 파트너로 본다. */
export function affiliateByRef(ref: string | undefined | null): AffiliateInfo | null {
  const norm = String(ref || "").trim().toLowerCase();
  if (!norm) return null;
  return AFFILIATE_LIST.find((p) => p.ref === norm || (p.refAliases || []).includes(norm)) || null;
}

export function isAffiliateActive(nowMs: number = Date.now()): boolean {
  return nowMs <= AFFILIATE_EXPIRES_AT_MS;
}

/** 주소에 ?ref=pinda24(또는 ?ref=PYEONHAN24 · ?code=PINDA24)가 있으면 기억해 둔다. */
export function captureAffiliateReferral(): AffiliateKey | null {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const ref = String(params.get("ref") || params.get("referral") || "").trim().toLowerCase();
    const code = normalizeDiscountInput(params.get("code") || params.get("discount") || "");
    const byRef = affiliateByRef(ref);
    const byCode = affiliateByCode(code);
    const partner = byRef || byCode;
    if (partner) {
      // 마지막에 들어온 제휴 링크 하나만 남긴다.
      for (const p of AFFILIATE_LIST) {
        if (p.key !== partner.key) {
          safeRemove("local", p.refStorageKey);
          safeRemove("session", p.refStorageKey);
        }
      }
      safeSet("local", ACTIVE_STORAGE_KEY, partner.key);
      safeSet("session", ACTIVE_SESSION_KEY, partner.key);
      safeSet("local", partner.refStorageKey, partner.ref);
      safeSet("session", partner.refStorageKey, partner.ref);
      return partner.key;
    }
  } catch {
    /* ignore */
  }
  return getStoredAffiliatePartner()?.key ?? null;
}

/** 기억해 둔 제휴 링크의 제휴 정보 (없으면 null) */
export function getStoredAffiliatePartner(): AffiliateInfo | null {
  if (typeof window === "undefined") return null;
  const active = (safeGet("local", ACTIVE_STORAGE_KEY) || safeGet("session", ACTIVE_SESSION_KEY)).toLowerCase();
  const activePartner = AFFILIATE_LIST.find((p) => p.key === active);
  if (activePartner) return activePartner;
  // 이전 버전이 파트너별 키에만 저장해 둔 경우를 읽어 온다.
  for (const p of AFFILIATE_LIST) {
    if (safeGet("local", p.refStorageKey) === p.ref || safeGet("session", p.refStorageKey) === p.ref) return p;
  }
  return null;
}

export function hasStoredAffiliateReferral(): boolean {
  return Boolean(getStoredAffiliatePartner());
}

/** 전용 링크로 들어왔고 아직 유효기간(2027-03-31 23:59:59 KST) 안인지 */
export function getActiveAffiliatePartner(nowMs: number = Date.now()): AffiliateInfo | null {
  if (!isAffiliateActive(nowMs)) return null;
  return getStoredAffiliatePartner();
}

/** 이 브라우저에서 이미 그 제휴 할인 주문을 만들었는지(화면 표시용 — 최종 판단은 서버) */
export function isAffiliateUsedLocally(key: AffiliateKey): boolean {
  return safeGet("local", AFFILIATE_PARTNERS[key].usedStorageKey) === "1";
}

export function markAffiliateUsedLocally(key: AffiliateKey): void {
  safeSet("local", AFFILIATE_PARTNERS[key].usedStorageKey, "1");
}

export type LocalDiscountPricing = {
  originalAmount: number;
  discountAmount: number;
  finalAmount: number;
};

/** 화면 미리보기용 20% 할인 계산 (최종 금액은 서버 검증 결과를 사용) */
export function previewAffiliatePricing(originalAmount: number): LocalDiscountPricing {
  const base = Math.max(0, Math.round(Number(originalAmount) || 0));
  const discountAmount = Math.round(base * AFFILIATE_DISCOUNT_RATE);
  return { originalAmount: base, discountAmount, finalAmount: base - discountAmount };
}
