/**
 * 건축견적 유료 상품(무통장 입금) 안내 값과 브라우저에 저장해 두는 주문번호 도우미.
 *
 *  - calc  : 내 건물 맞춤 계산 이용권 · 10,000원 · 입금자명 "이름(건축견적)"
 *            (무료 체험 1회 소진 후 추가 맞춤 계산·조건 변경 재계산·A4 인쇄/PDF)
 *  - excel : 42개 공정 맞춤 건축견적 엑셀(.xlsx · 14시트) · 50,000원 · 입금자명 "이름(건축엑셀)"
 *            (승인되면 화면 맞춤 계산도 함께 이용 가능)
 */
export type OrderProductType = "calc" | "excel";

export type OrderProduct = {
  type: OrderProductType;
  amount: number;
  name: string;
  shortName: string;
  depositorSuffix: string;
  depositorExample: string;
  /** 모달 헤더 제목 */
  modalTitle: string;
  /** 모달 상품 설명 */
  description: string;
};

export const BANK_NAME = "국민은행";
export const BANK_ACCOUNT = "666202-01-980099";
export const ACCOUNT_HOLDER = "김상술";
export const CONTACT_PHONE = "010-2459-9811";

export const ORDER_PRODUCTS: Record<OrderProductType, OrderProduct> = {
  calc: {
    type: "calc",
    amount: 10000,
    name: "내 건물 맞춤 계산 이용권 (추가 맞춤 계산·조건 변경 재계산 · A4 인쇄/PDF)",
    shortName: "맞춤 계산 이용권",
    depositorSuffix: "(건축견적)",
    depositorExample: "김영란(건축견적)",
    modalTitle: "내 건물 맞춤 계산 이용권 안내",
    description:
      "첫 화면 기본 샘플 견적표와 무료 체험 1회 맞춤 계산(AI 자연어/평수·층수), 나라장터 입찰공고 조회는 무료입니다. 무료 체험을 사용한 뒤에는 추가 맞춤 계산·조건 변경 재계산·A4 인쇄/PDF 저장에 10,000원 이용권이 필요합니다.",
  },
  excel: {
    type: "excel",
    amount: 50000,
    name: "42개 공정 맞춤 건축견적 엑셀 (.xlsx · 14시트)",
    shortName: "엑셀 다운로드",
    depositorSuffix: "(건축엑셀)",
    depositorExample: "김영란(건축엑셀)",
    modalTitle: "건축견적 엑셀 다운로드 안내",
    description:
      "첫 화면 기본 샘플 견적표·무료 체험 1회 맞춤 계산·나라장터 입찰공고 조회는 무료입니다. 14시트 엑셀(.xlsx) 원본 다운로드는 50,000원이며, 승인되면 화면 맞춤 계산(추가 계산·조건 변경 재계산·A4 인쇄/PDF)도 함께 이용할 수 있습니다.",
  },
};

export const productOf = (type: OrderProductType): OrderProduct => ORDER_PRODUCTS[type];

/* ── 예전 이름 호환(엑셀 상품 기준) ─────────────────────────── */
export const EXCEL_PRICE = ORDER_PRODUCTS.excel.amount; // 50,000원
export const EXCEL_PRODUCT_NAME = ORDER_PRODUCTS.excel.name;
export const EXCEL_BANK_NAME = BANK_NAME;
export const EXCEL_BANK_ACCOUNT = BANK_ACCOUNT;
export const EXCEL_ACCOUNT_HOLDER = ACCOUNT_HOLDER;
export const EXCEL_DEPOSITOR_SUFFIX = ORDER_PRODUCTS.excel.depositorSuffix;
export const EXCEL_DEPOSITOR_EXAMPLE = ORDER_PRODUCTS.excel.depositorExample;
export const EXCEL_CONTACT_PHONE = CONTACT_PHONE;

const STORAGE_KEYS: Record<OrderProductType, string> = {
  excel: "jip1_excel_order_id_v1",
  calc: "jip1_calc_order_id_v1",
};
const FREE_CALC_USED_KEY = "jip1_free_calc_used_v1";

export function getSavedOrderId(type: OrderProductType): string {
  try {
    return String(window.localStorage.getItem(STORAGE_KEYS[type]) || "").trim().toUpperCase();
  } catch {
    return "";
  }
}

export function saveOrderId(type: OrderProductType, id: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS[type], String(id || "").trim().toUpperCase());
  } catch {
    /* 저장 실패해도 이번 화면에서는 주문번호로 이용할 수 있다 */
  }
}

export function clearSavedOrderId(type: OrderProductType): void {
  try {
    window.localStorage.removeItem(STORAGE_KEYS[type]);
  } catch {
    /* ignore */
  }
}

/** 엑셀 주문번호 (예전 함수 이름 호환) */
export function getSavedExcelOrderId(): string {
  return getSavedOrderId("excel");
}
export function saveExcelOrderId(id: string): void {
  saveOrderId("excel", id);
}
export function clearSavedExcelOrderId(): void {
  clearSavedOrderId("excel");
}

/** 맞춤 계산 주문번호 */
export function getSavedCalcOrderId(): string {
  return getSavedOrderId("calc");
}
export function saveCalcOrderId(id: string): void {
  saveOrderId("calc", id);
}
export function clearSavedCalcOrderId(): void {
  clearSavedOrderId("calc");
}

/** 이 브라우저에서 무료 체험(맞춤 계산 1회)을 이미 썼는지 */
export function getFreeCalcUsed(): boolean {
  try {
    return window.localStorage.getItem(FREE_CALC_USED_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveFreeCalcUsed(): void {
  try {
    window.localStorage.setItem(FREE_CALC_USED_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function formatWon(value: number): string {
  return `${Number(value || 0).toLocaleString("ko-KR")}원`;
}
