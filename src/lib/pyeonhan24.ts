/**
 * 편한24 제휴 — 전용 링크(?ref=pyeonhan24) · 할인코드 PYEONHAN24 (첫 결제 통틀어 1회 20% 할인)
 *
 * 실제 구현은 제휴 공통 모듈(affiliate.ts)에 있고, 이 파일은 편한24 이름의 기존 함수들을 그대로 제공한다.
 */
import {
  AFFILIATE_EMPTY_MESSAGE,
  AFFILIATE_INVALID_MESSAGE,
  AFFILIATE_PARTNERS,
  type LocalDiscountPricing,
  captureAffiliateReferral,
  getActiveAffiliatePartner,
  getStoredAffiliatePartner,
  isAffiliateActive,
  isAffiliateUsedLocally,
  markAffiliateUsedLocally,
  normalizeDiscountInput,
  previewAffiliatePricing,
} from "./affiliate";

const PYEONHAN24 = AFFILIATE_PARTNERS.pyeonhan24;

export const PYEONHAN24_CODE = PYEONHAN24.code;
export const PYEONHAN24_REF = PYEONHAN24.ref;
export const PYEONHAN24_RATE = 0.2;
export const PYEONHAN24_EXPIRES_AT = "2027-03-31T23:59:59+09:00";
export const PYEONHAN24_EXPIRES_AT_MS = Date.parse(PYEONHAN24_EXPIRES_AT);
export const PYEONHAN24_EXPIRES_LABEL = "2027.03.31 23:59";
export const PYEONHAN24_BANNER = PYEONHAN24.banner;
export const PYEONHAN24_ALREADY_USED_MESSAGE = "이미 편한24 첫 결제 할인(통틀어 1회)을 사용하셨습니다.";
export const PYEONHAN24_EXPIRED_MESSAGE = "편한24 할인코드(PYEONHAN24)는 2027년 3월 31일 23:59에 종료되었습니다.";
export const PYEONHAN24_INVALID_MESSAGE = AFFILIATE_INVALID_MESSAGE;
export const PYEONHAN24_EMPTY_MESSAGE = AFFILIATE_EMPTY_MESSAGE;

export { normalizeDiscountInput };
export type { LocalDiscountPricing };

export function isPyeonhan24Active(nowMs: number = Date.now()): boolean {
  return isAffiliateActive(nowMs);
}

/** 주소에 ?ref=pyeonhan24 가 있으면 기억해 둔다. */
export function capturePyeonhan24Referral(): boolean {
  captureAffiliateReferral();
  return hasStoredPyeonhan24Referral();
}

export function hasStoredPyeonhan24Referral(): boolean {
  return getStoredAffiliatePartner()?.key === "pyeonhan24";
}

export function isPyeonhan24ReferralActive(): boolean {
  return getActiveAffiliatePartner()?.key === "pyeonhan24";
}

export function isPyeonhan24UsedLocally(): boolean {
  return isAffiliateUsedLocally("pyeonhan24");
}

export function markPyeonhan24UsedLocally(): void {
  markAffiliateUsedLocally("pyeonhan24");
}

export function previewPyeonhan24Pricing(originalAmount: number): LocalDiscountPricing {
  return previewAffiliatePricing(originalAmount);
}
