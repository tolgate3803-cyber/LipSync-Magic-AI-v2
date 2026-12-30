/**
 * 제휴 할인 — 편한24(?ref=pyeonhan24 · PYEONHAN24) · 핀다구독(?ref=pinda · PINDA24)
 * 첫 결제 통틀어 1회 20% 할인. 전용 링크로 들어오면 제휴처를 기억해 자동 적용한다.
 * 실제 금액·기간·사용 여부는 서버가 확인한다. 여기서는 화면 표시용 값만 계산한다.
 */
export type DiscountPartner = { key: string; name: string; code: string; ref: string; banner: string; expiredMessage: string };
export const DISCOUNT_PARTNERS: DiscountPartner[] = [
  { key: "pyeonhan24", name: "편한24", code: "PYEONHAN24", ref: "pyeonhan24",
    banner: "편한24 전용 20% 할인 자동 적용 (첫 결제 통틀어 1회 · ~2027.03.31)",
    expiredMessage: "편한24 할인코드(PYEONHAN24)는 2027년 3월 31일 23:59에 종료되었습니다." },
  { key: "pinda", name: "핀다구독", code: "PINDA24", ref: "pinda",
    banner: "핀다구독 전용 20% 할인 자동 적용 (첫 결제 통틀어 1회 · ~2027.03.31)",
    expiredMessage: "핀다구독 할인코드(PINDA24)는 2027년 3월 31일 23:59에 종료되었습니다." },
];
export const partnerByCode = (code: string) => DISCOUNT_PARTNERS.find((x) => x.code === code) || null;
export const partnerByRef = (ref: string) => DISCOUNT_PARTNERS.find((x) => x.ref === ref) || null;

export const PYEONHAN24_CODE = "PYEONHAN24";
export const PYEONHAN24_REF = "pyeonhan24";
export const PINDA24_CODE = "PINDA24";
export const PINDA_REF = "pinda";
export const PYEONHAN24_RATE = 0.2;
export const PYEONHAN24_EXPIRES_AT = "2027-03-31T23:59:59+09:00";
export const PYEONHAN24_EXPIRES_AT_MS = Date.parse(PYEONHAN24_EXPIRES_AT);
export const PYEONHAN24_EXPIRES_LABEL = "2027.03.31 23:59";
export const PYEONHAN24_BANNER = DISCOUNT_PARTNERS[0].banner;
export const PINDA_BANNER = DISCOUNT_PARTNERS[1].banner;
export const PYEONHAN24_ALREADY_USED_MESSAGE = "이미 첫 결제 할인(통틀어 1회)을 사용하셨습니다.";
export const PYEONHAN24_EXPIRED_MESSAGE = DISCOUNT_PARTNERS[0].expiredMessage;
export const PYEONHAN24_INVALID_MESSAGE = "할인코드가 올바르지 않습니다.";

const PARTNER_STORAGE_KEY = "jip1_partner_ref_v1";
const LEGACY_REF_KEY = "jip1_pyeonhan24_ref_v1";
const USED_STORAGE_KEY = "jip1_pyeonhan24_used_v1";

const safeGet = (storage: "local" | "session", key: string): string => {
  try {
    const store = storage === "local" ? window.localStorage : window.sessionStorage;
    return String(store.getItem(key) || "").trim();
  } catch { return ""; }
};
const safeSet = (storage: "local" | "session", key: string, value: string): void => {
  try {
    const store = storage === "local" ? window.localStorage : window.sessionStorage;
    store.setItem(key, value);
  } catch { /* ignore */ }
};

export function normalizeDiscountInput(value: string): string {
  return String(value || "").trim().replace(/\s+/g, "").toUpperCase();
}
export function isPyeonhan24Active(nowMs: number = Date.now()): boolean {
  return nowMs <= PYEONHAN24_EXPIRES_AT_MS;
}

/** 주소의 ?ref= / ?code= 가 제휴처와 맞으면 그 제휴처를 기억해 둔다. */
export function capturePartnerReferral(): DiscountPartner | null {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const ref = String(params.get("ref") || params.get("referral") || "").trim().toLowerCase();
    const code = normalizeDiscountInput(params.get("code") || params.get("discount") || "");
    const partner = partnerByRef(ref) || partnerByCode(code);
    if (partner) {
      safeSet("local", PARTNER_STORAGE_KEY, partner.ref);
      safeSet("session", PARTNER_STORAGE_KEY, partner.ref);
      if (partner.ref === PYEONHAN24_REF) safeSet("local", LEGACY_REF_KEY, PYEONHAN24_REF);
      return partner;
    }
  } catch { /* ignore */ }
  return storedPartner();
}
export function storedPartner(): DiscountPartner | null {
  if (typeof window === "undefined") return null;
  const ref = safeGet("local", PARTNER_STORAGE_KEY) || safeGet("session", PARTNER_STORAGE_KEY);
  if (ref) return partnerByRef(ref);
  if (safeGet("local", LEGACY_REF_KEY) === PYEONHAN24_REF || safeGet("session", LEGACY_REF_KEY) === PYEONHAN24_REF)
    return DISCOUNT_PARTNERS[0];
  return null;
}
/** 전용 링크로 들어왔고 유효기간 안인 제휴처 (없으면 null) */
export function activePartner(): DiscountPartner | null {
  const partner = storedPartner();
  return partner && isPyeonhan24Active() ? partner : null;
}
export function capturePyeonhan24Referral(): boolean {
  return capturePartnerReferral()?.ref === PYEONHAN24_REF;
}
export function hasStoredPyeonhan24Referral(): boolean {
  return storedPartner()?.ref === PYEONHAN24_REF;
}
export function isPyeonhan24ReferralActive(): boolean {
  return activePartner()?.ref === PYEONHAN24_REF;
}
export function isPyeonhan24UsedLocally(): boolean {
  return safeGet("local", USED_STORAGE_KEY) === "1";
}
export function markPyeonhan24UsedLocally(): void {
  safeSet("local", USED_STORAGE_KEY, "1");
}
export type LocalDiscountPricing = { originalAmount: number; discountAmount: number; finalAmount: number };
export function previewPyeonhan24Pricing(originalAmount: number): LocalDiscountPricing {
  const base = Math.max(0, Math.round(Number(originalAmount) || 0));
  const discountAmount = Math.round(base * PYEONHAN24_RATE);
  return { originalAmount: base, discountAmount, finalAmount: base - discountAmount };
}
