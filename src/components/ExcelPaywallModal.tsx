import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Check, Copy, FileSpreadsheet, Loader2, RefreshCw, X } from "lucide-react";
import {
  ACCOUNT_HOLDER,
  BANK_ACCOUNT,
  BANK_NAME,
  CONTACT_PHONE,
  clearSavedOrderId,
  formatWon,
  getSavedOrderId,
  productOf,
  saveOrderId,
  type OrderProductType,
} from "../lib/excelOrder";
import { ESTIMATE_DISCLAIMER } from "../lib/disclaimer";
import {
  AFFILIATE_INVALID_MESSAGE,
  AFFILIATE_PARTNERS,
  affiliateByCode,
  getActiveAffiliatePartner,
  getStoredAffiliatePartner,
  type AffiliateInfo,
  type AffiliateKey,
  markAffiliateUsedLocally,
  normalizeDiscountInput,
  previewAffiliatePricing,
} from "../lib/affiliate";

export type ExcelOrderInfo = {
  id: string;
  status: "pending" | "approved" | "rejected";
  amount: number;
  originalAmount?: number;
  discountAmount?: number;
  finalAmount?: number;
  discountCode?: string;
  referralCode?: string;
  discountApplied?: boolean;
  productType?: OrderProductType;
  productName?: string;
  name?: string;
  createdAt?: string;
  updatedAt?: string;
  approvedAt?: string;
  rejectedAt?: string;
};

type DiscountState = {
  status: "idle" | "checking" | "applied" | "rejected";
  code?: string;
  partner?: AffiliateKey;
  notice?: string;
  message?: string;
  originalAmount?: number;
  discountAmount?: number;
  finalAmount?: number;
};

type DiscountValidateResponse = {
  ok?: boolean;
  valid?: boolean;
  code?: string;
  partner?: string;
  partnerLabel?: string;
  notice?: string;
  reason?: string;
  message?: string;
  originalAmount?: number;
  discountAmount?: number;
  finalAmount?: number;
};

const partnerKeyOf = (value: string | undefined | null): AffiliateKey | undefined =>
  value === "pyeonhan24" || value === "pinda24" || value === "aipida" ? value : undefined;

export type ExcelPaywallModalProps = {
  open: boolean;
  /** 어떤 유료 상품의 안내인지: calc(맞춤 계산 이용권 10,000원) | excel(엑셀 50,000원) */
  productType: OrderProductType;
  onClose: () => void;
  /** 입금 확인(승인)된 주문이 확인되면 호출 — 부모(App)가 이어서 엑셀 다운로드·이용권 적용을 한다. */
  onApproved: (orderId: string, order?: ExcelOrderInfo) => void;
  /** 신청 주문에 참고로 함께 저장할 견적서 제목 */
  estimateTitle?: string;
};

const STATUS_LABEL: Record<ExcelOrderInfo["status"], string> = {
  pending: "입금 확인 대기",
  approved: "승인 완료 · 이용 가능",
  rejected: "취소된 주문",
};

const statusTone = (status: ExcelOrderInfo["status"]): string => {
  switch (status) {
    case "approved":
      return "border-[#059669]/40 bg-[#D1FAE5] text-[#064E3B]";
    case "rejected":
      return "border-[#BE123C]/40 bg-[#FECDD3] text-[#9F1239]";
    default:
      return "border-[#D97706]/40 bg-[#FEF3C7] text-[#92400E]";
  }
};

const isContactValue = (value: string): boolean => {
  const v = value.trim();
  if (!v) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return true;
  const digits = v.replace(/[^0-9]/g, "");
  return digits.length >= 9 && digits.length <= 12 && /^[0-9+\-()\s]+$/.test(v);
};

export default function ExcelPaywallModal({
  open,
  productType,
  onClose,
  onApproved,
  estimateTitle,
}: ExcelPaywallModalProps) {
  const product = productOf(productType);

  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [order, setOrder] = useState<ExcelOrderInfo | null>(null);
  const [creating, setCreating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  /** 마지막으로 복사한 항목: account | depositor | order */
  const [copied, setCopied] = useState("");
  /** 할인코드 입력값·서버 확인 결과 (제휴 할인: 편한24 PYEONHAN24 · 핀다구독 PINDA24 · AIPida AIPIDA24) */
  const [discountInput, setDiscountInput] = useState("");
  const [discountState, setDiscountState] = useState<DiscountState>({ status: "idle" });

  const onApprovedRef = useRef(onApproved);
  useEffect(() => {
    onApprovedRef.current = onApproved;
  }, [onApproved]);

  const approvedNotifiedRef = useRef("");

  const copyText = useCallback(async (text: string, field: string) => {
    const value = String(text || "").trim();
    if (!value) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement("textarea");
        ta.value = value;
        ta.style.position = "fixed";
        ta.style.top = "-1000px";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(field);
      window.setTimeout(() => setCopied((cur) => (cur === field ? "" : cur)), 2000);
    } catch {
      setError("복사하지 못했습니다. 길게 눌러 직접 복사해 주세요.");
    }
  }, []);

  /** 할인코드를 서버에서 확인한다 (기간·이미 사용한 연락처인지·금액). */
  const validateDiscount = useCallback(
    async (rawCode: string, contactValue: string): Promise<DiscountValidateResponse | null> => {
      const code = normalizeDiscountInput(rawCode);
      if (!code) {
        setDiscountState({ status: "idle" });
        return null;
      }
      setDiscountState((prev) => ({ ...prev, status: "checking" }));
      try {
        const res = await fetch("/api/discount-code/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({ code, productType, contact: contactValue }),
        });
        const data = (await res.json().catch(() => ({}))) as DiscountValidateResponse & { error?: string };
        if (!res.ok || !data?.ok) {
          setDiscountState({
            status: "rejected",
            code,
            message: data?.error || "할인코드를 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
          });
          return null;
        }
        if (data.valid) {
          const appliedKey = partnerKeyOf(data.partner) || affiliateByCode(data.code || code)?.key;
          setDiscountState({
            status: "applied",
            code: data.code || code,
            partner: appliedKey,
            notice: data.notice || (appliedKey ? AFFILIATE_PARTNERS[appliedKey].banner : undefined),
            message: data.message || (appliedKey ? AFFILIATE_PARTNERS[appliedKey].banner : undefined),
            originalAmount: data.originalAmount,
            discountAmount: data.discountAmount,
            finalAmount: data.finalAmount,
          });
          return data;
        }
        if (data.reason === "already_used") {
          const usedPartner = affiliateByCode(data.code || code);
          if (usedPartner) markAffiliateUsedLocally(usedPartner.key);
        }
        setDiscountState({
          status: "rejected",
          code: data.code || code,
          message: data.message || AFFILIATE_INVALID_MESSAGE,
        });
        return data;
      } catch {
        setDiscountState({
          status: "rejected",
          code,
          message: "할인코드를 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
        });
        return null;
      }
    },
    [productType],
  );

  const refreshOrder = useCallback(
    async (id: string, opts?: { silent?: boolean }) => {
      const target = String(id || "").trim().toUpperCase();
      if (!target) return;
      if (!opts?.silent) {
        setChecking(true);
        setError("");
      }
      try {
        const res = await fetch(`/api/excel-orders/${encodeURIComponent(target)}`, {
          cache: "no-store",
          signal: AbortSignal.timeout(12000),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          order?: ExcelOrderInfo;
          error?: string;
        };
        if (res.ok && data?.ok && data.order) {
          setOrder(data.order);
          if (data.order.status === "approved") {
            if (approvedNotifiedRef.current !== data.order.id) {
              approvedNotifiedRef.current = data.order.id;
              onApprovedRef.current(data.order.id, data.order);
            }
          } else if (!opts?.silent) {
            setNotice(
              data.order.status === "pending"
                ? "아직 입금 확인 전입니다. 입금하신 뒤 잠시 후 다시 [상태 조회]를 눌러 주세요."
                : "취소된 주문입니다. [새로 신청하기]로 다시 주문해 주세요.",
            );
          }
        } else if (res.status === 404) {
          if (getSavedOrderId(productType) === target) clearSavedOrderId(productType);
          setOrder(null);
          if (!opts?.silent) setNotice("저장된 주문번호를 찾지 못해 새로 신청할 수 있게 했습니다.");
        } else if (!opts?.silent) {
          setError(data?.error || "주문 상태를 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
        }
      } catch {
        if (!opts?.silent) setError("서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
      } finally {
        if (!opts?.silent) setChecking(false);
      }
    },
    [productType],
  );

  // 모달을 열 때마다 저장된(상품별) 주문번호가 있으면 그 상태를 확인한다.
  useEffect(() => {
    if (!open) return;
    setError("");
    setNotice("");
    setCopied("");
    approvedNotifiedRef.current = "";
    // 제휴 전용 링크(?ref=pyeonhan24 · ?ref=pinda24 · ?ref=aipida)로 들어온 경우 할인코드를 미리 채우고 20% 할인 자동 적용 상태로 보여 준다.
    const affiliate = getActiveAffiliatePartner();
    if (affiliate) {
      const preview = previewAffiliatePricing(product.amount);
      setDiscountInput(affiliate.code);
      setDiscountState({
        status: "applied",
        code: affiliate.code,
        partner: affiliate.key,
        notice: affiliate.banner,
        message: affiliate.banner,
        originalAmount: preview.originalAmount,
        discountAmount: preview.discountAmount,
        finalAmount: preview.finalAmount,
      });
    } else {
      setDiscountInput("");
      setDiscountState({ status: "idle" });
    }
    const saved = getSavedOrderId(productType);
    if (saved) {
      setOrder({ id: saved, status: "pending", amount: product.amount, productType: product.type, productName: product.name });
      void refreshOrder(saved, { silent: true });
    } else {
      setOrder(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, productType, refreshOrder]);

  // 연락처를 적거나 할인코드를 바꾸면 서버에 물어 유효성(이미 사용한 연락처인지 포함)을 다시 확인한다.
  useEffect(() => {
    if (!open) return;
    const code = normalizeDiscountInput(discountInput);
    if (!code) return;
    if (!isContactValue(contact)) return;
    const timer = window.setTimeout(() => {
      void validateDiscount(code, contact.trim());
    }, 600);
    return () => window.clearTimeout(timer);
  }, [open, discountInput, contact, validateDiscount]);

  const handleDiscountInputChange = (value: string) => {
    setDiscountInput(value);
    const norm = normalizeDiscountInput(value);
    const currentCode = discountState.status === "applied" ? discountState.code || "" : "";
    if (norm !== currentCode) {
      setDiscountState(norm ? { status: "idle", code: norm } : { status: "idle" });
    }
  };

  const applyDiscountCode = async () => {
    const code = normalizeDiscountInput(discountInput);
    if (!code) return;
    await validateDiscount(code, contact.trim());
  };

  // 입금 확인 대기 중이면 10초마다 조용히 상태를 다시 확인한다(승인되면 자동 적용).
  const orderId = order?.id || "";
  const orderStatus = order?.status || "";
  useEffect(() => {
    if (!open || !orderId || orderStatus !== "pending") return;
    const timer = window.setInterval(() => {
      void refreshOrder(orderId, { silent: true });
    }, 10000);
    return () => window.clearInterval(timer);
  }, [open, orderId, orderStatus, refreshOrder]);

  // 화면 표시용 할인 금액 — 주문이 만들어졌으면 주문에 저장된 금액을, 아니면 서버 확인 결과를 쓴다.
  const applied = discountState.status === "applied";
  const previewPricing = previewAffiliatePricing(product.amount);
  const appliedAffiliate: AffiliateInfo | null =
    (discountState.partner ? AFFILIATE_PARTNERS[discountState.partner] : null) ||
    affiliateByCode(discountState.code) ||
    affiliateByCode(order?.discountCode);
  const appliedLabel = appliedAffiliate?.label || "제휴";
  const appliedBanner = discountState.notice || appliedAffiliate?.banner || "";
  const effectiveOriginal = applied ? discountState.originalAmount ?? previewPricing.originalAmount : product.amount;
  const effectiveDiscount = applied ? discountState.discountAmount ?? previewPricing.discountAmount : 0;
  const effectiveFinal = applied ? discountState.finalAmount ?? previewPricing.finalAmount : product.amount;
  const cardDiscounted = order ? (order.discountAmount ?? 0) > 0 : applied;
  const cardOriginal = order ? order.originalAmount ?? product.amount : effectiveOriginal;
  const cardDiscount = order ? order.discountAmount ?? 0 : effectiveDiscount;
  const cardFinal = order ? order.finalAmount ?? order.amount : effectiveFinal;
  const payableAmount = order ? order.amount : effectiveFinal;
  const payableText = formatWon(payableAmount);

  const submitOrder = async () => {
    if (creating) return;
    const n = name.trim();
    const c = contact.trim();
    if (n.length < 2) {
      setError("신청자 이름을 2자 이상 적어 주세요.");
      return;
    }
    if (!isContactValue(c)) {
      setError("연락처(휴대폰 번호) 또는 이메일을 정확히 적어 주세요. 예: 010-1234-5678");
      return;
    }
    setCreating(true);
    setError("");
    setNotice("");
    try {
      // 할인코드는 서버에서 한 번 더 확인한 뒤에만 보낸다. (이미 사용한 연락처·기간 만료면 정가로 진행)
      const typedCode = normalizeDiscountInput(discountInput);
      let discountCodeToSend = "";
      if (typedCode) {
        const check = await validateDiscount(typedCode, c);
        if (check?.valid) discountCodeToSend = typedCode;
      }
      const referralCodeToSend = getStoredAffiliatePartner()?.ref || "";
      const res = await fetch("/api/excel-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15000),
        // 금액은 서버가 상품 정가(calc 10,000 / excel 50,000)와 할인코드로 직접 계산한다.
        body: JSON.stringify({
          name: n,
          contact: c,
          estimateTitle: estimateTitle || "",
          productType,
          discountCode: discountCodeToSend,
          referralCode: referralCodeToSend,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        order?: ExcelOrderInfo;
        error?: string;
        discountApplied?: boolean;
        discountRejected?: { code?: string; reason?: string; message?: string };
      };
      if (!res.ok || !data?.ok || !data.order) {
        setError(data?.error || "주문을 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
        return;
      }
      saveOrderId(productType, data.order.id);
      approvedNotifiedRef.current = "";
      setOrder(data.order);
      const paidText = formatWon(data.order.amount);
      if ((data.order.discountAmount ?? 0) > 0) {
        const orderAffiliate = affiliateByCode(data.order.discountCode);
        if (orderAffiliate) markAffiliateUsedLocally(orderAffiliate.key);
        setDiscountState({
          status: "applied",
          code: data.order.discountCode || "",
          partner: orderAffiliate?.key,
          notice: orderAffiliate?.banner || "",
          message: orderAffiliate?.banner || "",
          originalAmount: data.order.originalAmount,
          discountAmount: data.order.discountAmount,
          finalAmount: data.order.finalAmount ?? data.order.amount,
        });
      } else if (data.discountRejected) {
        setDiscountState({
          status: "rejected",
          code: data.discountRejected.code || "",
          message: data.discountRejected.message,
        });
      }
      setNotice(
        data.discountRejected
          ? `${data.discountRejected.message} 할인 없이 정가 ${paidText}으로 주문이 접수되었습니다. 아래 계좌로 ${paidText}을 입금하신 뒤 [상태 조회]를 눌러 주세요.`
          : `주문이 접수되었습니다. 아래 계좌로 ${paidText}을 입금하신 뒤 [상태 조회]를 눌러 주세요. 승인되면 ${
              productType === "excel" ? "엑셀이 바로 내려받아집니다." : "맞춤 계산 이용권이 바로 적용됩니다."
            }`,
      );
    } catch {
      setError("서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
    } finally {
      setCreating(false);
    }
  };

  const startNewOrder = () => {
    clearSavedOrderId(productType);
    approvedNotifiedRef.current = "";
    setOrder(null);
    setNotice("");
    setError("");
    if (normalizeDiscountInput(discountInput) && isContactValue(contact)) {
      void validateDiscount(discountInput, contact.trim());
    }
  };

  const depositorBase = (order?.name || name).trim();
  const depositorName = depositorBase ? `${depositorBase}${product.depositorSuffix}` : "";
  const depositorDisplay = depositorName || `예: ${product.depositorExample}`;

  const approvedMessage =
    productType === "excel"
      ? "입금 확인이 완료되었습니다. 엑셀 파일(.xlsx)을 내려받습니다…"
      : "입금 확인이 완료되었습니다. 이제 추가 맞춤 계산·조건 변경 재계산·A4 인쇄/PDF를 이용할 수 있습니다.";
  const pendingMessage = `위 계좌로 ${payableText}을 입금하신 뒤 [상태 조회]를 눌러 주세요. 승인되면 ${
    productType === "excel" ? "엑셀이 바로 내려받아집니다." : "이용권이 바로 적용됩니다."
  }.`;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.96, y: 14 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, y: 14 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={product.modalTitle}
            data-product-type={productType}
            className="flex max-h-[93vh] w-full max-w-[540px] flex-col overflow-hidden rounded-2xl border border-[#D8CFC0] bg-[#E8E0D2] text-left text-[#1C1917] shadow-2xl"
          >
            {/* 헤더 */}
            <div className="flex items-center justify-between gap-3 border-b border-[#6E655D] bg-[#5F574F] px-4 py-3.5 sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#6E655D] bg-[#302B26] text-[#6EE7B7]">
                  <FileSpreadsheet size={20} />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-extrabold tracking-wider text-[#6EE7B7]">
                    {productType === "calc" ? "맞춤 계산 이용권 · 무통장 입금" : "유료 상품 · 무통장 입금"}
                  </p>
                  <h3 className="truncate text-sm font-extrabold text-[#FAF8F5] sm:text-base">
                    {product.modalTitle}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="닫기"
                className="flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded-xl p-2 text-[#E7E2D8] transition-colors hover:bg-[#6E655D] hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            {/* 본문 */}
            <div className="flex flex-col gap-3 overflow-y-auto p-4 sm:p-5">
              {/* 상품 · 금액 */}
              <div className="rounded-2xl border border-[#D8CFC0] bg-[#F7F4EC] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-[#6E655D]">상품</p>
                    <p className="mt-0.5 text-[13px] font-extrabold leading-snug text-[#1C1917]">
                      {product.name}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    {cardDiscounted ? (
                      <>
                        <p className="text-[11px] font-bold text-[#8A8378] line-through tabular-nums" data-testid="price-original">
                          {formatWon(cardOriginal)}
                        </p>
                        <p className="rounded-lg bg-[#059669] px-2.5 py-1 text-sm font-extrabold tabular-nums text-white" data-testid="price-final">
                          {formatWon(cardFinal)}
                        </p>
                      </>
                    ) : (
                      <p className="rounded-lg bg-[#059669] px-2.5 py-1 text-sm font-extrabold tabular-nums text-white" data-testid="price-final">
                        {formatWon(cardOriginal)}
                      </p>
                    )}
                  </div>
                </div>
                {cardDiscounted ? (
                  <div className="mt-2 rounded-xl border border-[#F59E0B]/50 bg-[#FEF3C7] px-3 py-2 text-[11px] leading-relaxed text-[#3F2B00]">
                    <p className="font-extrabold text-[#92400E]">
                      {appliedLabel} 전용 20% 할인 적용 · -{formatWon(cardDiscount)} ({formatWon(cardOriginal)} → {formatWon(cardFinal)})
                    </p>
                    <p className="mt-0.5 font-semibold">{appliedBanner}</p>
                  </div>
                ) : null}
                <p className="mt-2 text-[11px] font-medium leading-relaxed text-[#5F574F]">
                  {product.description}
                </p>
              </div>

              {/* 할인코드 입력 — 전용 링크 없이 들어와도 PYEONHAN24 · PINDA24 · AIPIDA24 를 직접 입력해 20% 할인 */}
              <div className="rounded-2xl border border-[#D8CFC0] bg-[#F7F4EC] p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-[#6E655D]">할인코드</p>
                  {discountState.status === "applied" ? (
                    <span className="rounded-md border border-[#059669]/40 bg-[#D1FAE5] px-2 py-0.5 text-[10.5px] font-extrabold text-[#064E3B]">
                      20% 할인 적용 중
                    </span>
                  ) : null}
                </div>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="text"
                    value={discountInput}
                    onChange={(e) => handleDiscountInputChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void applyDiscountCode();
                      }
                    }}
                    placeholder="할인코드 입력 (예: PINDA24)"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    aria-label="할인코드 입력"
                    data-testid="discount-code-input"
                    className="min-h-[44px] w-full min-w-0 flex-1 rounded-xl border border-[#D8CFC0] bg-white px-3 py-2 text-[13px] font-semibold text-[#1C1917] outline-none focus:border-[#059669]"
                  />
                  <button
                    type="button"
                    onClick={() => void applyDiscountCode()}
                    disabled={discountState.status === "checking" || !normalizeDiscountInput(discountInput)}
                    data-testid="discount-code-apply"
                    className="min-h-[44px] shrink-0 cursor-pointer rounded-xl border border-[#059669]/50 bg-[#D1FAE5] px-3.5 text-[12.5px] font-extrabold text-[#064E3B] transition-colors hover:bg-[#A7F3D0] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {discountState.status === "checking" ? "확인 중…" : "적용"}
                  </button>
                </div>
                <p className="mt-1.5 text-[10.5px] font-medium leading-relaxed text-[#5F574F]">
                  할인코드 <strong className="text-[#1C1917]">PYEONHAN24</strong>(편한24) · <strong className="text-[#1C1917]">PINDA24</strong>(핀다구독) · <strong className="text-[#1C1917]">AIPIDA24</strong>(AIPida) — 첫 결제 통틀어 1회 20% 할인 (맞춤 계산 8,000원 · 엑셀 40,000원) · 2027.03.31 23:59까지
                </p>
                {discountState.status === "applied" ? (
                  <p className="mt-1.5 rounded-xl bg-[#E0F2E9] px-3 py-2 text-[11px] font-bold leading-relaxed text-[#064E3B]" data-testid="discount-applied-note">
                    {appliedBanner}
                  </p>
                ) : null}
                {discountState.status === "rejected" && discountState.message ? (
                  <p className="mt-1.5 rounded-xl bg-[#FFF7E6] px-3 py-2 text-[11px] font-semibold leading-relaxed text-[#8A5A00]" data-testid="discount-error-note">
                    {discountState.message} 할인 없이 정가로 신청하실 수 있습니다.
                  </p>
                ) : null}
              </div>

              {/* 입금 계좌 */}
              <div className="rounded-2xl border border-[#6E655D] bg-[#5F574F] p-4 text-[#FAF8F5]">
                <p className="text-[11px] font-extrabold text-[#6EE7B7]">입금 계좌</p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[13px] font-bold sm:text-sm">
                    {BANK_NAME}{" "}
                    <span className="tabular-nums tracking-tight text-[#6EE7B7]">
                      {BANK_ACCOUNT}
                    </span>
                    <span className="ml-1.5 text-[11px] font-semibold text-[#E7E2D8]">
                      예금주 {ACCOUNT_HOLDER}
                    </span>
                  </p>
                  <button
                    type="button"
                    onClick={() => void copyText(BANK_ACCOUNT, "account")}
                    className="flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#6E655D] bg-[#302B26] px-3 py-1.5 text-[11.5px] font-extrabold text-[#FAF8F5] transition-colors hover:bg-[#3D3630]"
                  >
                    {copied === "account" ? (
                      <Check size={13} className="text-[#6EE7B7]" />
                    ) : (
                      <Copy size={13} />
                    )}
                    <span>{copied === "account" ? "복사 완료!" : "계좌번호 복사"}</span>
                  </button>
                </div>

                <div className="mt-3 rounded-xl border border-[#6E655D] bg-[#4A433D] p-3">
                  <p className="text-[11px] font-medium leading-relaxed text-[#E7E2D8]">
                    입금자명은 신청자 이름 뒤에{" "}
                    <strong className="text-white">{product.depositorSuffix}</strong>을 붙여 주세요.{" "}
                    <span className="text-[#C9C2B6]">예: {product.depositorExample}</span>
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12.5px] font-extrabold text-[#6EE7B7]">
                      {depositorDisplay}
                    </span>
                    <button
                      type="button"
                      disabled={!depositorName}
                      onClick={() => void copyText(depositorName, "depositor")}
                      className="flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#6E655D] bg-[#302B26] px-3 py-1.5 text-[11px] font-extrabold text-[#FAF8F5] transition-colors hover:bg-[#3D3630] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {copied === "depositor" ? (
                        <Check size={13} className="text-[#6EE7B7]" />
                      ) : (
                        <Copy size={13} />
                      )}
                      <span>{copied === "depositor" ? "복사 완료!" : "입금자명 복사"}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* 주문 신청 / 내 주문 상태 */}
              {order ? (
                <div className="rounded-2xl border border-[#D8CFC0] bg-[#F7F4EC] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-bold text-[#6E655D]">내 주문번호</p>
                      <div className="mt-0.5 flex items-center gap-2">
                        <span className="text-[17px] font-black tracking-wide tabular-nums text-[#064E3B]">
                          {order.id}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyText(order.id, "order")}
                          className="flex min-h-[32px] cursor-pointer items-center justify-center gap-1 rounded-lg border border-[#D8CFC0] bg-white px-2 py-1 text-[10.5px] font-extrabold text-[#3F3A33] hover:bg-[#EFE9DC]"
                        >
                          {copied === "order" ? (
                            <Check size={12} className="text-[#059669]" />
                          ) : (
                            <Copy size={12} />
                          )}
                          <span>{copied === "order" ? "복사됨" : "주문번호 복사"}</span>
                        </button>
                      </div>
                    </div>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-extrabold ${statusTone(order.status)}`}
                    >
                      {STATUS_LABEL[order.status]}
                    </span>
                  </div>
                  {cardDiscounted ? (
                    <p
                      className="mt-1.5 rounded-lg bg-[#FEF3C7] px-2.5 py-1.5 text-[11.5px] font-extrabold leading-relaxed text-[#92400E]"
                      data-testid="order-discount-breakdown"
                    >
                      정가 {formatWon(cardOriginal)} → 결제 {formatWon(cardFinal)} · {appliedLabel} 20% 할인 -{formatWon(cardDiscount)}
                    </p>
                  ) : null}
                  <p className="mt-1.5 text-[11px] font-medium leading-relaxed text-[#5F574F]">
                    {order.status === "approved"
                      ? approvedMessage
                      : order.status === "rejected"
                        ? "취소된 주문입니다. [새로 신청하기]로 다시 주문해 주세요."
                        : pendingMessage}
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {order.status !== "approved" && (
                      <button
                        type="button"
                        onClick={() => void refreshOrder(order.id)}
                        disabled={checking}
                        className="flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-none bg-[#5F574F] px-4 py-2.5 text-[12.5px] font-extrabold text-[#FAF8F5] shadow-sm transition-colors hover:bg-[#4A433D] disabled:opacity-60"
                      >
                        {checking ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <RefreshCw size={15} />
                        )}
                        <span>{checking ? "확인 중…" : "상태 조회"}</span>
                      </button>
                    )}
                    {(order.status === "rejected" || order.status === "pending") && (
                      <button
                        type="button"
                        onClick={startNewOrder}
                        className="min-h-[44px] cursor-pointer rounded-xl border border-[#D8CFC0] bg-white px-4 py-2.5 text-[12.5px] font-bold text-[#5F574F] hover:bg-[#EFE9DC]"
                      >
                        새로 신청하기
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-[#D8CFC0] bg-[#F7F4EC] p-4">
                  <p className="text-[12px] font-extrabold text-[#1C1917]">
                    주문 신청 — 주문번호 받고 입금하기
                  </p>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="신청자 이름 (예: 김영란)"
                      className="min-h-[44px] w-full rounded-xl border border-[#D8CFC0] bg-white px-3 py-2 text-[13px] font-semibold text-[#1C1917] outline-none focus:border-[#059669]"
                    />
                    <input
                      type="text"
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      placeholder="연락처 또는 이메일"
                      className="min-h-[44px] w-full rounded-xl border border-[#D8CFC0] bg-white px-3 py-2 text-[13px] font-semibold text-[#1C1917] outline-none focus:border-[#059669]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void submitOrder()}
                    disabled={creating}
                    className="mt-2.5 flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-none bg-[#059669] px-4 py-3 text-[13px] font-extrabold text-white shadow-sm transition-colors hover:bg-[#047857] disabled:opacity-60"
                  >
                    {creating ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <FileSpreadsheet size={16} />
                    )}
                    <span>
                      {creating
                        ? "주문 접수 중…"
                        : applied && !order
                          ? `신청 및 입금 계좌 확인 · ${payableText}`
                          : "신청 및 입금 계좌 확인"}
                    </span>
                  </button>
                  <p className="mt-2 text-[10.5px] leading-relaxed text-[#6E655D]">
                    신청하면 주문번호가 발급됩니다. 입금 확인(승인) 후 같은 주문번호로{" "}
                    {productType === "excel" ? "엑셀을 내려받을 수 있습니다." : "맞춤 계산 이용권을 사용할 수 있습니다."}
                  </p>
                </div>
              )}

              {notice ? (
                <p className="rounded-xl bg-[#E0F2E9] px-3 py-2.5 text-[11.5px] font-bold leading-relaxed text-[#064E3B]">
                  {notice}
                </p>
              ) : null}
              {error ? (
                <p className="rounded-xl bg-[#FDECEC] px-3 py-2.5 text-[11.5px] font-semibold leading-relaxed text-[#B3261E]">
                  {error}
                </p>
              ) : null}

              {/* 참고용 · 면책 고지 (맞춤 계산 · 엑셀 공통) */}
              <p className="rounded-xl border border-[#D8CFC0] bg-[#EFE9DC] px-3 py-2.5 text-[10.5px] font-medium leading-relaxed break-keep text-[#5F574F]">
                {ESTIMATE_DISCLAIMER}
              </p>
            </div>

            {/* 하단 문의 */}
            <div className="flex flex-col gap-2 border-t border-[#D8CFC0] bg-[#EFE9DC] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <a
                href={`sms:${CONTACT_PHONE.replace(/[^0-9]/g, "")}`}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#059669]/40 bg-[#F7F4EC] px-3 text-[12px] font-extrabold text-[#064E3B] hover:bg-[#D1FAE5]"
              >
                💬 오주소프트 문자 문의 · 1811-1992 / {CONTACT_PHONE}
              </a>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] cursor-pointer rounded-xl border border-[#D8CFC0] bg-white px-4 text-[12px] font-bold text-[#3F3A33] hover:bg-[#F7F4EC]"
              >
                닫기
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
