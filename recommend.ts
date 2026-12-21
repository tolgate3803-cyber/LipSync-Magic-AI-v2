/**
 * 추천 예상가(참고용 분석치) — #admin 입력·문자 전달과 신청자 조회가 함께 쓰는 규칙입니다.
 *
 * - 사장님이 #admin 에서 신청 업체별로 추천 예상가(원)와 분석 메모를 적어 저장하고,
 *   문자(sms:)로 참여 업체에 보냅니다.
 * - 자동 채우기 초기값은 공고 추정가격 × 낙찰하한율 참고치로 계산합니다.
 *   (사정률 100% 가정, 실제 투찰 전 공고문의 기초금액·사정률·낙찰하한율을 확인해야 합니다.)
 * - 이 값은 어디까지나 참고용 분석치이며, 최종 투찰 금액 결정과 입찰 결과 책임은
 *   참여 업체 본인에게 있습니다. 그 문구를 문자·조회 화면에 반드시 함께 표시합니다.
 */

/** 자동 채우기에 쓰는 낙찰하한율 참고치(%, 건설공사 기준 87.745%) */
export const BID_FLOOR_RATE = 87.745;

/** 문자·조회 화면에 함께 표시하는 면책 문구 */
export const RECOMMEND_DISCLAIMER =
  "*추천 예상가는 참고용 분석치이며 낙찰을 보장하지 않습니다. 예상가로 투찰해도 미낙찰될 수 있고, 미낙찰은 계약금 환불 사유가 되지 않습니다. 최종 투찰 결정·책임은 참여 업체에 있습니다.";

/** 조회 결과 박스에 쓰는 긴 면책 문구 */
export const RECOMMEND_DISCLAIMER_LONG =
  "*추천 예상가는 참고용 분석치이며 낙찰을 보장하지 않습니다. 예상가로 투찰해도 미낙찰될 수 있고, 미낙찰은 계약금 환불 사유가 되지 않습니다. 최종 투찰 금액 결정 및 입찰 결과에 대한 책임은 참여 업체 본인에게 있습니다.";

/**
 * 자동 채우기 초기값: 추정가격 × 낙찰하한율(87.745%), 원 단위 반올림.
 * 금액 정보가 없으면 0을 돌려줍니다.
 */
export function floorReferencePrice(estimatedPrice: number | null | undefined): number {
  const price = Number(estimatedPrice);
  if (!Number.isFinite(price) || price <= 0) return 0;
  return Math.round((price * BID_FLOOR_RATE) / 100);
}

/** 자동 채우기 때 분석 메모에 넣는 설명 */
export function autoFillNote(estimatedPrice: number, price: number): string {
  const est = Math.round(Number(estimatedPrice) || 0);
  const rec = Math.round(Number(price) || 0);
  return (
    `추정가격 ${est.toLocaleString("ko-KR")}원 × 낙찰하한율 ${BID_FLOOR_RATE}% ≒ ${rec.toLocaleString(
      "ko-KR",
    )}원 (사정률 100% 가정 참고치). 경쟁 여유는 +0.2~0.5% 범위에서 조정하세요.`
  );
}

export type RecommendSmsInput = {
  company: string;
  noticeNo?: string;
  noticeName?: string;
  price: number;
  note?: string;
};

/** 문자로 예상가를 보낼 때 자동으로 채우는 본문 */
export function recommendSmsBody(input: RecommendSmsInput): string {
  const price = Math.round(Number(input.price) || 0);
  const lines = [
    `[${input.company || "입찰 참여"}] 입찰 분석 추천 예상가 안내`,
    `공고번호: ${input.noticeNo || "-"}`,
    input.noticeName ? `공고명: ${input.noticeName}` : "",
    `추천 예상가: ${price.toLocaleString("ko-KR")}원`,
    input.note ? `분석 메모: ${input.note}` : "",
    `※ ${RECOMMEND_DISCLAIMER}`,
  ];
  return lines.filter(Boolean).join("\n");
}

/** sms: 링크 (연락처는 숫자만 남긴다) */
export function recommendSmsHref(contact: string, body: string): string {
  const digits = String(contact || "").replace(/[^0-9+]/g, "");
  return `sms:${digits}?body=${encodeURIComponent(body)}`;
}
