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

export type ExcelOrderInfo = {
  id: string;
  status: "pending" | "approved" | "rejected";
  amount: number;
  productType?: OrderProductType;
  productName?: string;
  name?: string;
  createdAt?: string;
  updatedAt?: string;
  approvedAt?: string;
  rejectedAt?: string;
};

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
  const priceText = formatWon(product.amount);

  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [order, setOrder] = useState<ExcelOrderInfo | null>(null);
  const [creating, setCreating] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  /** 마지막으로 복사한 항목: account | depositor | order */
  const [copied, setCopied] = useState("");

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
    const saved = getSavedOrderId(productType);
    if (saved) {
      setOrder({ id: saved, status: "pending", amount: product.amount, productType: product.type, productName: product.name });
      void refreshOrder(saved, { silent: true });
    } else {
      setOrder(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, productType, refreshOrder]);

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
      const res = await fetch("/api/excel-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15000),
        // 금액은 서버가 productType(calc 10,000 / excel 50,000)으로 고정한다.
        body: JSON.stringify({ name: n, contact: c, estimateTitle: estimateTitle || "", productType }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        order?: ExcelOrderInfo;
        error?: string;
      };
      if (!res.ok || !data?.ok || !data.order) {
        setError(data?.error || "주문을 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
        return;
      }
      saveOrderId(productType, data.order.id);
      approvedNotifiedRef.current = "";
      setOrder(data.order);
      setNotice(
        `주문이 접수되었습니다. 아래 계좌로 ${priceText}을 입금하신 뒤 [상태 조회]를 눌러 주세요. 승인되면 ${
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
  };

  const depositorBase = (order?.name || name).trim();
  const depositorName = depositorBase ? `${depositorBase}${product.depositorSuffix}` : "";
  const depositorDisplay = depositorName || `예: ${product.depositorExample}`;

  const approvedMessage =
    productType === "excel"
      ? "입금 확인이 완료되었습니다. 엑셀 파일(.xlsx)을 내려받습니다…"
      : "입금 확인이 완료되었습니다. 이제 추가 맞춤 계산·조건 변경 재계산·A4 인쇄/PDF를 이용할 수 있습니다.";
  const pendingMessage = `위 계좌로 ${priceText}을 입금하신 뒤 [상태 조회]를 눌러 주세요. 승인되면 ${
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
                  <p className="shrink-0 rounded-lg bg-[#059669] px-2.5 py-1 text-sm font-extrabold tabular-nums text-white">
                    {priceText}
                  </p>
                </div>
                <p className="mt-2 text-[11px] font-medium leading-relaxed text-[#5F574F]">
                  {product.description}
                </p>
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
                    <span>{creating ? "주문 접수 중…" : "신청 및 입금 계좌 확인"}</span>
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
