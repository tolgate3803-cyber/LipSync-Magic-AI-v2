/**
 * 입찰 참여금(약정금) 자동 계산 규칙 — 화면(src/components/BiddingToolsSection.tsx)과
 * 서버(bidding-applications.ts)가 같은 규칙을 쓰도록 한 곳에 모았습니다.
 *
 * 규칙(사장님 확정, 2026-12-21):
 *  - 기준: 공고의 추정가격 × 0.1%
 *  - 단위: 1,000원 단위 반올림
 *  - 상·하한: 최소 50,000원 ~ 최대 1,000,000원
 *  - 계약금 5%(Math.round(fee × 0.05), 소멸성·환불 불가) + 낙찰 시 잔금 95%(fee − 계약금)
 *  - 계약금은 소멸성이며 입찰에 떨어지더라도 입찰 참여수수료로 대체됩니다.
 *    즉 미낙찰 시에도 환불되지 않고, 낙찰 시에도 반환되거나 잔금에서 차감되지 않습니다.
 *  - 공고를 고르지 않고 신청하면 기본 약정금 100,000원,
 *    공고는 골랐지만 금액 정보가 전혀 없으면 최소 약정금 50,000원
 *
 * 이 사이트는 금액을 안내·기록만 하고 실제 결제·이체는 하지 않습니다.
 */

/** 추정가격 대비 참여금 비율 (0.1%) */
export const BID_FEE_RATE = 0.001;
/** 계약금 비율 (5%, 소멸성·환불 불가) */
export const BID_CONTRACT_RATE = 0.05;
/** 낙찰 시 잔금 비율 (95%) */
export const BID_BALANCE_RATE = 0.95;
/** 최소 약정금(원) */
export const BID_FEE_MIN = 50000;
/** 최대 약정금(원) */
export const BID_FEE_MAX = 1000000;
/** 공고를 선택하지 않고 신청할 때의 기본 약정금(원) */
export const BID_FEE_DEFAULT = 100000;
/** 신청 계약서 버전(서명 기록과 함께 저장) */
export const BID_CONTRACT_VERSION = "2026-12-21-v2";
/** 계약서 핵심 문구 */
export const BID_CONTRACT_NON_REFUNDABLE_TEXT =
  "계약금은 소멸성이며 입찰에 떨어지더라도 입찰 참여수수료로 대체됩니다. 미낙찰·취소 등 어떠한 경우에도 계약금은 환불되지 않으며, 낙찰 시에도 반환되거나 잔금에서 차감되지 않습니다.";

/** 계약서 추천 예상가 면책 문구 */
export const BID_CONTRACT_RECOMMEND_TEXT =
  "*추천 예상가는 참고용 분석치이며 낙찰을 보장하지 않습니다. 예상가로 투찰해도 미낙찰될 수 있고, 미낙찰은 계약금 환불 사유가 되지 않습니다.";

/** 참여금 표시에 함께 쓰는 안내 문구 */
export const BID_FEE_RULE_TEXT = "추정가격의 0.1% (최소 5만 원 ~ 최대 100만 원)";

export type BidFee = {
  /** 계산 기준이 된 공고 추정가격(원). 0이면 금액 정보 없음 */
  estimatedPrice: number;
  /** 참여 약정금(원) */
  feeTotal: number;
  /** 계약금 5%(원, 소멸성·환불 불가) */
  contract5: number;
  /** 낙찰 시 잔금 95%(원) */
  balance95: number;
  /** @deprecated 예전 필드명 호환용 — contract5와 같은 값 */
  deposit10: number;
  /** @deprecated 예전 필드명 호환용 — balance95와 같은 값 */
  balance90: number;
};

/** 약정금을 계약금 5%(소멸성·환불 불가) · 잔금 95%로 나눈다. */
export function splitBidFee(feeTotal: number): Omit<BidFee, "estimatedPrice"> {
  const total = Math.max(0, Math.round(Number.isFinite(feeTotal) ? feeTotal : 0));
  const contract5 = Math.round(total * BID_CONTRACT_RATE);
  const balance95 = total - contract5;
  return { feeTotal: total, contract5, balance95, deposit10: contract5, balance90: balance95 };
}

/** 추정가격 → 약정금(0.1%, 천 원 단위 반올림, 5만~100만 원). 금액이 없으면 최소 약정금. */
export function feeFromEstimatedPrice(estimatedPrice: number): BidFee {
  const price = Number.isFinite(estimatedPrice) && estimatedPrice > 0 ? Math.round(estimatedPrice) : 0;
  if (price <= 0) return { estimatedPrice: 0, ...splitBidFee(BID_FEE_MIN) };
  const raw = Math.round((price * BID_FEE_RATE) / 1000) * 1000;
  const feeTotal = Math.min(BID_FEE_MAX, Math.max(BID_FEE_MIN, raw));
  return { estimatedPrice: price, ...splitBidFee(feeTotal) };
}

/**
 * 신청 창에서 쓸 참여금을 정한다.
 * - noticePrice === null → 공고를 고르지 않은 신청: 기본 약정금 100,000원
 * - noticePrice === 0    → 공고는 골랐지만 금액 정보 없음: 최소 약정금 50,000원
 * - 그 외                → 추정가격의 0.1% (5만~100만 원)
 */
export function resolveBidFee(noticePrice: number | null | undefined): BidFee {
  if (noticePrice === null || noticePrice === undefined) {
    return { estimatedPrice: 0, ...splitBidFee(BID_FEE_DEFAULT) };
  }
  return feeFromEstimatedPrice(Number(noticePrice));
}

/** 5만~100만 원 범위 안의 약정금인지 */
export function isFeeInRange(feeTotal: number): boolean {
  return Number.isFinite(feeTotal) && feeTotal >= BID_FEE_MIN && feeTotal <= BID_FEE_MAX;
}

/**
 * 서버가 저장할 참여금을 다시 계산한다(방문자가 보낸 금액을 그대로 믿지 않는다).
 * 추정가격이 있으면 규칙으로 계산하고, 금액 정보가 없으면 보낸 약정금이 범위 안일 때만 쓰고
 * 아니면 기본 약정금으로 돌린다.
 */
export function settleBidFee(estimatedPrice: unknown, requestedFeeTotal?: unknown): BidFee {
  const price = Number(estimatedPrice);
  if (Number.isFinite(price) && price > 0) return feeFromEstimatedPrice(price);
  const requested = Number(requestedFeeTotal);
  const feeTotal = isFeeInRange(requested) ? Math.round(requested) : BID_FEE_DEFAULT;
  return { estimatedPrice: 0, ...splitBidFee(feeTotal) };
}
