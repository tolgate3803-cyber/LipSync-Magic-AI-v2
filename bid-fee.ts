/**
 * 입찰 참여금(약정금) 자동 계산 규칙 — 화면(src/components/BiddingToolsSection.tsx)과
 * 서버(bidding-applications.ts)가 같은 규칙을 쓰도록 한 곳에 모았습니다.
 *
 * 규칙(사장님 확정):
 *  - 기준: 공고의 추정가격 × 0.1%
 *  - 단위: 1,000원 단위 반올림
 *  - 상·하한: 최소 50,000원 ~ 최대 1,000,000원
 *  - 예치금 10%(Math.round(fee × 0.1)) + 잔금 90%(fee − 예치금)
 *  - 공고를 고르지 않고 신청하면 기본 약정금 100,000원,
 *    공고는 골랐지만 금액 정보가 전혀 없으면 최소 약정금 50,000원
 *
 * 이 사이트는 금액을 안내·기록만 하고 실제 결제·이체·환불은 하지 않습니다.
 */

/** 추정가격 대비 참여금 비율 (0.1%) */
export const BID_FEE_RATE = 0.001;
/** 최소 약정금(원) */
export const BID_FEE_MIN = 50000;
/** 최대 약정금(원) */
export const BID_FEE_MAX = 1000000;
/** 공고를 선택하지 않고 신청할 때의 기본 약정금(원) */
export const BID_FEE_DEFAULT = 100000;

/** 참여금 표시에 함께 쓰는 안내 문구 */
export const BID_FEE_RULE_TEXT = "추정가격의 0.1% (최소 5만 원 ~ 최대 100만 원)";

export type BidFee = {
  /** 계산 기준이 된 공고 추정가격(원). 0이면 금액 정보 없음 */
  estimatedPrice: number;
  /** 참여 약정금(원) */
  feeTotal: number;
  /** 예치금 10%(원) */
  deposit10: number;
  /** 잔금 90%(원) */
  balance90: number;
};

/** 약정금을 예치금 10% · 잔금 90%로 나눈다. */
export function splitBidFee(feeTotal: number): { feeTotal: number; deposit10: number; balance90: number } {
  const total = Math.max(0, Math.round(Number.isFinite(feeTotal) ? feeTotal : 0));
  const deposit10 = Math.round(total * 0.1);
  return { feeTotal: total, deposit10, balance90: total - deposit10 };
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
