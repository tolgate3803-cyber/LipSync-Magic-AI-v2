/**
 * 편한24 제휴 — 전용 링크(?ref=pyeonhan24) · 할인코드 PYEONHAN24 (첫 결제 통틀어 1회 20% 할인)
 *
 * - 전용 링크로 들어오면 ref=pyeonhan24 를 localStorage 와 sessionStorage 에 기억해 두어
 *   새로고침 · 페이지 이동 뒤에도 자동으로 할인코드 PYEONHAN24 가 적용된다.
 * - 실제 금액·유효기간·사용 여부는 서버(/api/discount-code/validate · /api/excel-orders)가 확인한다.
 *   여기서는 화면 표시용 값만 계산한다.
 */
export const PYEONHAN24_CODE = "PYEONHAN24";
export const PYEONHAN24_REF = "pyeonhan24";
export const PYEONHAN24_RATE = 0.2;
export const PYEONHAN24_EXPIRES_AT = "2027-03-31T23:59:59+09:00";
export const PYEONHAN24_EXPIRES_AT_MS = Date.parse(PYEONHAN24_EXPIRES_AT);
export const PYEONHAN24_EXPIRES_LABEL = "2027.03.31 23:59";
export const PYEONHAN24_BANNER = "편한24 전용 20% 할인 자동 적용 (첫 결제 통틀어 1회 · ~2027.03.31)";
export const PYEONHAN24_ALREADY_USED_MESSAGE = "이미 편한24 첫 결제 할인(통틀어 1회)을 사용하셨습니다.";
export const PYEONHAN24_EXPIRED_MESSAGE = "편한24 할인코드(PYEONHAN24)는 2027년 3월 31일 23:59에 종료되었습니다.";
export const PYEONHAN24_INVALID_MESSAGE = "할인코드가 올바르지 않습니다. 편한24 전용 할인코드는 PYEONHAN24 입니다.";

const REF_STORAGE_KEY = "jip1_pyeonhan24_ref_v1";
const REF_SESSION_KEY = "jip1_pyeonhan24_ref_v1";
const USED_STORAGE_KEY = "jip1_pyeonhan24_used_v1";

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

export function normalizeDiscountInput(value: string): string {
  return String(value || "")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();
}

export function isPyeonhan24Active(nowMs: number = Date.now()): boolean {
  return nowMs <= PYEONHAN24_EXPIRES_AT_MS;
}

/** 주소에 ?ref=pyeonhan24(또는 ?ref=PYEONHAN24 · ?code=PYEONHAN24)가 있으면 기억해 둔다. */
export function capturePyeonhan24Referral(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const params = new URLSearchParams(window.location.search);
    const ref = String(params.get("ref") || params.get("referral") || "").trim().toLowerCase();
    const code = normalizeDiscountInput(params.get("code") || params.get("discount") || "");
    const isReferral = ref === PYEONHAN24_REF || code === PYEONHAN24_CODE;
    if (isReferral) {
      safeSet("local", REF_STORAGE_KEY, PYEONHAN24_REF);
      safeSet("session", REF_SESSION_KEY, PYEONHAN24_REF);
      return true;
    }
  } catch {
    /* ignore */
  }
  return hasStoredPyeonhan24Referral();
}

export function hasStoredPyeonhan24Referral(): boolean {
  if (typeof window === "undefined") return false;
  return safeGet("local", REF_STORAGE_KEY) === PYEONHAN24_REF || safeGet("session", REF_SESSION_KEY) === PYEONHAN24_REF;
}

/** 전용 링크로 들어왔고 아직 유효기간(2027-03-31 23:59:59 KST) 안인지 */
export function isPyeonhan24ReferralActive(): boolean {
  return hasStoredPyeonhan24Referral() && isPyeonhan24Active();
}

/** 이 브라우저에서 이미 편한24 할인 주문을 만들었는지(화면 표시용 — 최종 판단은 서버) */
export function isPyeonhan24UsedLocally(): boolean {
  return safeGet("local", USED_STORAGE_KEY) === "1";
}

export function markPyeonhan24UsedLocally(): void {
  safeSet("local", USED_STORAGE_KEY, "1");
}

export type LocalDiscountPricing = {
  originalAmount: number;
  discountAmount: number;
  finalAmount: number;
};

/** 화면 미리보기용 20% 할인 계산 (최종 금액은 서버 검증 결과를 사용) */
export function previewPyeonhan24Pricing(originalAmount: number): LocalDiscountPricing {
  const base = Math.max(0, Math.round(Number(originalAmount) || 0));
  const discountAmount = Math.round(base * PYEONHAN24_RATE);
  return { originalAmount: base, discountAmount, finalAmount: base - discountAmount };
}
