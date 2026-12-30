/**
 * 핀다구독 제휴 — 전용 링크(?ref=pinda24) · 할인코드 PINDA24 (첫 결제 통틀어 1회 20% 할인)
 *
 * 실제 구현은 제휴 공통 모듈(affiliate.ts)에 있고, 이 파일은 핀다구독 이름의 함수들을 제공한다.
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

const PINDA24 = AFFILIATE_PARTNERS.pinda24;

export const PINDA24_CODE = PINDA24.code;
export const PINDA24_REF = PINDA24.ref;
export const PINDA24_RATE = 0.2;
export const PINDA24_EXPIRES_AT = "2027-03-31T23:59:59+09:00";
export const PINDA24_EXPIRES_AT_MS = Date.parse(PINDA24_EXPIRES_AT);
export const PINDA24_EXPIRES_LABEL = "2027.03.31 23:59";
export const PINDA24_BANNER = PINDA24.banner;
export const PINDA24_ALREADY_USED_MESSAGE = "이미 핀다구독 첫 결제 할인(통틀어 1회)을 사용하셨습니다.";
export const PINDA24_EXPIRED_MESSAGE = "핀다구독 할인코드(PINDA24)는 2027년 3월 31일 23:59에 종료되었습니다.";
export const PINDA24_INVALID_MESSAGE = AFFILIATE_INVALID_MESSAGE;
export const PINDA24_EMPTY_MESSAGE = AFFILIATE_EMPTY_MESSAGE;

export { normalizeDiscountInput };
export type { LocalDiscountPricing };

export function isPinda24Active(nowMs: number = Date.now()): boolean {
  return isAffiliateActive(nowMs);
}

/** 주소에 ?ref=pinda24 가 있으면 기억해 둔다. */
export function capturePinda24Referral(): boolean {
  captureAffiliateReferral();
  return hasStoredPinda24Referral();
}

export function hasStoredPinda24Referral(): boolean {
  return getStoredAffiliatePartner()?.key === "pinda24";
}

export function isPinda24ReferralActive(): boolean {
  return getActiveAffiliatePartner()?.key === "pinda24";
}

export function isPinda24UsedLocally(): boolean {
  return isAffiliateUsedLocally("pinda24");
}

export function markPinda24UsedLocally(): void {
  markAffiliateUsedLocally("pinda24");
}

export function previewPinda24Pricing(originalAmount: number): LocalDiscountPricing {
  return previewAffiliatePricing(originalAmount);
}
