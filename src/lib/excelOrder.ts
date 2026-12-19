/**
 * 건축견적 엑셀(.xlsx · 14시트) 유료 다운로드(19,000원 · 무통장 입금) 안내 값과
 * 브라우저에 저장해 두는 주문번호 도우미.
 */
export const EXCEL_PRICE = 19000;
export const EXCEL_PRODUCT_NAME = "42개 공정 맞춤 건축견적 엑셀 (.xlsx · 14시트)";
export const EXCEL_BANK_NAME = "국민은행";
export const EXCEL_BANK_ACCOUNT = "666202-01-980099";
export const EXCEL_ACCOUNT_HOLDER = "김상술";
export const EXCEL_DEPOSITOR_SUFFIX = "(건축엑셀)";
export const EXCEL_DEPOSITOR_EXAMPLE = "김영란(건축엑셀)";
export const EXCEL_CONTACT_PHONE = "010-2459-9811";

const STORAGE_KEY = "jip1_excel_order_id_v1";

/** 이 브라우저에 저장된(마지막으로 신청한) 엑셀 주문번호 */
export function getSavedExcelOrderId(): string {
  try {
    return String(window.localStorage.getItem(STORAGE_KEY) || "").trim().toUpperCase();
  } catch {
    return "";
  }
}

export function saveExcelOrderId(id: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(id || "").trim().toUpperCase());
  } catch {
    /* 저장 실패해도 이번 화면에서는 주문번호로 다운로드할 수 있다 */
  }
}

export function clearSavedExcelOrderId(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function formatWon(value: number): string {
  return `${Number(value || 0).toLocaleString("ko-KR")}원`;
}
