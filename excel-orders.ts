/**
 * 건축견적 유료 주문 관리 (무통장 입금) — 두 가지 상품
 *
 * 1) productType: 'calc'  → 내 건물 맞춤 계산 이용권 · 10,000원 · 입금자명 "이름(건축견적)"
 *    - 첫 화면 기본 샘플 견적표, 무료 체험 1회 맞춤 계산(AI 자연어/평수·층수),
 *      나라장터 입찰공고 조회는 무료입니다.
 *    - 무료 1회를 사용한 뒤 추가 맞춤 계산·조건 변경 재계산·A4 인쇄/PDF 저장에 이 이용권이 필요합니다.
 * 2) productType: 'excel' → 42개 공정 맞춤 건축견적 엑셀(.xlsx · 14시트) · 50,000원 · 입금자명 "이름(건축엑셀)"
 *    - POST /api/download-excel 은 반드시 이 'excel'(50,000원) 승인 주문만 내려줍니다.
 *    - 'excel' 승인 주문이 있으면 화면 맞춤 계산(calc 이용권 기능)도 함께 이용할 수 있습니다.
 *
 * - 손님은 모달에서 신청자 이름·연락처(또는 이메일)를 남기고 주문번호를 받습니다.
 *   (POST /api/excel-orders 또는 공용 POST /api/orders — 공개)
 * - 금액은 클라이언트가 보낸 값을 쓰지 않고 서버가 productType 에 따라 10,000 / 50,000원으로 고정합니다.
 * - 입금 계좌는 국민은행 666202-01-980099 (예금주 김상술)입니다.
 * - 사장님이 #admin 에서 입금을 확인해 [입금 확인 · 승인]을 누르면 그 주문번호로 이용할 수 있습니다.
 * - 주문 상태 조회: GET /api/excel-orders/:id (또는 /api/orders/:id) — 상태·금액·상품만 돌려주고
 *   이름·연락처는 돌려주지 않습니다.
 * - 사장님 전용 관리: GET /api/admin/excel-orders,
 *   POST /api/admin/excel-orders/:id/approve, POST /api/admin/excel-orders/:id/reject
 *   (모두 기존 requireAdmin 쿠키 인증 사용)
 * - 저장은 bidding-applications.ts와 같은 방식으로 Firebase Firestore 문서
 *   (configs/jip1_excel_orders_v1)에 바로 저장하고, 같은 내용을 로컬
 *   data/excel-orders.json 에도 백업합니다.
 * - 저장하는 개인정보는 신청자가 적은 이름·연락처(또는 이메일)·견적서 제목뿐입니다.
 *   접속 IP나 브라우저 정보는 저장하지 않습니다(무료 체험 1회 확인용 쿠키 제외).
 *
 * 편한24 제휴(2026-12-30):
 * - 전용 링크 https://jip.ojust.kr/?ref=pyeonhan24 · 할인코드 PYEONHAN24 (대소문자 무시, 앞뒤 공백 제거)
 *
 * 핀다구독 제휴(2026-12-30):
 * - 전용 링크 https://jip.ojust.kr/?ref=pinda24 (예전 링크 ?ref=pinda 도 같은 파트너로 인정) · 할인코드 PINDA24
 * - 편한24와 같은 조건(첫 결제 20% · ~2027.03.31)이고, 사용 횟수는 할인코드(제휴)별로 따로 센다.
 * - 첫 결제 20% 할인: 맞춤 계산 10,000원 → 8,000원 / 엑셀 50,000원 → 40,000원
 * - 유효기간: 2027-03-31 23:59:59 KST 까지
 * - 두 상품을 통틀어 같은 연락처(전화번호·이메일)에 1회만 — 취소(rejected) 주문은 사용 횟수에서 제외
 * - 소개 수수료 20% of finalAmount (맞춤 계산 1,600원 / 엑셀 8,000원)를 주문에 함께 저장
 * - 금액·할인·사용 여부·만료는 모두 서버가 계산하고 확인합니다(클라이언트가 보낸 금액은 쓰지 않음).
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { Express, Request, RequestHandler, Response } from "express";

const DEFAULT_PROJECT_ID = "gen-lang-client-0252291188";
const DEFAULT_DATABASE_ID = "ai-studio-43592f94-3fb9-49c8-9989-3d96e7fb1737";
// Firebase 웹 API 키는 공개 값입니다(브라우저 번들에 이미 포함됨). 비밀 키가 아닙니다.
const DEFAULT_WEB_API_KEY = "AIzaSyA5_NFlb1fgePmDS27ZKir0Hz1IXm6W1KI";
const DOC_ID = "jip1_excel_orders_v1";

export type ExcelProductType = "calc" | "excel";

export const EXCEL_PRODUCTS: Record<ExcelProductType, {
  type: ExcelProductType;
  amount: number;
  name: string;
  shortName: string;
  depositorSuffix: string;
  depositorExample: string;
}> = {
  calc: {
    type: "calc",
    amount: 10000,
    name: "내 건물 맞춤 계산 이용권 (추가 맞춤 계산·조건 변경 재계산 · A4 인쇄/PDF)",
    shortName: "맞춤 계산 이용권",
    depositorSuffix: "(건축견적)",
    depositorExample: "김영란(건축견적)",
  },
  excel: {
    type: "excel",
    amount: 50000,
    name: "42개 공정 맞춤 건축견적 엑셀 (.xlsx · 14시트)",
    shortName: "엑셀 다운로드",
    depositorSuffix: "(건축엑셀)",
    depositorExample: "김영란(건축엑셀)",
  },
};

export const EXCEL_PRICE = EXCEL_PRODUCTS.excel.amount; // 50,000원
export const CALC_PRICE = EXCEL_PRODUCTS.calc.amount;   // 10,000원
export const EXCEL_PRODUCT_NAME = EXCEL_PRODUCTS.excel.name;
export const CALC_PRODUCT_NAME = EXCEL_PRODUCTS.calc.name;
export const EXCEL_BANK_NAME = "국민은행";
export const EXCEL_BANK_ACCOUNT = "666202-01-980099";
export const EXCEL_ACCOUNT_HOLDER = "김상술";
export const EXCEL_DEPOSITOR_SUFFIX = EXCEL_PRODUCTS.excel.depositorSuffix;
export const CALC_DEPOSITOR_SUFFIX = EXCEL_PRODUCTS.calc.depositorSuffix;

export const normalizeProductType = (value: unknown): ExcelProductType => (value === "calc" ? "calc" : "excel");
export const productInfoOf = (type: ExcelProductType) => EXCEL_PRODUCTS[type];

/* ── 제휴 할인 공통 상수 (편한24 · 핀다구독 · AIPida) ───────────────────────── */
export const AFFILIATE_DISCOUNT_RATE = 0.2;
export const AFFILIATE_COMMISSION_RATE = 0.2;
export const AFFILIATE_EXPIRES_AT = "2027-03-31T23:59:59+09:00";
export const AFFILIATE_EXPIRES_AT_MS = Date.parse(AFFILIATE_EXPIRES_AT);
export const AFFILIATE_EXPIRES_LABEL = "2027.03.31 23:59";
export const AFFILIATE_EMPTY_MESSAGE = "할인코드를 입력해 주세요.";
export const AFFILIATE_INVALID_MESSAGE =
  "할인코드가 올바르지 않습니다. 사용 가능한 할인코드는 PYEONHAN24(편한24) · PINDA24(핀다구독) · AIPIDA24(AIPida) 입니다.";

/* ── 편한24(PYEONHAN24) 제휴 할인 상수 ───────────────────────────── */
export const PYEONHAN24_CODE = "PYEONHAN24";
export const PYEONHAN24_REF = "pyeonhan24";
export const PYEONHAN24_DISCOUNT_RATE = AFFILIATE_DISCOUNT_RATE;
export const PYEONHAN24_COMMISSION_RATE = AFFILIATE_COMMISSION_RATE;
export const PYEONHAN24_EXPIRES_AT = AFFILIATE_EXPIRES_AT;
export const PYEONHAN24_EXPIRES_AT_MS = AFFILIATE_EXPIRES_AT_MS;
export const PYEONHAN24_EXPIRES_LABEL = AFFILIATE_EXPIRES_LABEL;
export const PYEONHAN24_NOTICE = "편한24 전용 20% 할인 자동 적용 (첫 결제 통틀어 1회 · ~2027.03.31)";
export const PYEONHAN24_ALREADY_USED_MESSAGE = "이미 편한24 첫 결제 할인(통틀어 1회)을 사용하셨습니다.";
export const PYEONHAN24_EXPIRED_MESSAGE = "편한24 할인코드(PYEONHAN24)는 2027년 3월 31일 23:59에 종료되었습니다.";
export const PYEONHAN24_INVALID_MESSAGE = AFFILIATE_INVALID_MESSAGE;
export const PYEONHAN24_EMPTY_MESSAGE = AFFILIATE_EMPTY_MESSAGE;

/* ── 핀다구독(PINDA24) 제휴 할인 상수 ───────────────────────────── */
export const PINDA24_CODE = "PINDA24";
export const PINDA24_REF = "pinda24";
export const PINDA24_DISCOUNT_RATE = AFFILIATE_DISCOUNT_RATE;
export const PINDA24_COMMISSION_RATE = AFFILIATE_COMMISSION_RATE;
export const PINDA24_EXPIRES_AT = AFFILIATE_EXPIRES_AT;
export const PINDA24_EXPIRES_AT_MS = AFFILIATE_EXPIRES_AT_MS;
export const PINDA24_EXPIRES_LABEL = AFFILIATE_EXPIRES_LABEL;
export const PINDA24_NOTICE = "핀다구독 전용 20% 할인 자동 적용 (첫 결제 통틀어 1회 · ~2027.03.31)";
export const PINDA24_ALREADY_USED_MESSAGE = "이미 핀다구독 첫 결제 할인(통틀어 1회)을 사용하셨습니다.";
export const PINDA24_EXPIRED_MESSAGE = "핀다구독 할인코드(PINDA24)는 2027년 3월 31일 23:59에 종료되었습니다.";
export const PINDA24_INVALID_MESSAGE = AFFILIATE_INVALID_MESSAGE;
export const PINDA24_EMPTY_MESSAGE = AFFILIATE_EMPTY_MESSAGE;

/* ── AIPida(AIPIDA24) 제휴 할인 상수 — 소개 수수료 없음(0%) ─────── */
export const AIPIDA24_CODE = "AIPIDA24";
export const AIPIDA_REF = "aipida";
export const AIPIDA24_DISCOUNT_RATE = AFFILIATE_DISCOUNT_RATE;
export const AIPIDA24_COMMISSION_RATE = 0;
export const AIPIDA24_EXPIRES_AT = AFFILIATE_EXPIRES_AT;
export const AIPIDA24_EXPIRES_AT_MS = AFFILIATE_EXPIRES_AT_MS;
export const AIPIDA24_EXPIRES_LABEL = AFFILIATE_EXPIRES_LABEL;
export const AIPIDA24_NOTICE = "AIPida 전용 20% 할인 자동 적용 (첫 결제 통틀어 1회 · ~2027.03.31)";
export const AIPIDA24_ALREADY_USED_MESSAGE = "이미 AIPida 첫 결제 할인(통틀어 1회)을 사용하셨습니다.";
export const AIPIDA24_EXPIRED_MESSAGE = "AIPida 할인코드(AIPIDA24)는 2027년 3월 31일 23:59에 종료되었습니다.";
export const AIPIDA24_INVALID_MESSAGE = AFFILIATE_INVALID_MESSAGE;
export const AIPIDA24_EMPTY_MESSAGE = AFFILIATE_EMPTY_MESSAGE;

export type AffiliatePartnerKey = "pyeonhan24" | "pinda24" | "aipida";
export type AffiliatePartner = {
  key: AffiliatePartnerKey;
  label: string;
  code: string;
  ref: string;
  /** 같은 파트너로 인정하는 다른 링크 코드 (예: pinda24 의 예전 링크 pinda, AIPida 의 ?ref=aipida24) */
  refAliases?: string[];
  notice: string;
  alreadyUsedMessage: string;
  expiredMessage: string;
  invalidMessage: string;
  eventName: string;
  /** 소개 수수료율 — 편한24·핀다구독 20%, AIPida 0% */
  commissionRate: number;
};

/** 제휴 파트너 목록 — 코드·링크·안내 문구·주문 이벤트 이름을 한곳에서 관리한다. */
export const AFFILIATE_PARTNERS: Record<AffiliatePartnerKey, AffiliatePartner> = {
  pyeonhan24: {
    key: "pyeonhan24",
    label: "편한24",
    code: PYEONHAN24_CODE,
    ref: PYEONHAN24_REF,
    notice: PYEONHAN24_NOTICE,
    alreadyUsedMessage: PYEONHAN24_ALREADY_USED_MESSAGE,
    expiredMessage: PYEONHAN24_EXPIRED_MESSAGE,
    invalidMessage: AFFILIATE_INVALID_MESSAGE,
    eventName: "pyeonhan24_order_create",
    commissionRate: AFFILIATE_COMMISSION_RATE,
  },
  pinda24: {
    key: "pinda24",
    label: "핀다구독",
    code: PINDA24_CODE,
    ref: PINDA24_REF,
    refAliases: ["pinda"],
    notice: PINDA24_NOTICE,
    alreadyUsedMessage: PINDA24_ALREADY_USED_MESSAGE,
    expiredMessage: PINDA24_EXPIRED_MESSAGE,
    invalidMessage: AFFILIATE_INVALID_MESSAGE,
    eventName: "pinda24_order_create",
    commissionRate: AFFILIATE_COMMISSION_RATE,
  },
  aipida: {
    key: "aipida",
    label: "AIPida",
    code: AIPIDA24_CODE,
    ref: AIPIDA_REF,
    refAliases: ["aipida24"],
    notice: AIPIDA24_NOTICE,
    alreadyUsedMessage: AIPIDA24_ALREADY_USED_MESSAGE,
    expiredMessage: AIPIDA24_EXPIRED_MESSAGE,
    invalidMessage: AFFILIATE_INVALID_MESSAGE,
    eventName: "aipida_order_create",
    commissionRate: AIPIDA24_COMMISSION_RATE,
  },
};
export const AFFILIATE_PARTNER_LIST: AffiliatePartner[] = [
  AFFILIATE_PARTNERS.pyeonhan24,
  AFFILIATE_PARTNERS.pinda24,
  AFFILIATE_PARTNERS.aipida,
];

export const EXCEL_ORDER_STATUSES = ["pending", "approved", "rejected"] as const;
export type ExcelOrderStatus = (typeof EXCEL_ORDER_STATUSES)[number];

export type ExcelOrder = {
  id: string;
  createdAt: string;
  updatedAt: string;
  /** 신청자 이름 */
  name: string;
  /** 연락처(휴대폰 번호) 또는 이메일 */
  contact: string;
  /** 신청 시점의 견적서 제목(참고용) */
  estimateTitle: string;
  /** 상품 종류: calc(맞춤 계산 이용권 10,000원) | excel(엑셀 다운로드 50,000원) */
  productType: ExcelProductType;
  /** 상품명 */
  productName: string;
  /** 결제(입금) 금액(원) — 할인 적용 시 finalAmount, 미적용 시 정가 (calc 10,000 / excel 50,000) */
  amount: number;
  /** 할인 전 정가(원) */
  originalAmount: number;
  /** 할인 금액(원) — 제휴(편한24·핀다구독) 20% 할인 시 calc 2,000 / excel 10,000 */
  discountAmount: number;
  /** 할인 후 최종 결제 금액(원) */
  finalAmount: number;
  /** 적용된 할인코드 — "PYEONHAN24" | "PINDA24" | "" */
  discountCode: string;
  /** 전용 링크로 들어온 유입 코드 — "pyeonhan24" | "pinda24" | "" */
  referralCode: string;
  /** 제휴 소개 수수료(원) — finalAmount 의 20% (calc 1,600 / excel 8,000), 할인 미적용 시 0 */
  commissionAmount: number;
  status: ExcelOrderStatus;
  approvedAt: string;
  rejectedAt: string;
  rejectReason: string;
  downloadCount: number;
  lastDownloadedAt: string;
};

type StorageStatus = {
  enabled: boolean;
  state: "idle" | "ok" | "error";
  lastSyncAt: string | null;
  lastError: string | null;
};

export type ExcelDownloadGate = {
  ok: boolean;
  httpStatus?: number;
  code?: string;
  error?: string;
  order?: ExcelOrder;
};

export type Pyeonhan24Pricing = {
  code: string;
  partner: AffiliatePartnerKey;
  label: string;
  notice: string;
  originalAmount: number;
  discountRate: number;
  discountAmount: number;
  finalAmount: number;
  commissionAmount: number;
  expiresAt: string;
  expiresLabel: string;
};

/** 할인코드 정리 — 앞뒤·가운데 공백 제거, 대소문자 무시 */
export function normalizeDiscountCode(value: unknown): string {
  return String(typeof value === "string" ? value : "")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();
}

/** 유입 링크 코드 정리 — 소문자, 영문·숫자·-·_ 만 남김 */
export function normalizeReferralCode(value: unknown): string {
  return String(typeof value === "string" ? value : "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 40);
}

/** 같은 사람을 알아보는 열쇠 — 이메일은 소문자, 전화번호는 숫자만 남긴다. */
export function normalizeContactKey(value: unknown): string {
  const v = String(typeof value === "string" ? value : "").trim();
  if (!v) return "";
  if (isEmail(v)) return v.toLowerCase();
  return v.replace(/[^0-9]/g, "");
}

/** 할인코드로 제휴 파트너 찾기 (대소문자·공백 무시) */
export function findAffiliatePartnerByCode(value: unknown): AffiliatePartner | null {
  const code = normalizeDiscountCode(value);
  if (!code) return null;
  return AFFILIATE_PARTNER_LIST.find((p) => p.code === code) || null;
}

/** 유입 링크 코드(ref)로 제휴 파트너 찾기 — 예전 링크 별칭(refAliases)도 같은 파트너로 본다. */
export function findAffiliatePartnerByRef(value: unknown): AffiliatePartner | null {
  const ref = normalizeReferralCode(value);
  if (!ref) return null;
  return (
    AFFILIATE_PARTNER_LIST.find((p) => p.ref === ref || (p.refAliases || []).includes(ref)) || null
  );
}

/** 제휴 공통 20% 할인 금액 계산 — 서버가 상품 정가에서 직접 계산한다. */
export function computeAffiliatePricing(partner: AffiliatePartner, productType: ExcelProductType): Pyeonhan24Pricing {
  const originalAmount = EXCEL_PRODUCTS[productType].amount;
  const discountAmount = Math.round(originalAmount * AFFILIATE_DISCOUNT_RATE);
  const finalAmount = originalAmount - discountAmount;
  const commissionAmount = Math.round(finalAmount * partner.commissionRate);
  return {
    code: partner.code,
    partner: partner.key,
    label: partner.label,
    notice: partner.notice,
    originalAmount,
    discountRate: 20,
    discountAmount,
    finalAmount,
    commissionAmount,
    expiresAt: AFFILIATE_EXPIRES_AT,
    expiresLabel: AFFILIATE_EXPIRES_LABEL,
  };
}

/** 편한24 20% 할인 금액 계산 — 서버가 상품 정가에서 직접 계산한다. */
export function computePyeonhan24Pricing(productType: ExcelProductType): Pyeonhan24Pricing {
  return computeAffiliatePricing(AFFILIATE_PARTNERS.pyeonhan24, productType);
}

/** 핀다구독 20% 할인 금액 계산 */
export function computePinda24Pricing(productType: ExcelProductType): Pyeonhan24Pricing {
  return computeAffiliatePricing(AFFILIATE_PARTNERS.pinda24, productType);
}

/** AIPida 20% 할인 금액 계산 (소개 수수료 0원) */
export function computeAipida24Pricing(productType: ExcelProductType): Pyeonhan24Pricing {
  return computeAffiliatePricing(AFFILIATE_PARTNERS.aipida, productType);
}

/** 2027-03-31 23:59:59 KST 이전인지 (제휴 공통 유효기간) */
export function isAffiliateActive(nowMs: number = Date.now()): boolean {
  return nowMs <= AFFILIATE_EXPIRES_AT_MS;
}

/** 2027-03-31 23:59:59 KST 이전인지 */
export function isPyeonhan24Active(nowMs: number = Date.now()): boolean {
  return isAffiliateActive(nowMs);
}

/** 2027-03-31 23:59:59 KST 이전인지 */
export function isPinda24Active(nowMs: number = Date.now()): boolean {
  return isAffiliateActive(nowMs);
}

/** 같은 연락처에 취소되지 않은 해당 할인코드 주문이 이미 있는지 (두 상품 통틀어 1회, 코드별로 따로 센다). */
export function hasAffiliateBeenUsed(
  orders: Array<Pick<ExcelOrder, "id" | "status" | "discountCode" | "contact">>,
  partnerCode: string,
  contact: unknown,
  excludeOrderId?: string,
): boolean {
  const key = normalizeContactKey(contact);
  if (!key) return false;
  const targetCode = normalizeDiscountCode(partnerCode);
  if (!targetCode) return false;
  return orders.some((o) => {
    if (!o || o.id === excludeOrderId) return false;
    if (o.status === "rejected") return false;
    if (normalizeDiscountCode(o.discountCode) !== targetCode) return false;
    return normalizeContactKey(o.contact) === key;
  });
}

/** 같은 연락처에 취소되지 않은 편한24 할인 주문이 이미 있는지 (두 상품 통틀어 1회). */
export function hasPyeonhan24BeenUsed(
  orders: Array<Pick<ExcelOrder, "id" | "status" | "discountCode" | "contact">>,
  contact: unknown,
  excludeOrderId?: string,
): boolean {
  return hasAffiliateBeenUsed(orders, PYEONHAN24_CODE, contact, excludeOrderId);
}

/** 같은 연락처에 취소되지 않은 핀다구독 할인 주문이 이미 있는지 (두 상품 통틀어 1회). */
export function hasPinda24BeenUsed(
  orders: Array<Pick<ExcelOrder, "id" | "status" | "discountCode" | "contact">>,
  contact: unknown,
  excludeOrderId?: string,
): boolean {
  return hasAffiliateBeenUsed(orders, PINDA24_CODE, contact, excludeOrderId);
}

export type DiscountValidationResult = {
  ok: true;
  valid: boolean;
  code: string;
  partner: AffiliatePartnerKey | "";
  partnerLabel: string;
  notice: string;
  reason?: "not_provided" | "unknown_code" | "expired" | "already_used";
  message: string;
  productType: ExcelProductType;
  originalAmount: number;
  discountRate: number;
  discountAmount: number;
  finalAmount: number;
  commissionAmount: number;
  expiresAt: string;
  expiresLabel: string;
};

/** 할인코드 검증(읽기 전용) — 코드·기간·같은 연락처의 사용 이력을 서버에서 확인한다. */
export function validateDiscountCodeAgainstOrders(
  rawCode: unknown,
  productType: ExcelProductType,
  orders: Array<Pick<ExcelOrder, "id" | "status" | "discountCode" | "contact">>,
  contact?: unknown,
  nowMs: number = Date.now(),
): DiscountValidationResult {
  const code = normalizeDiscountCode(rawCode);
  const regular = EXCEL_PRODUCTS[productType].amount;
  const partner = findAffiliatePartnerByCode(code);
  const base = {
    ok: true as const,
    code,
    partner: (partner?.key || "") as AffiliatePartnerKey | "",
    partnerLabel: partner?.label || "",
    notice: partner?.notice || "",
    productType,
    originalAmount: regular,
    discountRate: 0,
    discountAmount: 0,
    finalAmount: regular,
    commissionAmount: 0,
    expiresAt: AFFILIATE_EXPIRES_AT,
    expiresLabel: AFFILIATE_EXPIRES_LABEL,
  };
  if (!code) {
    return { ...base, valid: false, reason: "not_provided", message: AFFILIATE_EMPTY_MESSAGE };
  }
  if (!partner) {
    return { ...base, valid: false, reason: "unknown_code", message: AFFILIATE_INVALID_MESSAGE };
  }
  if (!isAffiliateActive(nowMs)) {
    return { ...base, valid: false, reason: "expired", message: partner.expiredMessage };
  }
  if (hasAffiliateBeenUsed(orders, partner.code, contact)) {
    return { ...base, valid: false, reason: "already_used", message: partner.alreadyUsedMessage };
  }
  const pricing = computeAffiliatePricing(partner, productType);
  return {
    ok: true,
    valid: true,
    code: partner.code,
    partner: partner.key,
    partnerLabel: partner.label,
    notice: partner.notice,
    message: `${partner.notice} — ${pricing.originalAmount.toLocaleString("ko-KR")}원 → ${pricing.finalAmount.toLocaleString("ko-KR")}원 (${pricing.discountAmount.toLocaleString("ko-KR")}원 할인)`,
    productType,
    originalAmount: pricing.originalAmount,
    discountRate: pricing.discountRate,
    discountAmount: pricing.discountAmount,
    finalAmount: pricing.finalAmount,
    commissionAmount: pricing.commissionAmount,
    expiresAt: pricing.expiresAt,
    expiresLabel: pricing.expiresLabel,
  };
}

export const FREE_CALC_COOKIE = "jip1_free_calc_v1";
const FREE_CALC_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1년

const LIMIT = 1000;

function cfg() {
  return {
    enabled: String(process.env.STATS_SYNC || "on").toLowerCase() !== "off",
    projectId: String(process.env.STATS_FIREBASE_PROJECT || DEFAULT_PROJECT_ID).trim(),
    databaseId: String(process.env.STATS_FIREBASE_DB || DEFAULT_DATABASE_ID).trim(),
    apiKey: String(process.env.STATS_FIREBASE_KEY || DEFAULT_WEB_API_KEY).trim(),
  };
}

function docUrl(c: ReturnType<typeof cfg>) {
  return (
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(c.projectId)}` +
    `/databases/${encodeURIComponent(c.databaseId)}/documents/configs/${DOC_ID}` +
    `?key=${encodeURIComponent(c.apiKey)}`
  );
}

const clean = (value: unknown, max: number): string => {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
};

const normalizeId = (value: unknown): string =>
  String(typeof value === "string" ? value : "")
    .trim()
    .toUpperCase()
    .slice(0, 32);

const isEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/** 연락처는 휴대폰·일반전화(숫자 9~12자리) 또는 이메일을 받습니다. */
const isContact = (value: string): boolean => {
  const v = value.trim();
  if (!v) return false;
  if (isEmail(v)) return true;
  const digits = v.replace(/[^0-9]/g, "");
  return digits.length >= 9 && digits.length <= 12 && /^[0-9+\-()\s]+$/.test(v);
};

/** 헷갈리는 글자(0/O, 1/I)를 뺀 주문번호용 알파벳 */
const ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function makeOrderId(existing: Set<string>): string {
  for (let attempt = 0; attempt < 25; attempt++) {
    let raw = "";
    for (let i = 0; i < 8; i++) raw += ID_ALPHABET[crypto.randomInt(0, ID_ALPHABET.length)];
    const id = `JX-${raw.slice(0, 4)}-${raw.slice(4)}`;
    if (!existing.has(id)) return id;
  }
  return `JX-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
}

export function registerExcelOrders(
  app: Express,
  options: { requireAdmin: RequestHandler; event?: (name: string) => void },
): {
  ready: Promise<void>;
  verifyApprovedOrder: (
    orderId: unknown,
    ip?: string,
    options?: { productType?: "excel" | "calc" | "any" },
  ) => Promise<ExcelDownloadGate>;
  markDownloaded: (orderId: string) => Promise<void>;
  checkCalcAccess: (
    req: Request,
    res: Response,
    rawOrderId?: unknown,
  ) => Promise<{ ok: boolean; httpStatus?: number; code?: string; error?: string; order?: ExcelOrder; via?: "order" | "free_trial" }>;
  grantFreeCalcCookie: (res: Response) => void;
  hasFreeCalcCookie: (req: Request) => boolean;
} {
  const c = cfg();
  const dataFile =
    process.env.EXCEL_ORDERS_FILE || path.join(process.cwd(), "data", "excel-orders.json");
  let items: ExcelOrder[] = [];
  const storage: StorageStatus = { enabled: c.enabled, state: "idle", lastSyncAt: null, lastError: null };
  let saving: Promise<void> | null = null;
  let dirty = false;
  /** 저장 전에 꼭 한 번은 원격 문서를 읽어, 다른 서버가 남긴 주문을 덮어쓰지 않게 한다. */
  let loaded = false;
  let loading: Promise<void> | null = null;

  const parseArray = <T,>(raw: unknown): T[] => {
    if (typeof raw !== "string" || !raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  };

  const normalizeItem = (row: any): ExcelOrder => {
    // 예전(19,000원 단일 상품) 주문은 엑셀(excel) 주문으로 본다. 금액은 서버 상품가로 고정한다.
    const productType = normalizeProductType(row?.productType);
    const product = EXCEL_PRODUCTS[productType];
    // 제휴 할인 필드 — 할인코드가 PYEONHAN24·PINDA24 면 정가·할인·수수료를 상품 정가 기준으로 다시 계산한다.
    const partner = findAffiliatePartnerByCode(row?.discountCode);
    const discountCode = partner ? partner.code : "";
    const referralCode = normalizeReferralCode(row?.referralCode);
    const pricing = computeAffiliatePricing(partner || AFFILIATE_PARTNERS.pyeonhan24, productType);
    const storedOriginal = Math.round(Number(row?.originalAmount));
    const storedFinal = Math.round(Number(row?.finalAmount));
    let originalAmount = product.amount;
    let discountAmount = 0;
    let finalAmount = product.amount;
    let commissionAmount = 0;
    if (partner) {
      originalAmount = pricing.originalAmount;
      discountAmount = pricing.discountAmount;
      finalAmount = pricing.finalAmount;
      commissionAmount = pricing.commissionAmount;
    } else if (
      Number.isFinite(storedOriginal) &&
      Number.isFinite(storedFinal) &&
      storedOriginal > 0 &&
      storedFinal > 0 &&
      storedOriginal >= storedFinal &&
      (storedOriginal !== product.amount || storedFinal !== product.amount)
    ) {
      // 다른 할인이었을 경우를 대비해 저장된 정가·결제액을 그대로 유지한다.
      originalAmount = storedOriginal;
      finalAmount = storedFinal;
      discountAmount = originalAmount - finalAmount;
    }
    return {
      id: normalizeId(row?.id),
      createdAt: typeof row?.createdAt === "string" ? row.createdAt : new Date().toISOString(),
      updatedAt: typeof row?.updatedAt === "string" ? row.updatedAt : "",
      name: clean(row?.name, 40),
      contact: clean(row?.contact, 80),
      estimateTitle: clean(row?.estimateTitle, 120),
      productType,
      productName: product.name,
      amount: finalAmount,
      originalAmount,
      discountAmount,
      finalAmount,
      discountCode,
      referralCode,
      commissionAmount,
      status: (EXCEL_ORDER_STATUSES as readonly string[]).includes(row?.status)
        ? (row.status as ExcelOrderStatus)
        : "pending",
      approvedAt: typeof row?.approvedAt === "string" ? row.approvedAt : "",
      rejectedAt: typeof row?.rejectedAt === "string" ? row.rejectedAt : "",
      rejectReason: typeof row?.rejectReason === "string" ? row.rejectReason : "",
      downloadCount:
        Number.isFinite(Number(row?.downloadCount)) && Number(row.downloadCount) > 0
          ? Math.round(Number(row.downloadCount))
          : 0,
      lastDownloadedAt: typeof row?.lastDownloadedAt === "string" ? row.lastDownloadedAt : "",
    };
  };

  const readLocal = (): ExcelOrder[] => {
    try {
      if (!fs.existsSync(dataFile)) return [];
      const parsed = JSON.parse(fs.readFileSync(dataFile, "utf-8"));
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : [];
      return arr
        .filter((row: any) => row && typeof row.id === "string")
        .slice(-LIMIT)
        .map(normalizeItem)
        .filter((row: ExcelOrder) => row.id);
    } catch (err) {
      console.warn("[excel-orders] 로컬 백업을 읽지 못했습니다:", (err as Error)?.message);
      return [];
    }
  };

  const writeLocal = () => {
    try {
      fs.mkdirSync(path.dirname(dataFile), { recursive: true });
      fs.writeFileSync(
        dataFile,
        JSON.stringify({ items, updatedAt: new Date().toISOString() }, null, 2),
        "utf-8",
      );
    } catch (err) {
      console.warn("[excel-orders] 로컬 백업 저장 실패:", (err as Error)?.message);
    }
  };

  const readRemote = async (): Promise<ExcelOrder[]> => {
    const res = await fetch(docUrl(c), {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12000),
    });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`GET ${res.status}`);
    const body: any = await res.json();
    return parseArray<ExcelOrder>(body?.fields?.payload?.stringValue)
      .filter((row) => row && typeof row.id === "string")
      .slice(-LIMIT)
      .map(normalizeItem)
      .filter((row) => row.id);
  };

  const writeRemote = async () => {
    const payload = JSON.stringify(items);
    const res = await fetch(docUrl(c), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fields: {
          payload: { stringValue: payload },
          updatedAt: { integerValue: String(Date.now()) },
          site: { stringValue: "jip1" },
          version: { integerValue: "1" },
          checksum: {
            stringValue: crypto.createHash("sha256").update(payload).digest("hex").slice(0, 32),
          },
        },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`PATCH ${res.status} ${text.slice(0, 160)}`);
    }
    storage.state = "ok";
    storage.lastSyncAt = new Date().toISOString();
  };

  /**
   * 저장은 한 번에 하나만 돌리고, 그 사이 변경은 이어서 한 번 더 저장합니다.
   * 원격 목록을 한 번도 읽지 못한 상태에서 저장하면 다른 주문을 덮어쓸 수 있으므로,
   * 먼저 읽기를 다시 시도하고 그래도 실패하면 이번 저장은 건너뜁니다.
   */
  const persist = async () => {
    writeLocal();
    if (!c.enabled) return;
    if (!loaded) {
      await ensureLoaded();
      if (!loaded) {
        storage.state = "error";
        storage.lastError = storage.lastError || "원격 저장소를 읽지 못해 저장을 건너뛰었습니다.";
        console.warn("[excel-orders] 원격 목록을 읽지 못해 이번 저장을 건너뜁니다(덮어쓰기 방지).");
        return;
      }
    }
    if (saving) {
      dirty = true;
      return saving;
    }
    saving = (async () => {
      try {
        do {
          dirty = false;
          await writeRemote();
        } while (dirty);
      } catch (err) {
        storage.state = "error";
        storage.lastError = (err as Error)?.message || String(err);
        console.warn("[excel-orders] 주문 내역 저장 실패:", storage.lastError);
      } finally {
        saving = null;
      }
    })();
    return saving;
  };

  /** 원격 문서를 한 번만 읽어 메모리에 올린다(첫 요청 전에 기다리지 않아도 되게 캐시). */
  const ensureLoaded = async (): Promise<void> => {
    if (loaded) return;
    if (!c.enabled) {
      items = readLocal();
      loaded = true;
      return;
    }
    if (loading) return loading;
    loading = (async () => {
      try {
        const remote = await readRemote();
        items = remote;
        storage.state = "ok";
        storage.lastSyncAt = new Date().toISOString();
        loaded = true;
        writeLocal();
        console.log(`[excel-orders] 저장된 엑셀 주문 ${items.length}건을 불러왔습니다.`);
      } catch (err) {
        storage.state = "error";
        storage.lastError = (err as Error)?.message || String(err);
        console.warn("[excel-orders] 주문 내역 불러오기 실패:", storage.lastError);
      } finally {
        loading = null;
      }
    })();
    return loading;
  };

  const ready = (async () => {
    if (!c.enabled) {
      await ensureLoaded();
      console.log("[excel-orders] STATS_SYNC=off — 엑셀 주문은 로컬 data/excel-orders.json 에만 보관합니다.");
      return;
    }
    await ensureLoaded();
  })();

  // ── 요청 속도 제한(같은 접속 주소 기준) ─────────────────────
  const ipOf = (req: Request): string => {
    const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    return forwarded || req.ip || "unknown";
  };
  const tooMany = (bucket: Map<string, number[]>, ip: string, limit: number, windowMs: number): boolean => {
    const now = Date.now();
    const list = (bucket.get(ip) || []).filter((t) => now - t < windowMs);
    if (list.length >= limit) {
      bucket.set(ip, list);
      return true;
    }
    list.push(now);
    bucket.set(ip, list);
    if (bucket.size > 2000) bucket.delete(bucket.keys().next().value as string);
    return false;
  };
  const createRecent = new Map<string, number[]>();
  const lookupRecent = new Map<string, number[]>();
  const badIdRecent = new Map<string, number[]>();

  const publicOrder = (row: ExcelOrder) => ({
    id: row.id,
    status: row.status,
    amount: row.amount,
    originalAmount: row.originalAmount,
    discountAmount: row.discountAmount,
    finalAmount: row.finalAmount,
    discountCode: row.discountCode,
    referralCode: row.referralCode,
    discountApplied: row.discountAmount > 0,
    productType: row.productType,
    productName: row.productName || EXCEL_PRODUCTS[row.productType]?.name || EXCEL_PRODUCT_NAME,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    approvedAt: row.approvedAt,
    rejectedAt: row.rejectedAt,
  });

  // ── 할인코드 검증 (공개 · 읽기 전용) ──
  // 코드의 유효성·유효기간·같은 연락처의 사용 여부를 서버에서 확인해 금액을 돌려준다.
  // 주문을 만들거나 저장하지 않는다.
  const validateRecent = new Map<string, number[]>();
  app.post("/api/discount-code/validate", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (tooMany(validateRecent, ipOf(req), 120, 10 * 60 * 1000)) {
      res.status(429).json({
        ok: false,
        error: "할인코드 확인을 너무 여러 번 시도했습니다. 잠시 뒤에 다시 시도해 주세요.",
      });
      return;
    }
    await ensureLoaded();
    if (c.enabled && !loaded) {
      res.status(503).json({
        ok: false,
        error: "지금 할인코드 확인 저장소 연결이 잠시 불안정합니다. 1분 뒤에 다시 시도해 주세요.",
      });
      return;
    }
    const body = req.body || {};
    const productType = normalizeProductType(body.productType);
    const contact = clean(body.contact, 80);
    const result = validateDiscountCodeAgainstOrders(body.code, productType, items, contact);
    res.json(result);
  });

  // ── 주문 신청 (공개) — /api/excel-orders 와 공용 /api/orders 둘 다 같은 처리 ──
  const createOrderHandler = async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (tooMany(createRecent, ipOf(req), 8, 60 * 60 * 1000)) {
      res.status(429).json({
        ok: false,
        error: "짧은 시간에 여러 번 신청되었습니다. 잠시 뒤에 다시 시도해 주세요.",
      });
      return;
    }
    await ensureLoaded();
    if (c.enabled && !loaded) {
      res.status(503).json({
        ok: false,
        error: "지금 주문 저장소 연결이 잠시 불안정합니다. 1분 뒤에 다시 신청해 주세요.",
      });
      return;
    }
    const body = req.body || {};
    const name = clean(body.name, 40);
    const contact = clean(body.contact, 80);
    const estimateTitle = clean(body.estimateTitle, 120);
    if (name.length < 2 || !isContact(contact)) {
      res.status(400).json({
        ok: false,
        error: "신청자 이름(2자 이상)과 연락처(휴대폰 번호) 또는 이메일을 정확히 적어 주세요.",
      });
      return;
    }
    // 금액은 클라이언트가 보낸 amount 를 절대 쓰지 않고 서버가 상품별로 계산한다.
    // productType: 'calc' → 10,000원 / 'excel'(또는 미지정) → 50,000원
    const productType = normalizeProductType(body.productType);
    const product = EXCEL_PRODUCTS[productType];
    // 제휴 할인 — 전용 링크(ref=pyeonhan24 · ref=pinda24)는 해당 코드를 자동 적용하고,
    // 직접 입력한 할인코드가 있으면 그 코드를 쓴다. 모르는 코드는 주문을 받지 않는다.
    const rawReferralCode = normalizeReferralCode(body.referralCode);
    const typedCode = normalizeDiscountCode(body.discountCode);
    const typedPartner = typedCode ? findAffiliatePartnerByCode(typedCode) : null;
    if (typedCode && !typedPartner) {
      res.status(400).json({ ok: false, error: AFFILIATE_INVALID_MESSAGE });
      return;
    }
    const referralPartner = findAffiliatePartnerByRef(rawReferralCode);
    // 제휴 링크는 파트너의 대표 코드로 통일해 저장한다(예: 예전 ?ref=pinda → pinda24).
    const referralCode = referralPartner ? referralPartner.ref : rawReferralCode;
    const requestedPartner = typedPartner || referralPartner;
    let appliedPricing: Pyeonhan24Pricing | null = null;
    let discountRejected: { code: string; reason: string; message: string } | null = null;
    if (requestedPartner) {
      const check = validateDiscountCodeAgainstOrders(requestedPartner.code, productType, items, contact);
      if (check.valid) {
        appliedPricing = computeAffiliatePricing(requestedPartner, productType);
      } else {
        discountRejected = {
          code: requestedPartner.code,
          reason: check.reason || "invalid",
          message: check.message,
        };
      }
    }
    const now = new Date().toISOString();
    const existing = new Set(items.map((it) => it.id));
    const row: ExcelOrder = {
      id: makeOrderId(existing),
      createdAt: now,
      updatedAt: now,
      name,
      contact,
      estimateTitle,
      productType,
      productName: product.name,
      amount: appliedPricing ? appliedPricing.finalAmount : product.amount,
      originalAmount: appliedPricing ? appliedPricing.originalAmount : product.amount,
      discountAmount: appliedPricing ? appliedPricing.discountAmount : 0,
      finalAmount: appliedPricing ? appliedPricing.finalAmount : product.amount,
      discountCode: appliedPricing ? appliedPricing.code : "",
      referralCode,
      commissionAmount: appliedPricing ? appliedPricing.commissionAmount : 0,
      status: "pending",
      approvedAt: "",
      rejectedAt: "",
      rejectReason: "",
      downloadCount: 0,
      lastDownloadedAt: "",
    };
    items.push(row);
    if (items.length > LIMIT) items = items.slice(-LIMIT);
    options.event?.(productType === "calc" ? "calc_order_create" : "excel_order_create");
    if (appliedPricing) options.event?.(AFFILIATE_PARTNERS[appliedPricing.partner].eventName);
    await persist();
    res.json({
      ok: true,
      order: { ...publicOrder(row), name: row.name },
      discountApplied: Boolean(appliedPricing),
      discountRejected: discountRejected || undefined,
    });
  };
  app.post("/api/excel-orders", createOrderHandler);
  app.post("/api/orders", createOrderHandler);

  // ── 주문 상태 조회 (공개) — 이름·연락처는 돌려주지 않는다 ──────
  const lookupOrderHandler = async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (tooMany(lookupRecent, ipOf(req), 120, 10 * 60 * 1000)) {
      res.status(429).json({
        ok: false,
        error: "조회를 너무 여러 번 시도했습니다. 잠시 뒤에 다시 시도해 주세요.",
      });
      return;
    }
    await ensureLoaded();
    if (c.enabled && !loaded) {
      res.status(503).json({
        ok: false,
        error: "지금 주문 저장소 연결이 잠시 불안정합니다. 1분 뒤에 다시 시도해 주세요.",
      });
      return;
    }
    const id = normalizeId(req.params.id);
    const row = items.find((it) => it.id === id);
    if (!row) {
      res.status(404).json({
        ok: false,
        error: "주문번호를 찾을 수 없습니다. 주문번호를 확인해 주세요.",
      });
      return;
    }
    res.json({ ok: true, order: publicOrder(row) });
  };
  app.get("/api/excel-orders/:id", lookupOrderHandler);
  app.get("/api/orders/:id", lookupOrderHandler);

  // ── 사장님 전용 주문 관리 ────────────────────────────────────
  app.get("/api/admin/excel-orders", options.requireAdmin, async (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    await ensureLoaded();
    res.json({
      ok: true,
      price: EXCEL_PRICE,
      productName: EXCEL_PRODUCT_NAME,
      calcPrice: CALC_PRICE,
      calcProductName: CALC_PRODUCT_NAME,
      products: EXCEL_PRODUCTS,
      bank: {
        name: EXCEL_BANK_NAME,
        account: EXCEL_BANK_ACCOUNT,
        holder: EXCEL_ACCOUNT_HOLDER,
        depositorSuffix: EXCEL_DEPOSITOR_SUFFIX,
        calcDepositorSuffix: CALC_DEPOSITOR_SUFFIX,
      },
      statuses: EXCEL_ORDER_STATUSES,
      pyeonhan24: {
        code: PYEONHAN24_CODE,
        ref: PYEONHAN24_REF,
        discountRate: PYEONHAN24_DISCOUNT_RATE * 100,
        commissionRate: PYEONHAN24_COMMISSION_RATE * 100,
        expiresAt: PYEONHAN24_EXPIRES_AT,
        expiresLabel: PYEONHAN24_EXPIRES_LABEL,
        notice: PYEONHAN24_NOTICE,
        pricing: {
          calc: computePyeonhan24Pricing("calc"),
          excel: computePyeonhan24Pricing("excel"),
        },
      },
      pinda24: {
        code: PINDA24_CODE,
        ref: PINDA24_REF,
        discountRate: PINDA24_DISCOUNT_RATE * 100,
        commissionRate: PINDA24_COMMISSION_RATE * 100,
        expiresAt: PINDA24_EXPIRES_AT,
        expiresLabel: PINDA24_EXPIRES_LABEL,
        notice: PINDA24_NOTICE,
        pricing: {
          calc: computePinda24Pricing("calc"),
          excel: computePinda24Pricing("excel"),
        },
      },
      aipida: {
        code: AIPIDA24_CODE,
        ref: AIPIDA_REF,
        discountRate: AIPIDA24_DISCOUNT_RATE * 100,
        commissionRate: AIPIDA24_COMMISSION_RATE * 100,
        expiresAt: AIPIDA24_EXPIRES_AT,
        expiresLabel: AIPIDA24_EXPIRES_LABEL,
        notice: AIPIDA24_NOTICE,
        pricing: {
          calc: computeAipida24Pricing("calc"),
          excel: computeAipida24Pricing("excel"),
        },
      },
      items: [...items].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
      storage,
    });
  });

  app.post(
    "/api/admin/excel-orders/:id/approve",
    options.requireAdmin,
    async (req: Request, res: Response) => {
      res.setHeader("Cache-Control", "no-store");
      await ensureLoaded();
      if (c.enabled && !loaded) {
        res.status(503).json({ ok: false, error: "주문 저장소 연결이 잠시 불안정합니다. 잠시 뒤 다시 시도해 주세요." });
        return;
      }
      const row = items.find((it) => it.id === normalizeId(req.params.id));
      if (!row) {
        res.status(404).json({ ok: false, error: "주문을 찾지 못했습니다." });
        return;
      }
      const now = new Date().toISOString();
      row.status = "approved";
      row.approvedAt = now;
      row.rejectedAt = "";
      row.rejectReason = "";
      row.updatedAt = now;
      await persist();
      res.json({ ok: true, item: row });
    },
  );

  app.post(
    "/api/admin/excel-orders/:id/reject",
    options.requireAdmin,
    async (req: Request, res: Response) => {
      res.setHeader("Cache-Control", "no-store");
      await ensureLoaded();
      if (c.enabled && !loaded) {
        res.status(503).json({ ok: false, error: "주문 저장소 연결이 잠시 불안정합니다. 잠시 뒤 다시 시도해 주세요." });
        return;
      }
      const row = items.find((it) => it.id === normalizeId(req.params.id));
      if (!row) {
        res.status(404).json({ ok: false, error: "주문을 찾지 못했습니다." });
        return;
      }
      const now = new Date().toISOString();
      row.status = "rejected";
      row.rejectedAt = now;
      row.rejectReason = clean(req.body?.reason, 200) || "관리자 취소";
      row.updatedAt = now;
      await persist();
      res.json({ ok: true, item: row });
    },
  );

  // ── 무료 체험(맞춤 계산 1회) 확인용 쿠키 ──────────────────────
  const hasFreeCalcCookie = (req: Request): boolean => {
    const raw = String(req.headers.cookie || "");
    return new RegExp(`(?:^|;\\s*)${FREE_CALC_COOKIE}=1(?:;|$)`).test(raw);
  };
  const grantFreeCalcCookie = (res: Response): void => {
    const cookie = `${FREE_CALC_COOKIE}=1; Path=/; Max-Age=${FREE_CALC_COOKIE_MAX_AGE}; SameSite=Lax; HttpOnly`;
    const prev = res.getHeader("Set-Cookie");
    if (Array.isArray(prev)) res.setHeader("Set-Cookie", [...prev, cookie]);
    else if (typeof prev === "string" && prev) res.setHeader("Set-Cookie", [prev, cookie]);
    else res.setHeader("Set-Cookie", cookie);
  };

  // ── 주문 승인 확인 ──────────────────────────────────────────
  // requiredProductType: "excel" 이면 'excel'(50,000원) 승인 주문만 허용,
  // "calc" 이면 'calc'(10,000원) 또는 'excel'(50,000원) 승인 주문 모두 허용.
  const verifyApprovedOrder = async (
    orderId: unknown,
    ip?: string,
    options: { productType?: "excel" | "calc" | "any" } = {},
  ): Promise<ExcelDownloadGate> => {
    const required = options.productType ?? "excel";
    await ensureLoaded();
    if (c.enabled && !loaded) {
      return {
        ok: false,
        httpStatus: 503,
        code: "storage_unavailable",
        error: "지금 주문 확인 저장소 연결이 잠시 불안정합니다. 1분 뒤에 다시 시도해 주세요.",
      };
    }
    const id = normalizeId(orderId);
    if (!id) {
      return {
        ok: false,
        httpStatus: 402,
        code: "payment_required",
        error:
          required === "excel"
            ? `엑셀 파일(.xlsx · 14시트)은 ${EXCEL_PRODUCTS.excel.amount.toLocaleString("ko-KR")}원 엑셀 다운로드 상품입니다. [엑셀 다운로드]에서 주문·입금 후 입금 확인(승인)을 받아야 내려받을 수 있습니다.`
            : `맞춤 계산 이용권은 ${EXCEL_PRODUCTS.calc.amount.toLocaleString("ko-KR")}원입니다. [맞춤 계산 이용권]에서 주문·입금 후 입금 확인(승인)을 받아야 계속 이용할 수 있습니다.`,
      };
    }
    const key = ip || "unknown";
    const now = Date.now();
    const badIds = (badIdRecent.get(key) || []).filter((t) => now - t < 10 * 60 * 1000);
    if (badIds.length >= 40) {
      return {
        ok: false,
        httpStatus: 429,
        code: "too_many_attempts",
        error: "주문번호 확인을 너무 여러 번 시도했습니다. 10분 뒤에 다시 시도해 주세요.",
      };
    }
    const row = items.find((it) => it.id === id);
    if (!row) {
      badIds.push(now);
      badIdRecent.set(key, badIds);
      return {
        ok: false,
        httpStatus: 403,
        code: "order_not_found",
        error: "주문번호를 찾을 수 없습니다. 주문번호를 확인하거나 새로 신청해 주세요.",
      };
    }
    if (row.status === "pending") {
      return {
        ok: false,
        httpStatus: 402,
        code: "payment_pending",
        error: `아직 입금 확인 전입니다. ${row.amount.toLocaleString("ko-KR")}원 입금 후 관리자 확인(승인)까지 잠시 걸릴 수 있습니다. [상태 조회]를 눌러 확인해 주세요.`,
      };
    }
    if (row.status === "rejected") {
      return {
        ok: false,
        httpStatus: 403,
        code: "order_rejected",
        error: "취소된 주문입니다. 새로 신청해 주세요.",
      };
    }
    // 상품 종류 확인 — 엑셀 다운로드는 반드시 50,000원 'excel' 승인 주문만.
    if (required === "excel" && row.productType !== "excel") {
      return {
        ok: false,
        httpStatus: 402,
        code: "excel_order_required",
        error: `엑셀 파일(.xlsx · 14시트)은 ${EXCEL_PRODUCTS.excel.amount.toLocaleString("ko-KR")}원 엑셀 다운로드 주문이 승인되어야 내려받을 수 있습니다. 지금 주문(${row.id})은 ${EXCEL_PRODUCTS.calc.amount.toLocaleString("ko-KR")}원 맞춤 계산 이용권 주문입니다.`,
      };
    }
    return { ok: true, order: row };
  };

  // ── 맞춤 계산 이용 권한 확인 (server.ts의 /api/generate-quote 등에서 호출) ──
  // 1) 승인된 calc(10,000원) 또는 excel(50,000원) 주문번호가 있으면 통과
  // 2) 없으면 이 기기의 무료 체험 1회를 소진하며 통과 (쿠키 발급)
  // 3) 이미 무료 체험을 쓴 기기는 402 payment_required
  const checkCalcAccess = async (
    req: Request,
    res: Response,
    rawOrderId?: unknown,
  ): Promise<{ ok: boolean; httpStatus?: number; code?: string; error?: string; order?: ExcelOrder; via?: "order" | "free_trial" }> => {
    const orderId = normalizeId(rawOrderId);
    if (orderId) {
      const gate = await verifyApprovedOrder(orderId, ipOf(req), { productType: "calc" });
      if (gate.ok && gate.order) return { ok: true, order: gate.order, via: "order" };
      return { ok: false, httpStatus: gate.httpStatus || 402, code: gate.code, error: gate.error };
    }
    await ensureLoaded();
    if (c.enabled && !loaded) {
      return {
        ok: false,
        httpStatus: 503,
        code: "storage_unavailable",
        error: "지금 주문 확인 저장소 연결이 잠시 불안정합니다. 1분 뒤에 다시 시도해 주세요.",
      };
    }
    if (hasFreeCalcCookie(req)) {
      return {
        ok: false,
        httpStatus: 402,
        code: "payment_required",
        error: `무료 맞춤 계산 1회를 이미 사용하셨습니다. 내 건물 맞춤 계산 이용권(${CALC_PRICE.toLocaleString("ko-KR")}원 · 입금자명 이름(건축견적))을 입금 확인받으면 추가 맞춤 계산·조건 변경 재계산·A4 인쇄/PDF 저장을 계속 이용할 수 있습니다.`,
      };
    }
    grantFreeCalcCookie(res);
    return { ok: true, via: "free_trial" };
  };

  // ── 맞춤 계산 이용권/무료 체험 상태 API (공개) ──────────────────
  // body: { orderId? , consumeFreeTrial?: true }
  app.post("/api/calc-access", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const body = req.body || {};
    const orderId = body.orderId;
    if (orderId) {
      const gate = await checkCalcAccess(req, res, orderId);
      if (!gate.ok) {
        res.status(gate.httpStatus || 402).json({ ok: false, access: false, code: gate.code, error: gate.error });
        return;
      }
      res.json({
        ok: true,
        access: true,
        via: "order",
        productType: gate.order?.productType,
        order: gate.order ? publicOrder(gate.order) : undefined,
      });
      return;
    }
    if (body.consumeFreeTrial === true) {
      const gate = await checkCalcAccess(req, res, undefined);
      if (!gate.ok) {
        res.status(gate.httpStatus || 402).json({ ok: false, access: false, code: gate.code, error: gate.error });
        return;
      }
      res.json({ ok: true, access: true, via: "free_trial", freeTrialUsed: true });
      return;
    }
    res.json({ ok: true, access: false, freeTrialAvailable: !hasFreeCalcCookie(req) });
  });

  const markDownloaded = async (orderId: string): Promise<void> => {
    const row = items.find((it) => it.id === normalizeId(orderId));
    if (!row) return;
    const now = new Date().toISOString();
    row.downloadCount = (row.downloadCount || 0) + 1;
    row.lastDownloadedAt = now;
    row.updatedAt = now;
    await persist();
  };

  return { ready, verifyApprovedOrder, markDownloaded, checkCalcAccess, grantFreeCalcCookie, hasFreeCalcCookie };
}
