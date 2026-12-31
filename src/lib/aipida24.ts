/**
 * AIPida 제휴 — 전용 링크(?ref=aipida · ?ref=aipida24) · 할인코드 AIPIDA24 (첫 결제 통틀어 1회 20% 할인)
 *
 * 소개 수수료는 받지 않는다(0%). 실제 구현은 제휴 공통 모듈(affiliate.ts)에 있고,
 * 이 파일은 AIPida 이름의 함수들을 제공한다.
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

const AIPIDA = AFFILIATE_PARTNERS.aipida;

export const AIPIDA24_CODE = AIPIDA.code;
export const AIPIDA24_REF = AIPIDA.ref;
export const AIPIDA24_RATE = 0.2;
/** 소개 수수료율 — AIPida 는 받지 않는다(0%) */
export const AIPIDA24_COMMISSION_RATE = 0;
export const AIPIDA24_EXPIRES_AT = "2027-03-31T23:59:59+09:00";
export const AIPIDA24_EXPIRES_AT_MS = Date.parse(AIPIDA24_EXPIRES_AT);
export const AIPIDA24_EXPIRES_LABEL = "2027.03.31 23:59";
export const AIPIDA24_BANNER = AIPIDA.banner;
export const AIPIDA24_ALREADY_USED_MESSAGE = "이미 AIPida 첫 결제 할인(통틀어 1회)을 사용하셨습니다.";
export const AIPIDA24_EXPIRED_MESSAGE = "AIPida 할인코드(AIPIDA24)는 2027년 3월 31일 23:59에 종료되었습니다.";
export const AIPIDA24_INVALID_MESSAGE = AFFILIATE_INVALID_MESSAGE;
export const AIPIDA24_EMPTY_MESSAGE = AFFILIATE_EMPTY_MESSAGE;

export { normalizeDiscountInput };
export type { LocalDiscountPricing };

export function isAipida24Active(nowMs: number = Date.now()): boolean {
  return isAffiliateActive(nowMs);
}

/** 주소에 ?ref=aipida(또는 ?ref=aipida24)가 있으면 기억해 둔다. */
export function captureAipida24Referral(): boolean {
  captureAffiliateReferral();
  return hasStoredAipida24Referral();
}

export function hasStoredAipida24Referral(): boolean {
  return getStoredAffiliatePartner()?.key === "aipida";
}

export function isAipida24ReferralActive(): boolean {
  return getActiveAffiliatePartner()?.key === "aipida";
}

export function isAipida24UsedLocally(): boolean {
  return isAffiliateUsedLocally("aipida");
}

export function markAipida24UsedLocally(): void {
  markAffiliateUsedLocally("aipida");
}

export function previewAipida24Pricing(originalAmount: number): LocalDiscountPricing {
  return previewAffiliatePricing(originalAmount);
}
