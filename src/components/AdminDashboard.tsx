import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BID_FLOOR_RATE,
  RECOMMEND_DISCLAIMER,
  autoFillNote,
  floorReferencePrice,
  recommendSmsBody,
  recommendSmsHref,
} from "@/recommend";

/**
 * 사장님 전용 방문·활동 통계 화면 (#admin)
 *
 * - 주소 끝에 #admin 을 붙여 들어오면 이 화면이 뜹니다. (일반 방문자는 볼 수 없음)
 * - 서버가 process.env.ADMIN_PASSWORD 로 확인하고, 맞으면 12시간짜리 쿠키를 줍니다.
 * - 비밀번호는 화면·메모리 어디에도 저장하지 않습니다.
 */

export type AdminDashboardProps = {
  siteTitle: string;
  siteSubtitle?: string;
  accent?: string; // 예: "#059669"
  eventLabels?: Record<string, string>;
};

type SplitTotals = { visitors: number; hits: number };
type DayRow = {
  date: string;
  visitors: number;
  hits: number;
  events: Record<string, number>;
  /** 손님 유입경로(방문 1회 기준). 예: { naver: 3, instagram: 1, direct: 5 } */
  sources?: Record<string, number>;
  /** 분리 집계가 있는 날인지(없으면 분리 전 '기존 합산') */
  split?: boolean;
  customer?: SplitTotals;
  internal?: SplitTotals;
  admin?: SplitTotals;
  auto?: SplitTotals;
};
type BiddingApplication = {
  id: string;
  createdAt: string;
  updatedAt: string;
  company: string;
  bizNo: string;
  manager: string;
  contact: string;
  license: string;
  noticeName: string;
  noticeNo: string;
  memo: string;
  status: string;
  adminMemo: string;
  feeTotal: number;
  depositAmount: number;
  balanceAmount: number;
  /** 계산 기준 공고 추정가격(원). 0이면 금액 정보 없음 */
  estimatedPrice?: number;
  /** 약정금·계약금 5%(소멸성·환불 불가)·잔금 95% */
  feeAmount?: number;
  contract5?: number;
  balance95?: number;
  deposit10?: number;
  balance90?: number;
  contractAgreedAt?: string;
  contractVersion?: string;
  signerName?: string;
  signatureDataUrl?: string;
  settleStatus: string;
  depositConfirmedAt: string;
  depositDeclaredAt?: string;
  depositDeclaredAmount?: number;
  depositDeclaredName?: string;
  autoUnlockedAt?: string;
  unlockRevokedAt?: string;
  refundedAt: string;
  settledAt: string;
  blockedAt: string;
  /** 사장님이 입력한 추천 예상가(원). 0이면 미입력 */
  recommendedPrice?: number;
  /** 추천 예상가 분석 메모 */
  recommendedNote?: string;
  /** 추천 예상가 마지막 저장 시각 */
  recommendedUpdatedAt?: string;
};

type BlockedCompany = {
  id: string;
  company: string;
  bizNo: string;
  reason: string;
  blockedAt: string;
  applicationId: string;
  noticeName: string;
};

/** 유료 주문 — 맞춤 계산 이용권(10,000원 · calc) / 엑셀(.xlsx · 14시트) 다운로드(50,000원 · excel) */
type ExcelOrder = {
  id: string;
  createdAt: string;
  updatedAt: string;
  name: string;
  contact: string;
  estimateTitle: string;
  productType?: "calc" | "excel";
  productName?: string;
  amount: number;
  /** 편한24 제휴 — 할인 전 정가·할인액·최종 결제액·할인코드·유입코드·소개 수수료 */
  originalAmount?: number;
  discountAmount?: number;
  finalAmount?: number;
  discountCode?: string;
  referralCode?: string;
  commissionAmount?: number;
  status: string;
  approvedAt: string;
  rejectedAt: string;
  rejectReason: string;
  downloadCount: number;
  lastDownloadedAt: string;
};

const excelStatusLabel = (status: string) => {
  switch (status) {
    case "approved":
      return "입금 확인 · 승인 완료";
    case "rejected":
      return "취소";
    default:
      return "입금 확인 대기";
  }
};

const excelStatusTone = (status: string) => {
  switch (status) {
    case "approved":
      return "border-[#059669]/40 bg-[#D1FAE5] text-[#064E3B]";
    case "rejected":
      return "border-[#BE123C]/40 bg-[#FECDD3] text-[#9F1239]";
    default:
      return "border-[#D97706]/40 bg-[#FEF3C7] text-[#92400E]";
  }
};

const won = (value: number | undefined) =>
  typeof value === "number" ? value.toLocaleString("ko-KR") : "-";

/** 사업자등록번호를 123-45-67890 모양으로 */
const showBizNo = (value: string) => {
  const digits = String(value || "").replace(/[^0-9]/g, "");
  if (digits.length !== 10) return value || "-";
  return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
};

const settleTone = (status: string) => {
  switch (status) {
    case "계약금 5% 확인":
      return "border-[#059669]/40 bg-[#D1FAE5] text-[#064E3B]";
    case "미낙찰 · 계약금 환불 불가 종료":
      return "border-[#2563EB]/30 bg-[#DBEAFE] text-[#1E3A8A]";
    case "낙찰 · 잔금 95% 완납":
      return "border-[#7C3AED]/30 bg-[#EDE9FE] text-[#4C1D95]";
    case "95% 미납 · 차단":
      return "border-[#BE123C]/40 bg-[#FECDD3] text-[#9F1239]";
    default:
      return "border-[#D8CFC0] bg-[#F3EEE3] text-[#5B554C]";
  }
};

type BidResult = {
  ok?: boolean;
  status?: "won" | "lost" | "no-result" | "need-approval" | "no-key" | "error";
  message?: string;
  detail?: string;
  winner?: {
    company: string;
    bizNo: string;
    amount: number;
    rank: string;
    openedAt: string;
    rate?: string;
    name?: string;
  } | null;
  entries?: Array<{ company: string; bizNo: string; amount: number; rank: string; openedAt: string }>;
  searched?: { windows?: number; pages?: number };
  links?: Array<{ label: string; url: string }>;
};

const resultTone = (status: string | undefined) => {
  switch (status) {
    case "won":
      return "border-[#059669]/40 bg-[#D1FAE5] text-[#064E3B]";
    case "lost":
      return "border-[#F59E0B]/45 bg-[#FEF3C7] text-[#92400E]";
    case "no-result":
      return "border-[#D8CFC0] bg-[#F3EEE3] text-[#5B554C]";
    default:
      return "border-[#BE123C]/35 bg-[#FEE2E2] text-[#9F1239]";
  }
};

/** 입찰 참여금 정산 원클릭 버튼 */
const SETTLE_ACTIONS: Array<{ label: string; value: string; danger?: boolean }> = [
  { label: "계약금 5% 확인", value: "계약금 5% 확인" },
  { label: "미낙찰 · 계약금 환불 불가 종료", value: "미낙찰 · 계약금 환불 불가 종료" },
  { label: "낙찰 · 잔금 95% 완납", value: "낙찰 · 잔금 95% 완납" },
  { label: "95% 미납 · 업체 차단", value: "95% 미납 · 차단", danger: true },
];
type Stats = {
  ok: boolean;
  site: string;
  serverTimeKst: string;
  today: DayRow;
  yesterday: DayRow;
  last7: { visitors: number; hits: number };
  last30: { visitors: number; hits: number };
  allTime: { visitors: number; hits: number; firstRecordDate: string };
  /** 순수 외부 고객 */
  customer: { today: SplitTotals; yesterday: SplitTotals; last7: SplitTotals; last30: SplitTotals; allTime: SplitTotals };
  /** 관리자·점검(사람) + 자동 점검·봇 */
  internal: {
    today: SplitTotals;
    yesterday: SplitTotals;
    last7: SplitTotals;
    last30: SplitTotals;
    allTime: SplitTotals;
    auto: { today: SplitTotals; yesterday: SplitTotals; last7: SplitTotals; last30: SplitTotals };
  };
  /** 분리 이전 날짜의 합산 기록 */
  legacy: { visitors: number; hits: number; days: number };
  /** 손님 유입경로(방문 1회 기준) — 2026-12-24부터 기록 */
  sources?: {
    today: Record<string, number>;
    yesterday: Record<string, number>;
    last7: Record<string, number>;
    last30: Record<string, number>;
  };
  /** 오늘 순수 외부 고객 중 첫 방문 신규 고객 수 */
  todayNewVisitors?: number;
  /** 어제 순수 외부 고객 중 첫 방문 신규 고객 수 (판별 기록이 없는 날은 null) */
  yesterdayNewVisitors?: number | null;
  /** 날짜 무관 방문자 해시로 첫 방문을 세기 시작한 시각(ISO) */
  newVisitorTrackingStartedAt?: string | null;
  splitStartedAt: string | null;
  deviceMarked: boolean;
  days: DayRow[];
  eventTotals: Record<string, number>;
  internalEventTotals: Record<string, number>;
  note: string;
};

const n = (v: number | undefined) => (typeof v === "number" ? v.toLocaleString("ko-KR") : "-");

/** 유입경로 짧은 이름 → 화면에 보여 줄 이름 */
const SOURCE_LABELS: Record<string, string> = {
  direct: "직접 방문(주소·북마크)",
  naver: "네이버",
  instagram: "인스타그램",
  threads: "스레드",
  youtube: "유튜브",
  google: "구글",
  tiktok: "틱톡",
  daum: "다음",
  kakao: "카카오",
  facebook: "페이스북",
  x: "X(트위터)",
  band: "밴드",
  bing: "빙",
  tistory: "티스토리",
  coupang: "쿠팡",
  disquiet: "디스콰이엇",
  saaskr: "saaskr",
  other: "기타",
};
const sourceLabel = (key: string) =>
  SOURCE_LABELS[key] || (key.startsWith("site:") ? key.slice(5) : key);

/** 유입경로 합계를 많은 순서로 정렬한 목록 */
const sortedSources = (record: Record<string, number> | undefined) =>
  Object.entries(record || {})
    .filter(([, count]) => Number(count) > 0)
    .sort((a, b) => Number(b[1]) - Number(a[1]));

/** GET /api/admin/usage — 실시간 서버 메모리(RAM)·트래픽(대역폭) 사용량 */
type ServerUsage = {
  ok: boolean;
  site: string;
  serverTime: string;
  memory: {
    rssMB: number;
    heapUsedMB: number;
    heapTotalMB: number;
    limitMB: number;
    usedPercent: number;
    heapPercent: number;
    uptimeSeconds: number;
  };
  traffic: {
    todayKey: string;
    monthKey: string;
    todayBytes: number;
    todayMB: number;
    monthBytes: number;
    monthMB: number;
    monthGB: number;
    limitMB: number;
    limitGB: number;
    usedPercent: number;
    trackingStartedAt: string;
    monthTrackingStartedAt?: string | null;
    lastSyncAt?: string | null;
    storageEnabled?: boolean;
  };
};

const formatUsageMB = (mb: number): string => {
  if (!Number.isFinite(mb)) return "-";
  if (mb >= 100) return Math.round(mb).toLocaleString("ko-KR");
  return (Math.round(mb * 10) / 10).toLocaleString("ko-KR");
};

/** 전송 바이트를 MB로 표시 — 1MB 미만도 0으로 뭉개지지 않게 소수 둘째 자리까지 보여 줍니다. */
const formatTrafficMB = (bytes: number): string => {
  const mb = bytes / (1024 * 1024);
  if (!Number.isFinite(mb) || mb <= 0) return "0";
  if (mb < 1) return mb.toFixed(2);
  if (mb < 100) return (Math.round(mb * 10) / 10).toLocaleString("ko-KR");
  return Math.round(mb).toLocaleString("ko-KR");
};

const formatUptime = (seconds: number): string => {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}시간 ${m}분`;
  if (m > 0) return `${m}분 ${s % 60}초`;
  return `${s}초`;
};

const formatKstDateTime = (iso?: string | null): string => {
  if (!iso) return "-";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "-";
  return new Date(t).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const usageBarClass = (pct: number): string => {
  if (pct >= 85) return "bg-red-500";
  if (pct >= 60) return "bg-amber-500";
  return "bg-emerald-500";
};

/** 영어 기능 이름이 그대로 노출되지 않도록, 모르는 이름도 한국어로 풀어 씁니다. */
const EVENT_TOKENS: Record<string, string> = {
  bidding: "입찰",
  bid: "입찰",
  lookup: "조회",
  search: "검색",
  recommend: "추천",
  save: "저장",
  saved: "저장",
  estimate: "견적",
  run: "산출",
  quote: "견적",
  calc: "계산",
  excel: "엑셀",
  download: "다운로드",
  pdf: "PDF",
  print: "인쇄",
  blueprint: "도면",
  drawing: "도면",
  convert: "변환",
  avatar: "아바타",
  briefing: "브리핑",
  youtube: "유튜브",
  video: "영상",
  apply: "신청",
  application: "신청",
  popup: "팝업",
  open: "열림",
  cta: "버튼 클릭",
  click: "클릭",
  link: "바로가기",
  enter: "시작하기",
  register: "등록",
  premium: "프리미엄",
  ai: "AI",
  home: "홈",
  dashboard: "대시보드",
  view: "보기",
  result: "결과",
  event: "이벤트",
  track: "추적",
  "3d": "3D",
};

const labelForEvent = (key: string, map: Record<string, string>): string => {
  if (map[key]) return map[key];
  const words = key
    .split(/[_:]/)
    .filter(Boolean)
    .map((part) => EVENT_TOKENS[part] || (/^[가-힣]/.test(part) ? part : ""))
    .filter(Boolean);
  return words.length > 0 ? words.join(" ") : "기타 기능";
};

const dateLabel = (iso: string) => {
  const [, m, d] = iso.split("-");
  return `${Number(m)}월 ${Number(d)}일`;
};

const weekday = (iso: string) => {
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  // 날짜 키(YYYY-MM-DD)의 요일 — UTC 자정으로 읽어 하루 밀리지 않게 합니다.
  const dt = new Date(`${iso}T00:00:00Z`);
  return days[dt.getUTCDay()] ?? "";
};

export default function AdminDashboard({
  siteTitle,
  siteSubtitle,
  accent = "#059669",
  eventLabels = {},
}: AdminDashboardProps) {
  const [phase, setPhase] = useState<"checking" | "login" | "stats">("checking");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [configured, setConfigured] = useState(true);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loadedAt, setLoadedAt] = useState("");
  /** 실시간 서버 메모리·트래픽 사용량 (#admin 카드) */
  const [usage, setUsage] = useState<ServerUsage | null>(null);
  const [usageError, setUsageError] = useState("");
  const [apps, setApps] = useState<BiddingApplication[]>([]);
  const [appStatuses, setAppStatuses] = useState<string[]>([]);
  const [blocks, setBlocks] = useState<BlockedCompany[]>([]);
  const [appsStorageError, setAppsStorageError] = useState("");
  /** 서버가 막 켜졌을 때 목록이 잠시 비어 보이면 한 번 더 받아 온다. */
  const appsRetryRef = useRef(0);
  const [appsError, setAppsError] = useState("");
  const [appsBusyId, setAppsBusyId] = useState("");
  /** 유료 주문(맞춤 계산 10,000원 · 엑셀 50,000원) */
  const [excelOrders, setExcelOrders] = useState<ExcelOrder[]>([]);
  const [excelOrdersError, setExcelOrdersError] = useState("");
  const [excelStorageError, setExcelStorageError] = useState("");
  const [excelBusyId, setExcelBusyId] = useState("");
  const [memoDrafts, setMemoDrafts] = useState<Record<string, string>>({});
  /** 추천 예상가·분석 메모 입력 중인 값(저장 전) */
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  /** 추천 예상가 저장 중인 신청 id */
  const [recBusyId, setRecBusyId] = useState("");
  const [blockDraft, setBlockDraft] = useState({ company: "", bizNo: "", reason: "" });
  const [blockBusy, setBlockBusy] = useState("");
  const [results, setResults] = useState<Record<string, BidResult>>({});
  const [resultBusy, setResultBusy] = useState("");
  /** 이 브라우저가 '관리자·점검'으로 표시돼 있는지 */
  const [deviceInternal, setDeviceInternal] = useState(false);
  const [deviceBusy, setDeviceBusy] = useState(false);

  const loadApps = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/bidding-applications", {
        credentials: "same-origin",
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 401) {
        setPhase("login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        items?: BiddingApplication[];
        statuses?: string[];
        blocks?: BlockedCompany[];
        storage?: { enabled?: boolean; state?: string; lastError?: string | null };
      };
      if (data?.ok) {
        setApps(Array.isArray(data.items) ? data.items : []);
        setAppStatuses(Array.isArray(data.statuses) ? data.statuses : []);
        setBlocks(Array.isArray(data.blocks) ? data.blocks : []);
        setAppsStorageError(data.storage?.state === "error" ? data.storage.lastError || "연결 오류" : "");
        setAppsError("");
        const itemCount = Array.isArray(data.items) ? data.items.length : 0;
        const blockCount = Array.isArray(data.blocks) ? data.blocks.length : 0;
        if (itemCount === 0 && blockCount === 0 && appsRetryRef.current < 2) {
          appsRetryRef.current += 1;
          window.setTimeout(() => void loadApps(), 2500);
        } else if (itemCount > 0 || blockCount > 0) {
          appsRetryRef.current = 0;
        }
      }
    } catch {
      setAppsError("신청 내역을 불러오지 못했습니다.");
    }
  }, []);

  const loadExcelOrders = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/excel-orders", {
        credentials: "same-origin",
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 401) {
        setPhase("login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        items?: ExcelOrder[];
        storage?: { enabled?: boolean; state?: string; lastError?: string | null };
      };
      if (data?.ok) {
        setExcelOrders(Array.isArray(data.items) ? data.items : []);
        setExcelStorageError(data.storage?.state === "error" ? data.storage.lastError || "연결 오류" : "");
        setExcelOrdersError("");
      }
    } catch {
      setExcelOrdersError("엑셀 주문 내역을 불러오지 못했습니다.");
    }
  }, []);

  const loadUsage = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/usage", { credentials: "same-origin", cache: "no-store" });
      if (res.status === 401) {
        setPhase("login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as ServerUsage;
      if (data?.ok) {
        setUsage(data);
        setUsageError("");
      } else {
        setUsageError("사용량을 불러오지 못했습니다.");
      }
    } catch {
      setUsageError("사용량을 불러오지 못했습니다.");
    }
  }, []);

  const loadStats = useCallback(async () => {
    const res = await fetch("/api/admin/stats", { credentials: "same-origin", cache: "no-store" });
    if (res.status === 401) {
      setPhase("login");
      return;
    }
    const raw = (await res.json()) as Stats & { customer?: Stats["customer"] };
    if (raw?.ok) {
      // 예전 서버 응답(분리 값 없음)이 와도 화면이 깨지지 않게 채워 준다.
      const zero: SplitTotals = { visitors: 0, hits: 0 };
      const data: Stats = {
        ...raw,
        customer: raw.customer || {
          today: zero,
          yesterday: zero,
          last7: zero,
          last30: zero,
          allTime: zero,
        },
        internal: raw.internal || {
          today: zero,
          yesterday: zero,
          last7: zero,
          last30: zero,
          allTime: zero,
          auto: { today: zero, yesterday: zero, last7: zero, last30: zero },
        },
        legacy: raw.legacy || { visitors: 0, hits: 0, days: 0 },
        sources: raw.sources || { today: {}, yesterday: {}, last7: {}, last30: {} },
        splitStartedAt: raw.splitStartedAt || null,
        deviceMarked: Boolean(raw.deviceMarked),
        internalEventTotals: raw.internalEventTotals || {},
      };
      setStats(data);
      setDeviceInternal(Boolean(data.deviceMarked));
      setPhase("stats");
      setLoadedAt(new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }));
      void loadUsage();
    }
  }, [loadUsage]);

  /** #admin을 연 브라우저는 기본으로 '관리자·점검'으로 표시해 고객 숫자에서 뺍니다. */
  useEffect(() => {
    let off = false;
    try {
      off = window.localStorage.getItem("admin_device_off") === "1";
    } catch {
      off = false;
    }
    void (async () => {
      try {
        const res = await fetch("/api/admin/device", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ internal: !off }),
        });
        const data = (await res.json().catch(() => ({}))) as { internal?: boolean };
        setDeviceInternal(Boolean(data?.internal));
      } catch {
        /* 표시 실패는 통계에만 영향 — 화면은 그대로 쓴다 */
      }
    })();
  }, []);

  const toggleDevice = async () => {
    if (deviceBusy) return;
    const next = !deviceInternal;
    setDeviceBusy(true);
    try {
      const res = await fetch("/api/admin/device", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ internal: next }),
      });
      const data = (await res.json().catch(() => ({}))) as { internal?: boolean };
      if (res.ok) {
        setDeviceInternal(Boolean(data?.internal));
        try {
          window.localStorage.setItem("admin_device_off", next ? "0" : "1");
        } catch {
          /* ignore */
        }
        await loadStats();
      }
    } catch {
      /* ignore */
    } finally {
      setDeviceBusy(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/whoami", { credentials: "same-origin", cache: "no-store" });
        const data = await res.json();
        if (cancelled) return;
        if (data?.authenticated) {
          await loadStats();
        } else {
          setPhase("login");
        }
      } catch {
        if (!cancelled) setPhase("login");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadStats]);

  useEffect(() => {
    if (phase !== "stats") return;
    void loadApps();
    void loadExcelOrders();
    const timer = window.setInterval(() => {
      loadStats().catch(() => {});
      loadApps().catch(() => {});
      loadExcelOrders().catch(() => {});
      loadUsage().catch(() => {});
    }, 60000);
    return () => window.clearInterval(timer);
  }, [phase, loadStats, loadApps, loadExcelOrders, loadUsage]);

  const login = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        setPassword("");
        setConfigured(true);
        await loadStats();
      } else {
        setError(data?.error || "비밀번호가 맞지 않습니다.");
        if (res.status === 503) setConfigured(false);
      }
    } catch {
      setError("서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    try {
      await fetch("/api/admin/logout", { method: "POST", credentials: "same-origin" });
    } catch {
      /* ignore */
    }
    setStats(null);
    setPhase("login");
  };

  const patchApp = async (
    app: BiddingApplication,
    patch: {
      status?: string;
      adminMemo?: string;
      settleStatus?: string;
      reason?: string;
      recommendedPrice?: number;
      recommendedNote?: string;
      revokeUnlock?: boolean;
    },
  ): Promise<boolean> => {
    if (appsBusyId) return false;
    setAppsBusyId(app.id);
    setAppsError("");
    try {
      const res = await fetch(`/api/admin/bidding-applications/${encodeURIComponent(app.id)}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify(patch),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        item?: BiddingApplication;
        blocks?: BlockedCompany[];
        error?: string;
      };
      if (!res.ok || !data?.ok || !data.item) {
        setAppsError(data?.error || "저장하지 못했습니다.");
        return false;
      }
      const saved = data.item;
      setApps((prev) => prev.map((row) => (row.id === saved.id ? saved : row)));
      if (Array.isArray(data.blocks)) setBlocks(data.blocks);
      return true;
    } catch {
      setAppsError("서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      return false;
    } finally {
      setAppsBusyId("");
    }
  };

  /** 추천 예상가 칸에 지금 보여 줄 값(입력 중이면 그 값, 아니면 저장된 값) */
  const priceValueOf = (app: BiddingApplication): string =>
    priceDrafts[app.id] ?? (app.recommendedPrice && app.recommendedPrice > 0 ? String(app.recommendedPrice) : "");

  /** 분석 메모 칸에 지금 보여 줄 값 */
  const noteValueOf = (app: BiddingApplication): string =>
    noteDrafts[app.id] ?? app.recommendedNote ?? "";

  /** 공고 추정가격 × 낙찰하한율 참고치로 추천 예상가·메모 초기값을 채운다. */
  const autoFillRecommend = (app: BiddingApplication) => {
    const est = Number(app.estimatedPrice) || 0;
    if (est <= 0) {
      setAppsError(
        "이 신청에는 공고 추정가격이 없어 자동으로 계산할 수 없습니다. 추천 예상가를 직접 숫자로 적어 주세요.",
      );
      return;
    }
    const price = floorReferencePrice(est);
    setPriceDrafts((prev) => ({ ...prev, [app.id]: String(price) }));
    setNoteDrafts((prev) => ({ ...prev, [app.id]: autoFillNote(est, price) }));
    setAppsError("");
  };

  /** 추천 예상가·분석 메모를 Firestore 신청 기록에 저장한다. */
  const saveRecommend = async (app: BiddingApplication) => {
    if (recBusyId) return;
    const raw = priceValueOf(app).replace(/[^0-9]/g, "");
    const price = raw ? Number(raw) : 0;
    if (!Number.isFinite(price) || price < 0) {
      setAppsError("추천 예상가는 원 단위 숫자로 적어 주세요.");
      return;
    }
    setRecBusyId(app.id);
    try {
      const ok = await patchApp(app, { recommendedPrice: price, recommendedNote: noteValueOf(app) });
      if (ok) {
        setPriceDrafts((prev) => ({ ...prev, [app.id]: price > 0 ? String(price) : "" }));
      }
    } finally {
      setRecBusyId("");
    }
  };

  /** 저장된 추천 예상가를 신청자 연락처로 문자(sms:)로 보낼 때 쓰는 링크 */
  const recommendSmsLink = (app: BiddingApplication): string => {
    const body = recommendSmsBody({
      company: app.company,
      noticeNo: app.noticeNo,
      noticeName: app.noticeName,
      price: app.recommendedPrice || 0,
      note: app.recommendedNote || "",
    });
    return recommendSmsHref(app.contact, body);
  };

  /** 원클릭 정산 상태 변경(미납 차단은 한 번 더 확인) */
  const settleApp = async (app: BiddingApplication, value: string) => {
    if (appsBusyId) return;
    if (value === "95% 미납 · 차단") {
      const ok = window.confirm(
        `${app.company} (${showBizNo(app.bizNo)})을(를) '잔금 95% 미납'으로 차단할까요?\n이 업체명·사업자등록번호로는 앞으로 이 사이트의 입찰 참여 신청이 거부됩니다.`,
      );
      if (!ok) return;
      await patchApp(app, {
        settleStatus: value,
        reason: `낙찰 후 잔금 95%(${won(app.balance95 ?? app.balance90 ?? app.balanceAmount)}원) 미납`,
      });
      return;
    }
    await patchApp(app, { settleStatus: value });
  };

  /** 나라장터 개찰결과를 불러와 이 신청 업체가 낙찰인지 대조한다. */
  const lookupBidResult = async (app: BiddingApplication) => {
    if (resultBusy) return;
    if (!app.noticeNo) {
      setResults((prev) => ({
        ...prev,
        [app.id]: { ok: false, status: "error", message: "이 신청에는 공고번호가 없어 개찰결과를 조회할 수 없습니다." },
      }));
      return;
    }
    setResultBusy(app.id);
    try {
      const [bidNtceNo, bidNtceOrd] = app.noticeNo.split("-");
      const params = new URLSearchParams({
        bidNtceNo: bidNtceNo || "",
        bidNtceOrd: bidNtceOrd || "",
        company: app.company || "",
        bizNo: app.bizNo || "",
      });
      const res = await fetch(`/api/admin/bidding-result?${params.toString()}`, {
        credentials: "same-origin",
        cache: "no-store",
        signal: AbortSignal.timeout(30000),
      });
      if (res.status === 401) {
        setPhase("login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as BidResult;
      setResults((prev) => ({
        ...prev,
        [app.id]: data?.message
          ? data
          : { ok: false, status: "error", message: "개찰결과를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." },
      }));
    } catch {
      setResults((prev) => ({
        ...prev,
        [app.id]: { ok: false, status: "error", message: "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요." },
      }));
    } finally {
      setResultBusy("");
    }
  };

  const addBlockManually = async () => {
    if (blockBusy) return;
    const company = blockDraft.company.trim();
    const bizNo = blockDraft.bizNo.replace(/[^0-9]/g, "");
    if (company.length < 2 && bizNo.length !== 10) {
      setAppsError("직접 차단하려면 업체명 또는 사업자등록번호(10자리) 중 하나를 정확히 적어 주세요.");
      return;
    }
    setBlockBusy("new");
    setAppsError("");
    try {
      const res = await fetch("/api/admin/bidding-blocks", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ company, bizNo, reason: blockDraft.reason.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        blocks?: BlockedCompany[];
        error?: string;
      };
      if (!res.ok || !data?.ok) {
        setAppsError(data?.error || "차단 등록에 실패했습니다.");
        return;
      }
      if (Array.isArray(data.blocks)) setBlocks(data.blocks);
      setBlockDraft({ company: "", bizNo: "", reason: "" });
    } catch {
      setAppsError("서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBlockBusy("");
    }
  };

  const unblock = async (block: BlockedCompany) => {
    if (blockBusy) return;
    const ok = window.confirm(
      `${block.company || showBizNo(block.bizNo)}의 차단을 해제할까요?\n해제하면 이 업체는 다시 입찰 참여를 신청할 수 있습니다.`,
    );
    if (!ok) return;
    setBlockBusy(block.id);
    setAppsError("");
    try {
      const res = await fetch(`/api/admin/bidding-blocks/${encodeURIComponent(block.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
        signal: AbortSignal.timeout(15000),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        blocks?: BlockedCompany[];
        item?: BiddingApplication | null;
        error?: string;
      };
      if (!res.ok || !data?.ok) {
        setAppsError(data?.error || "차단 해제에 실패했습니다.");
        return;
      }
      if (Array.isArray(data.blocks)) setBlocks(data.blocks);
      if (data.item) {
        const saved = data.item;
        setApps((prev) => prev.map((row) => (row.id === saved.id ? saved : row)));
      }
    } catch {
      setAppsError("서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBlockBusy("");
    }
  };

  /** 엑셀 주문 입금 확인 · 승인(approve) 또는 취소(reject) */
  const decideExcelOrder = async (order: ExcelOrder, action: "approve" | "reject") => {
    if (excelBusyId) return;
    if (
      action === "reject" &&
      !window.confirm(
        `${order.name}님의 엑셀 주문(${order.id})을 취소할까요? 취소하면 이 주문번호로는 엑셀을 내려받을 수 없습니다.`,
      )
    ) {
      return;
    }
    setExcelBusyId(order.id);
    setExcelOrdersError("");
    try {
      const res = await fetch(`/api/admin/excel-orders/${encodeURIComponent(order.id)}/${action}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify(action === "reject" ? { reason: "관리자 취소" } : {}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        item?: ExcelOrder;
        error?: string;
      };
      if (!res.ok || !data?.ok || !data.item) {
        setExcelOrdersError(data?.error || "처리에 실패했습니다.");
        return;
      }
      const saved = data.item;
      setExcelOrders((prev) => prev.map((row) => (row.id === saved.id ? saved : row)));
    } catch {
      setExcelOrdersError("서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setExcelBusyId("");
    }
  };

  const removeApp = async (app: BiddingApplication) => {
    const ok = window.confirm(`${app.company} (${app.manager}) 신청을 삭제할까요? 되돌릴 수 없습니다.`);
    if (!ok || appsBusyId) return;
    setAppsBusyId(app.id);
    setAppsError("");
    try {
      const res = await fetch(`/api/admin/bidding-applications/${encodeURIComponent(app.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
        signal: AbortSignal.timeout(15000),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data?.ok) {
        setAppsError(data?.error || "삭제하지 못했습니다.");
        return;
      }
      setApps((prev) => prev.filter((row) => row.id !== app.id));
    } catch {
      setAppsError("서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setAppsBusyId("");
    }
  };

  const eventRows = useMemo(() => {
    const totals: Record<string, number> = stats?.eventTotals || {};
    // 같은 한국어 이름으로 묶이는 기능(예: 견적 산출)은 한 줄로 합쳐서 보여 줍니다.
    const byLabel = new Map<string, { key: string; label: string; count: number }>();
    for (const [key, count] of Object.entries(totals)) {
      const label = labelForEvent(key, eventLabels);
      const prev = byLabel.get(label);
      if (prev) prev.count += Number(count) || 0;
      else byLabel.set(label, { key, label, count: Number(count) || 0 });
    }
    return Array.from(byLabel.values()).sort((a, b) => b.count - a.count);
  }, [stats, eventLabels]);

  const rowActivity = (events: Record<string, number>) =>
    Object.values(events || {}).reduce<number>((a, b) => a + (Number(b) || 0), 0);

  const splitDate = stats?.splitStartedAt
    ? new Date(stats.splitStartedAt).toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" })
    : "";
  const splitDateLabel = splitDate ? dateLabel(splitDate) : "";

  // 🤝 편한24 제휴 실적 — 할인 주문·할인액·소개 수수료(20%) 집계 (취소 주문은 정산 제외)
  const pyeonhanOrders = excelOrders.filter(
    (o) => o.discountCode === "PYEONHAN24" || o.referralCode === "pyeonhan24",
  );
  const pyeonhanApproved = pyeonhanOrders.filter((o) => o.status === "approved");
  const pyeonhanPending = pyeonhanOrders.filter((o) => o.status === "pending");
  const pyeonhanRejected = pyeonhanOrders.filter((o) => o.status === "rejected");
  const pyeonhanActive = pyeonhanOrders.filter((o) => o.status !== "rejected");
  const sumOrdersBy = (rows: ExcelOrder[], pick: (o: ExcelOrder) => number | undefined) =>
    rows.reduce((sum, o) => sum + (Number(pick(o)) || 0), 0);
  const pyeonhanDiscountSum = sumOrdersBy(pyeonhanActive, (o) => o.discountAmount);
  const pyeonhanCommissionApproved = sumOrdersBy(pyeonhanApproved, (o) => o.commissionAmount);
  const pyeonhanCommissionPending = sumOrdersBy(pyeonhanPending, (o) => o.commissionAmount);
  const pindaOrders = excelOrders.filter((o) => o.discountCode === "PINDA24" || o.referralCode === "pinda");
  const pindaApproved = pindaOrders.filter((o) => o.status === "approved");
  const pindaPending = pindaOrders.filter((o) => o.status === "pending");
  const pindaRejected = pindaOrders.filter((o) => o.status === "rejected");
  const pindaActive = pindaOrders.filter((o) => o.status !== "rejected");
  const pindaDiscountSum = sumOrdersBy(pindaActive, (o) => o.discountAmount);
  const pindaCommissionApproved = sumOrdersBy(pindaApproved, (o) => o.commissionAmount);
  const pindaCommissionPending = sumOrdersBy(pindaPending, (o) => o.commissionAmount);

  if (phase === "checking") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F4EC] px-6 text-[#1C1917]">
        <p className="text-lg font-semibold text-[#6B6459]">관리자 화면을 준비하고 있습니다…</p>
      </div>
    );
  }

  if (phase === "login") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F4EC] px-4 py-12 text-[#1C1917]">
        <div className="w-full max-w-md rounded-3xl border border-[#E0D6C4] bg-white p-7 shadow-[0_16px_50px_rgba(28,25,23,0.12)] sm:p-9">
          <div className="flex items-center gap-3">
            <span
              className="flex h-12 w-12 items-center justify-center rounded-2xl text-2xl"
              style={{ backgroundColor: `${accent}1A` }}
              aria-hidden="true"
            >
              🔒
            </span>
            <div>
              <p className="text-[13px] font-bold" style={{ color: accent }}>
                사장님 전용
              </p>
              <h1 className="text-xl font-extrabold tracking-tight">{siteTitle} 관리자</h1>
            </div>
          </div>

          <p className="mt-5 text-[15px] leading-relaxed text-[#5B554C]">
            오늘 방문자 수와 손님들이 어떤 기능을 썼는지 볼 수 있는 화면입니다.
            <br />
            비밀번호를 넣으면 열립니다.
          </p>

          <label className="mt-6 block text-sm font-bold text-[#3F3A33]" htmlFor="admin-password">
            관리자 비밀번호
          </label>
          <input
            id="admin-password"
            type="password"
            inputMode="text"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") login();
            }}
            placeholder="비밀번호"
            className="mt-2 w-full rounded-xl border border-[#D8CFC0] bg-[#FBFAF7] px-4 py-3.5 text-lg outline-none focus:border-[#059669]"
          />

          <button
            type="button"
            onClick={login}
            disabled={busy || password.length === 0}
            className="mt-4 w-full rounded-xl px-4 py-3.5 text-base font-extrabold text-white transition-opacity disabled:opacity-50"
            style={{ backgroundColor: accent }}
          >
            {busy ? "확인 중…" : "들어가기"}
          </button>

          {error ? (
            <p className="mt-3 rounded-xl bg-[#FDECEC] px-4 py-3 text-sm font-semibold text-[#B3261E]">{error}</p>
          ) : null}
          {!configured ? (
            <p className="mt-3 rounded-xl bg-[#FFF7E6] px-4 py-3 text-[13px] font-medium text-[#8A5A00]">
              서버에 관리자 비밀번호가 아직 연결되지 않았습니다. (Render 환경변수 ADMIN_PASSWORD)
            </p>
          ) : null}

          <p className="mt-6 text-[12.5px] leading-relaxed text-[#8A8378]">
            이 화면 주소는 <span className="font-semibold">주소 뒤에 #admin</span> 을 붙여야 열립니다.
            일반 방문자에게는 보이지 않습니다.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F4EC] px-4 py-8 text-[#1C1917] sm:px-8 sm:py-10">
      <div className="mx-auto w-full max-w-5xl">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[13px] font-bold" style={{ color: accent }}>
              사장님 전용 · 방문자 현황
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">{siteTitle}</h1>
            {siteSubtitle ? <p className="mt-1 text-sm text-[#6B6459]">{siteSubtitle}</p> : null}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadStats().catch(() => {})}
              className="rounded-xl border border-[#D8CFC0] bg-white px-4 py-2.5 text-sm font-bold text-[#3F3A33]"
            >
              새로고침
            </button>
            <button
              type="button"
              onClick={logout}
              className="rounded-xl border border-[#D8CFC0] bg-white px-4 py-2.5 text-sm font-bold text-[#6B6459]"
            >
              나가기
            </button>
          </div>
        </header>

        {stats ? (
          <>
            <p className="mt-3 text-[13px] text-[#8A8378]">
              오늘({dateLabel(stats.today.date)} {weekday(stats.today.date)}) 기준 · {loadedAt} 새로고침
              {splitDateLabel ? ` · ${splitDateLabel}부터 고객/관리자 분리 집계` : ""}
            </p>

            {/* ① 순수 외부 고객 — 가장 먼저, 크게 */}
            <section className="mt-4 rounded-3xl border-2 border-[#059669]/35 bg-white p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[15px] font-extrabold" style={{ color: accent }}>
                    👤 순수 외부 고객
                  </p>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-[#6B6459]">
                    사장님·사과·자동 점검 접속을 뺀, 실제로 찾아온 손님 숫자입니다.
                  </p>
                </div>
                <span className="rounded-xl bg-[#F3EEE3] px-3 py-1.5 text-[11.5px] font-bold text-[#6B6459]">
                  관리자·점검 접속은 아래에 따로
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {([
                  { label: "오늘", value: stats.customer.today, accent: true, newCount: stats.todayNewVisitors },
                  { label: "어제", value: stats.customer.yesterday, accent: false, preSplit: !stats.yesterday.split, newCount: stats.yesterdayNewVisitors },
                  { label: "최근 7일", value: stats.customer.last7, accent: false },
                  { label: "최근 30일", value: stats.customer.last30, accent: false },
                ] as Array<{ label: string; value: SplitTotals; accent?: boolean; preSplit?: boolean; newCount?: number }>).map((item) => {
                  // 분리 전 날짜는 나눠 둔 값이 없어 '합산'으로 보여 줍니다.
                  const shown: SplitTotals = item.preSplit
                    ? { visitors: stats.yesterday.visitors, hits: stats.yesterday.hits }
                    : item.value;
                  return (
                  <div
                    key={item.label}
                    className={`rounded-2xl border p-3.5 sm:p-4 ${
                      item.accent
                        ? "border-[#059669]/40 bg-[#F0FDF4]"
                        : "border-[#EFE8DA] bg-[#FBFAF7]"
                    }`}
                  >
                    <p className="flex flex-wrap items-center gap-1 text-[12.5px] font-bold text-[#6B6459]">
                      {item.label}
                      {item.preSplit ? (
                        <span className="rounded-md bg-[#EFE8DA] px-1.5 py-0.5 text-[10.5px] font-bold text-[#7A6A3A]">
                          분리 전 합산
                        </span>
                      ) : null}
                    </p>
                    <p
                      className={`mt-1 text-3xl font-extrabold sm:text-4xl ${item.accent ? "" : "text-[#3F3A33]"}`}
                      style={item.accent ? { color: accent } : undefined}
                    >
                      {n(shown.visitors)}
                      {typeof item.newCount === "number" ? (
                        <span
                          className={`ml-1 text-lg font-extrabold tabular-nums sm:text-xl ${
                            item.accent ? "text-[#059669]" : "text-[#6B6459]"
                          }`}
                          title="괄호 안은 오늘 처음 방문한 신규 고객"
                        >
                          ({n(item.newCount)})
                        </span>
                      ) : null}
                      <span className="ml-1 text-base font-bold text-[#8A8378]">명</span>
                    </p>
                    <p className="mt-0.5 text-[11.5px] font-semibold text-[#8A8378]">
                      접속 {n(shown.hits)}회
                      {typeof item.newCount === "number" ? (
                        <span className="block text-[11px] text-[#8A8378]/90">괄호 ( ) 안은 첫 방문 신규 고객</span>
                      ) : null}
                    </p>
                  </div>
                  );
                })}
              </div>
            </section>

            {/* ①-2 손님 유입경로(referrer·utm_source) */}
            <section className="mt-3 rounded-3xl border border-[#E0D6C4] bg-white p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[15px] font-extrabold" style={{ color: accent }}>
                    🧭 손님 유입경로
                  </p>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-[#6B6459]">
                    어디에서 들어왔는지(네이버·인스타·유튜브·스레드·검색 등)를 방문 기준으로 셉니다. 2026-12-24부터 기록합니다.
                  </p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {([
                  { label: "오늘", value: stats.sources?.today },
                  { label: "최근 7일", value: stats.sources?.last7 },
                  { label: "최근 30일", value: stats.sources?.last30 },
                ] as Array<{ label: string; value?: Record<string, number> }>).map((item) => {
                  const list = sortedSources(item.value);
                  return (
                    <div key={item.label} className="rounded-2xl border border-[#EFE8DA] bg-[#FBFAF7] p-3.5">
                      <p className="text-[12.5px] font-bold text-[#6B6459]">{item.label}</p>
                      {list.length === 0 ? (
                        <p className="mt-2 text-[12px] text-[#8A8378]">아직 기록이 없습니다.</p>
                      ) : (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {list.map(([key, count]) => (
                            <span
                              key={key}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D8CFC0] bg-white px-2 py-1 text-[11.5px] font-bold text-[#3F3A33]"
                            >
                              {sourceLabel(key)}
                              <span className="font-extrabold" style={{ color: accent }}>
                                {n(Number(count))}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-[#8A8378]">
                주소에 utm_source 가 있으면 그 값을, 없으면 들어오기 직전 페이지(Referer)의 주소만 보고 분류합니다. 같은 사이트 안 이동은 세지 않습니다.
              </p>
            </section>

            {/* ② 관리자·점검 접속 — 보조 수치로 분리 */}
            <section className="mt-3 rounded-2xl border border-[#D8CFC0] bg-[#F5F1E8] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] font-extrabold text-[#5B554C]">
                  🛠 관리자·점검 접속 <span className="font-bold text-[#8A8378]">(위 고객 숫자에서 뺀 값)</span>
                </p>
                <button
                  type="button"
                  onClick={() => void toggleDevice()}
                  disabled={deviceBusy}
                  className={`min-h-[34px] rounded-xl border px-3 py-1.5 text-[11.5px] font-bold disabled:opacity-60 ${
                    deviceInternal
                      ? "border-[#059669]/50 bg-[#D1FAE5] text-[#064E3B]"
                      : "border-[#D8CFC0] bg-white text-[#6B6459]"
                  }`}
                >
                  {deviceInternal ? "✓ 이 브라우저 = 관리자 기기" : "이 브라우저 = 손님으로 셈"}
                </button>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: "오늘", value: stats.internal.today },
                  { label: "어제", value: stats.internal.yesterday },
                  { label: "최근 7일", value: stats.internal.last7 },
                  { label: "최근 30일", value: stats.internal.last30 },
                ].map((item) => (
                  <div key={item.label} className="rounded-xl border border-[#E0D6C4] bg-white px-3 py-2.5">
                    <p className="text-[11.5px] font-bold text-[#6B6459]">{item.label}</p>
                    <p className="mt-0.5 text-xl font-extrabold text-[#5B554C]">
                      {n(item.value.visitors)}
                      <span className="ml-0.5 text-[12px] font-bold text-[#8A8378]">명</span>
                      <span className="ml-1.5 text-[12px] font-semibold text-[#8A8378]">
                        {n(item.value.hits)}회
                      </span>
                    </p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-[#8A8378]">
                사장님·사과가 #admin에서 연 브라우저와 점검용 프로그램은 여기로 셉니다. 자동 점검·절전방지 봇은
                오늘 {n(stats.internal.auto.today.hits)}회(방문자 {n(stats.internal.auto.today.visitors)}명) 들어와
                고객 숫자에 섞이지 않았습니다.
              </p>
            </section>

            <section className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-[#E0D6C4] bg-[#FBF8F1] p-4">
                <p className="text-[12.5px] font-bold text-[#6B6459]">오늘 손님 기능 이용 <span className="font-semibold text-[#8A8378]">(분리 전 포함)</span></p>
                <p className="mt-1 text-2xl font-extrabold">{n(rowActivity(stats.today.events))}회</p>
              </div>
              <div className="rounded-2xl border border-[#E0D6C4] bg-[#FBF8F1] p-4">
                <p className="text-[12.5px] font-bold text-[#6B6459]">최근 30일 손님 방문 합</p>
                <p className="mt-1 text-2xl font-extrabold">{n(stats.customer.last30.visitors)}명</p>
              </div>
              <div className="rounded-2xl border border-[#E0D6C4] bg-[#FBF8F1] p-4">
                <p className="text-[12.5px] font-bold text-[#6B6459]">누적 손님(분리 후)</p>
                <p className="mt-1 text-2xl font-extrabold">{n(stats.customer.allTime.visitors)}명</p>
                {stats.legacy.days > 0 ? (
                  <p className="mt-1 text-[11px] leading-relaxed text-[#8A8378]">
                    분리 전 {stats.legacy.days}일 기록 {n(stats.legacy.visitors)}명은 합산으로 남겨 뒀습니다.
                  </p>
                ) : null}
              </div>
            </section>

            {/* 📡 실시간 서버 메모리 · 트래픽 사용량 (Render 무료 플랜 512MB / 월 5GB 기준) */}
            <section className="mt-3 rounded-3xl border border-[#E0D6C4] bg-white p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[15px] font-extrabold" style={{ color: accent }}>
                    📡 실시간 서버 메모리 · 트래픽 사용량
                  </p>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-[#6B6459]">
                    Render 무료 플랜(메모리 512MB · 대역폭 월 5GB) 기준
                    {usage ? ` · ${formatKstDateTime(usage.serverTime)} 갱신` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadUsage()}
                  className="rounded-xl border border-[#D8CFC0] bg-[#FBFAF7] px-3 py-1.5 text-[12px] font-bold text-[#3F3A33]"
                >
                  ↻ 사용량 새로고침
                </button>
              </div>

              {!usage ? (
                <p className="mt-3 rounded-2xl border border-dashed border-[#D8CFC0] bg-[#FBFAF7] px-4 py-5 text-center text-sm text-[#8A8378]">
                  {usageError || "서버 사용량을 불러오는 중입니다…"}
                </p>
              ) : (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {/* 현재 서버 메모리(RAM) */}
                  <div className="rounded-2xl border border-[#EFE8DA] bg-[#FBFAF7] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[12.5px] font-bold text-[#3F3A33]">현재 메모리(RAM)</p>
                      <p className="font-mono text-[13px] font-extrabold tabular-nums text-[#1C1917]">
                        {formatUsageMB(usage.memory.rssMB)} MB / {usage.memory.limitMB} MB ({usage.memory.usedPercent}%)
                      </p>
                    </div>
                    <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#EFE8DA]">
                      <div
                        className={`h-full rounded-full transition-all ${usageBarClass(usage.memory.usedPercent)}`}
                        style={{ width: `${Math.min(100, usage.memory.usedPercent)}%` }}
                      />
                    </div>
                    <p className="mt-1.5 font-mono text-[11.5px] tabular-nums text-[#6B6459]">
                      heap {formatUsageMB(usage.memory.heapUsedMB)} / {formatUsageMB(usage.memory.heapTotalMB)} MB · 서버 가동 {formatUptime(usage.memory.uptimeSeconds)}
                    </p>
                  </div>

                  {/* 이번 달 서버 트래픽(측정치) */}
                  <div className="rounded-2xl border border-[#EFE8DA] bg-[#FBFAF7] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[12.5px] font-bold text-[#3F3A33]">이번 달 서버 트래픽(측정치)</p>
                      <p className="font-mono text-[13px] font-extrabold tabular-nums text-[#1C1917]">
                        {formatTrafficMB(usage.traffic.monthBytes)} MB / {usage.traffic.limitMB.toLocaleString("ko-KR")} MB ({usage.traffic.limitGB}GB, {usage.traffic.usedPercent}%)
                      </p>
                    </div>
                    <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#EFE8DA]">
                      <div
                        className={`h-full rounded-full transition-all ${usageBarClass(usage.traffic.usedPercent)}`}
                        style={{ width: `${Math.min(100, usage.traffic.usedPercent)}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[12px] text-[#5B554C]">
                      오늘 트래픽 <span className="font-mono font-bold tabular-nums">{formatTrafficMB(usage.traffic.todayBytes)} MB</span> · 측정 시작{" "}
                      <span className="font-semibold">
                        {formatKstDateTime(usage.traffic.monthTrackingStartedAt || usage.traffic.trackingStartedAt)}
                      </span>
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#8A8378]">
                      측정 시작일부터 지금까지 서버가 내보낸 양입니다(서버 재시작·재배포 후에도 이어짐). Render 대시보드 공식 청구와 소폭 차이가 있을 수 있습니다.
                    </p>
                  </div>
                </div>
              )}
              {usageError && usage ? <p className="mt-2 text-[11.5px] text-[#B45309]">{usageError}</p> : null}
            </section>

            <section className="mt-8">
              <h2 className="text-lg font-extrabold tracking-tight">손님이 쓴 기능 (최근 30일)</h2>
              {eventRows.length === 0 ? (
                <p className="mt-2 rounded-2xl border border-dashed border-[#D8CFC0] bg-white px-4 py-6 text-center text-sm text-[#8A8378]">
                  아직 기록이 없습니다. 손님이 기능을 쓰면 여기에 숫자가 쌓입니다.
                </p>
              ) : (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {eventRows.map((row) => (
                    <div
                      key={row.key}
                      className="flex items-center justify-between rounded-2xl border border-[#E0D6C4] bg-white px-4 py-3.5"
                    >
                      <span className="text-[15px] font-semibold text-[#3F3A33]">{row.label}</span>
                      <span className="text-xl font-extrabold" style={{ color: accent }}>
                        {n(row.count)}회
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-2 text-[12.5px] leading-relaxed text-[#8A8378]">
                같은 사람이 여러 번 써도 횟수는 그대로 늘어납니다. (사람 수가 아니라 이용 횟수) · 관리자·점검이 쓴
                기능 이용 {n(rowActivity(stats.internalEventTotals))}회는 빼고 셉니다.
              </p>
            </section>

            <section className="mt-8">
              <h2 className="text-lg font-extrabold tracking-tight">최근 14일 방문자</h2>
              <div className="mt-3 overflow-x-auto rounded-2xl border border-[#E0D6C4] bg-white">
                <table className="w-full min-w-[560px] border-collapse text-left">
                  <thead>
                    <tr className="bg-[#F3EEE3] text-[13px] font-bold text-[#5B554C]">
                      <th className="px-4 py-3">날짜</th>
                      <th className="px-4 py-3 text-right">순수 고객</th>
                      <th className="px-4 py-3 text-right">고객 접속</th>
                      <th className="px-4 py-3 text-right">관리자·점검</th>
                      <th className="px-4 py-3 text-right">기능 이용</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...stats.days].reverse().map((day, idx) => (
                      <tr
                        key={day.date}
                        className={idx === 0 ? "bg-[#FFFDF7] text-[15px] font-bold" : "text-[15px] text-[#3F3A33]"}
                      >
                        <td className="border-t border-[#EFE8DA] px-4 py-3">
                          {dateLabel(day.date)} ({weekday(day.date)})
                          {idx === 0 ? <span className="ml-2 text-[12px] font-bold" style={{ color: accent }}>오늘</span> : null}
                        </td>
                        {day.split ? (
                          <>
                            <td className="border-t border-[#EFE8DA] px-4 py-3 text-right">
                              {n(day.customer?.visitors)}명
                            </td>
                            <td className="border-t border-[#EFE8DA] px-4 py-3 text-right">
                              {n(day.customer?.hits)}회
                            </td>
                            <td className="border-t border-[#EFE8DA] px-4 py-3 text-right text-[#8A8378]">
                              {n(day.internal?.visitors)}명
                              {(day.auto?.hits || 0) > 0 ? (
                                <span className="ml-1 text-[11px]">(자동 {n(day.auto?.hits)}회)</span>
                              ) : null}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="border-t border-[#EFE8DA] px-4 py-3 text-right text-[#8A8378]">
                              합산 {n(day.visitors)}명
                            </td>
                            <td className="border-t border-[#EFE8DA] px-4 py-3 text-right text-[#8A8378]">
                              {n(day.hits)}회
                            </td>
                            <td className="border-t border-[#EFE8DA] px-4 py-3 text-right text-[11.5px] text-[#8A8378]">
                              분리 전
                            </td>
                          </>
                        )}
                        <td className="border-t border-[#EFE8DA] px-4 py-3 text-right">{n(rowActivity(day.events))}회</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-[#8A8378]">
                분리 전 날짜는 고객·관리자를 나눠 두지 않아 ‘합산’으로 표시합니다.
              </p>
            </section>

            <section className="mt-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold tracking-tight">
                  📊 유료 주문 — 맞춤 계산 10,000원 · 엑셀 50,000원{" "}
                  <span className="text-[13px] font-bold text-[#8A8378]">
                    ({excelOrders.length}건
                    {excelOrders.filter((o) => o.status === "pending").length > 0
                      ? ` · 입금 확인 대기 ${excelOrders.filter((o) => o.status === "pending").length}건`
                      : ""}
                    )
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() => void loadExcelOrders()}
                  className="rounded-xl border border-[#D8CFC0] bg-white px-3 py-2 text-[13px] font-bold text-[#3F3A33]"
                >
                  엑셀 주문 새로고침
                </button>
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[#8A8378]">
                손님이 신청한 무통장 입금 주문입니다. · 맞춤 계산 이용권 10,000원(입금자명 이름 뒤에 (건축견적)) ·
                엑셀(.xlsx · 14시트) 다운로드 50,000원(입금자명 이름 뒤에 (건축엑셀)).
                입금 계좌: 국민은행 666202-01-980099 (예금주 김상술). 입금을 확인하면 [입금 확인 · 승인]을 눌러 주세요.
                승인된 엑셀(50,000원) 주문번호로만 엑셀 다운로드가 열리며, 엑셀 승인 주문은 화면 맞춤 계산도 함께 이용할 수 있습니다.
              </p>
              <div
                className="mt-2 rounded-2xl border border-[#F59E0B]/50 bg-[#FEF3C7]/60 px-3.5 py-2.5 text-[12px] font-semibold leading-relaxed text-[#3F3A33]"
                data-testid="pyeonhan24-admin-summary"
              >
                🤝 <strong className="text-[#92400E]">편한24 제휴(첫 결제 20% 할인 · 코드 PYEONHAN24)</strong> — 할인 주문 {
                  pyeonhanOrders.filter((o) => (o.discountAmount || 0) > 0).length
                }건 (승인 {pyeonhanApproved.filter((o) => (o.discountAmount || 0) > 0).length} · 대기 {
                  pyeonhanPending.filter((o) => (o.discountAmount || 0) > 0).length
                }{
                  pyeonhanRejected.filter((o) => (o.discountAmount || 0) > 0).length > 0
                    ? ` · 취소 ${pyeonhanRejected.filter((o) => (o.discountAmount || 0) > 0).length}`
                    : ""
                }) · 할인 합계 {pyeonhanDiscountSum.toLocaleString("ko-KR")}원 · 
                <strong className="text-[#92400E]">정산 수수료(승인) {pyeonhanCommissionApproved.toLocaleString("ko-KR")}원</strong>
                {pyeonhanPending.length > 0
                  ? ` (입금 확인 대기 포함 ${(pyeonhanCommissionApproved + pyeonhanCommissionPending).toLocaleString("ko-KR")}원)`
                  : ""}
                {pyeonhanOrders.length === 0 ? " — 아직 편한24 유입 주문이 없습니다." : ""}
              </div>
              <div className="mt-2 rounded-2xl border border-[#F59E0B]/50 bg-[#FEF3C7]/60 px-3.5 py-2.5 text-[12px] font-semibold leading-relaxed text-[#3F3A33]" data-testid="pinda-admin-summary">
                🤝 <strong className="text-[#92400E]">핀다구독 제휴(첫 결제 20% 할인 · 코드 PINDA24)</strong> — 할인 주문 {pindaOrders.filter((o) => (o.discountAmount || 0) > 0).length}건 (승인 {pindaApproved.filter((o) => (o.discountAmount || 0) > 0).length} · 대기 {pindaPending.filter((o) => (o.discountAmount || 0) > 0).length}{pindaRejected.filter((o) => (o.discountAmount || 0) > 0).length > 0 ? ` · 취소 ${pindaRejected.filter((o) => (o.discountAmount || 0) > 0).length}` : ""}) · 할인 합계 {pindaDiscountSum.toLocaleString("ko-KR")}원 · <strong className="text-[#92400E]">정산 수수료(승인) {pindaCommissionApproved.toLocaleString("ko-KR")}원</strong>{pindaPending.length > 0 ? ` (입금 확인 대기 포함 ${(pindaCommissionApproved + pindaCommissionPending).toLocaleString("ko-KR")}원)` : ""}{pindaOrders.length === 0 ? " — 아직 핀다구독 유입 주문이 없습니다." : ""}
              </div>
              {excelOrdersError ? (
                <p className="mt-2 rounded-xl bg-[#FDECEC] px-3 py-2 text-[12.5px] font-semibold text-[#B3261E]">
                  {excelOrdersError}
                </p>
              ) : null}
              {excelStorageError ? (
                <p className="mt-2 rounded-xl bg-[#FFF7E6] px-3 py-2 text-[12.5px] font-medium text-[#8A5A00]">
                  저장소 연결이 잠시 불안정합니다({excelStorageError}). 목록이 비어 보이면 [엑셀 주문 새로고침]을
                  한 번 더 눌러 주세요.
                </p>
              ) : null}

              {excelOrders.length === 0 ? (
                <p className="mt-3 rounded-2xl border border-dashed border-[#D8CFC0] bg-white px-4 py-6 text-center text-sm text-[#8A8378]">
                  아직 유료 주문이 없습니다. 손님이 신청하면 여기에 표시됩니다.
                </p>
              ) : (
                <div className="mt-3 flex flex-col gap-3">
                  {excelOrders.map((order) => (
                    <div key={order.id} className="rounded-2xl border border-[#E0D6C4] bg-white p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-[15px] font-extrabold text-[#1C1917]">
                            {order.name}{" "}
                            <span className="ml-1 text-[12.5px] font-bold tabular-nums text-[#5B554C]">
                              {order.contact}
                            </span>
                          </p>
                          <p className="mt-0.5 text-[12.5px] text-[#6B6459]">
                            주문번호{" "}
                            <span className="font-bold tabular-nums text-[#064E3B]">{order.id}</span>{" "}
                            · {order.amount.toLocaleString("ko-KR")}원
                            <span
                              className={`ml-1.5 inline-block rounded border px-1.5 py-0.5 text-[10.5px] font-extrabold ${
                                order.productType === "calc"
                                  ? "border-[#2563EB]/30 bg-[#E0EAFF] text-[#1D4ED8]"
                                  : "border-[#059669]/40 bg-[#D1FAE5] text-[#064E3B]"
                              }`}
                            >
                              {order.productType === "calc"
                                ? "맞춤 계산 이용권"
                                : `엑셀 다운로드${order.productType ? "" : " (구 19,000원 주문)"}`}
                            </span>
                            {(order.discountAmount || 0) > 0 ? (
                              <span className="ml-1.5 inline-block rounded border border-[#F59E0B]/50 bg-[#FEF3C7] px-1.5 py-0.5 text-[10.5px] font-extrabold text-[#92400E]">
                                {order.discountCode === "PINDA24" ? "핀다구독" : "편한24"} 20% 할인 · 정가 {(order.originalAmount ?? order.amount).toLocaleString("ko-KR")}원 → 결제{" "}
                                {(order.finalAmount ?? order.amount).toLocaleString("ko-KR")}원 (-{(order.discountAmount || 0).toLocaleString("ko-KR")}원)
                              </span>
                            ) : order.referralCode ? (
                              <span className="ml-1.5 inline-block rounded border border-[#D8CFC0] bg-[#F3EEE3] px-1.5 py-0.5 text-[10.5px] font-extrabold text-[#5B554C]">
                                {order.referralCode === "pinda" ? "핀다구독" : "편한24"} 링크 유입 (할인 미적용)
                              </span>
                            ) : null}
                          </p>
                          <p className="mt-0.5 text-[12px] font-semibold text-[#3F3A33]">
                            {order.productName ||
                              (order.productType === "calc"
                                ? "내 건물 맞춤 계산 이용권 (추가 맞춤 계산·조건 변경 재계산 · A4 인쇄/PDF)"
                                : "42개 공정 맞춤 건축견적 엑셀 (.xlsx · 14시트)")}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[12px] text-[#8A8378]">
                            {new Date(order.createdAt).toLocaleString("ko-KR", { hour12: false })}
                          </p>
                          <span
                            className={`mt-1 inline-block rounded-md border px-2 py-0.5 text-[11.5px] font-extrabold ${excelStatusTone(order.status)}`}
                          >
                            {excelStatusLabel(order.status)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-[12.5px] text-[#3F3A33] sm:grid-cols-2">
                        <p>
                          <span className="font-bold text-[#6B6459]">견적서</span>{" "}
                          {order.estimateTitle || "-"}
                        </p>
                        <p>
                          <span className="font-bold text-[#6B6459]">다운로드</span>{" "}
                          {order.downloadCount > 0
                            ? `${order.downloadCount}회 · 마지막 ${new Date(order.lastDownloadedAt).toLocaleString("ko-KR", { hour12: false })}`
                            : "아직 없음"}
                        </p>
                        {order.discountCode || order.referralCode ? (
                          <p>
                            <span className="font-bold text-[#6B6459]">{order.discountCode === "PINDA24" || order.referralCode === "pinda" ? "핀다구독" : "편한24"}</span>{" "}
                            할인코드 {order.discountCode || "-"} · 유입 {order.referralCode || "-"} · 소개 수수료{" "}
                            <strong className="text-[#92400E]">{(order.commissionAmount || 0).toLocaleString("ko-KR")}원</strong>
                            {order.status === "approved"
                              ? " (승인 — 정산 대상)"
                              : order.status === "rejected"
                                ? " (취소 — 정산 제외)"
                                : " (입금 확인 대기)"}
                          </p>
                        ) : null}
                        {order.approvedAt ? (
                          <p>
                            <span className="font-bold text-[#6B6459]">승인 시각</span>{" "}
                            {new Date(order.approvedAt).toLocaleString("ko-KR", { hour12: false })}
                          </p>
                        ) : null}
                        {order.rejectedAt ? (
                          <p>
                            <span className="font-bold text-[#6B6459]">취소 시각</span>{" "}
                            {new Date(order.rejectedAt).toLocaleString("ko-KR", { hour12: false })}
                            {order.rejectReason ? ` (${order.rejectReason})` : ""}
                          </p>
                        ) : null}
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        {order.status !== "approved" && (
                          <button
                            type="button"
                            onClick={() => void decideExcelOrder(order, "approve")}
                            disabled={excelBusyId === order.id}
                            className="min-h-[40px] rounded-xl border border-[#059669] bg-[#059669] px-3.5 py-2 text-[12.5px] font-extrabold text-white hover:bg-[#047857] disabled:opacity-50"
                          >
                            입금 확인 · 승인
                          </button>
                        )}
                        {order.status !== "rejected" && (
                          <button
                            type="button"
                            onClick={() => void decideExcelOrder(order, "reject")}
                            disabled={excelBusyId === order.id}
                            className="min-h-[40px] rounded-xl border border-[#BE123C]/40 bg-white px-3.5 py-2 text-[12.5px] font-bold text-[#9F1239] hover:bg-[#FDECEC] disabled:opacity-50"
                          >
                            취소
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="mt-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold tracking-tight">제휴 업체 · 입찰 자문 신청 관리</h2>
                <button
                  type="button"
                  onClick={() => void loadApps()}
                  className="rounded-xl border border-[#D8CFC0] bg-white px-3 py-2 text-[13px] font-bold text-[#3F3A33]"
                >
                  신청 목록 새로고침
                </button>
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[#8A8378]">
                손님이 공고 카드에서 [이 공고 분석·자문 신청]으로 남긴 신청입니다. 이 화면은 사장님만 볼 수 있습니다.
              </p>
              {appsError ? (
                <p className="mt-2 rounded-xl bg-[#FDECEC] px-3 py-2 text-[12.5px] font-semibold text-[#B3261E]">{appsError}</p>
              ) : null}
              {appsStorageError ? (
                <p className="mt-2 rounded-xl bg-[#FFF7E6] px-3 py-2 text-[12.5px] font-medium text-[#8A5A00]">
                  저장소 연결이 잠시 불안정합니다({appsStorageError}). 목록이 비어 보이면 [신청 목록 새로고침]을
                  한 번 더 눌러 주세요. 저장은 연결이 회복된 뒤에만 이뤄져 기존 신청이 지워지지 않습니다.
                </p>
              ) : null}

              {apps.length === 0 ? (
                <p className="mt-3 rounded-2xl border border-dashed border-[#D8CFC0] bg-white px-4 py-6 text-center text-sm text-[#8A8378]">
                  아직 신청이 없습니다. 신청이 들어오면 여기에 표시됩니다.
                </p>
              ) : (
                <div className="mt-3 flex flex-col gap-3">
                  {apps.map((app) => (
                    <div key={app.id} className="rounded-2xl border border-[#E0D6C4] bg-white p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-[15px] font-extrabold text-[#1C1917]">{app.company}</p>
                          <p className="mt-0.5 text-[12.5px] text-[#6B6459]">
                            담당 {app.manager} · {app.contact}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[12px] text-[#8A8378]">
                            {new Date(app.createdAt).toLocaleString("ko-KR", { hour12: false })}
                          </p>
                          <span
                            className={`mt-1 inline-block rounded-md border px-2 py-0.5 text-[11.5px] font-extrabold ${settleTone(app.settleStatus)}`}
                          >
                            {app.settleStatus}
                          </span>
                          <label className="mt-1 flex items-center justify-end gap-1 text-[12px] font-bold text-[#6B6459]">
                            상태
                            <select
                              value={app.status}
                              onChange={(e) => void patchApp(app, { status: e.target.value })}
                              disabled={appsBusyId === app.id}
                              className="rounded-lg border border-[#D8CFC0] bg-[#FBFAF7] px-2 py-1 text-[12.5px] font-bold text-[#1C1917]"
                            >
                              {(appStatuses.length ? appStatuses : [app.status]).map((status) => (
                                <option key={status} value={status}>
                                  {status}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                      </div>

                      <div className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-[12.5px] text-[#3F3A33] sm:grid-cols-2">
                        <p>
                          <span className="font-bold text-[#6B6459]">사업자등록번호</span>{" "}
                          <span className="tabular-nums">{showBizNo(app.bizNo)}</span>
                        </p>
                        <p>
                          <span className="font-bold text-[#6B6459]">면허·업종</span> {app.license || "-"}
                        </p>
                        <p>
                          <span className="font-bold text-[#6B6459]">공고번호</span> {app.noticeNo || "-"}
                        </p>
                        <p>
                          <span className="font-bold text-[#6B6459]">참여금</span> 약정{" "}
                          {won(app.feeAmount ?? app.feeTotal)}원 · 계약금 5%{" "}
                          <strong>{won(app.contract5 ?? app.deposit10 ?? app.depositAmount)}원</strong> / 잔금 95%{" "}
                          <strong>{won(app.balance95 ?? app.balance90 ?? app.balanceAmount)}원</strong>
                        </p>
                        <p className="sm:col-span-2">
                          <span className="font-bold text-[#6B6459]">공고명</span> {app.noticeName || "-"}
                        </p>
                        <p className="sm:col-span-2">
                          <span className="font-bold text-[#6B6459]">추정가격</span>{" "}
                          {app.estimatedPrice && app.estimatedPrice > 0 ? (
                            <span className="tabular-nums">
                              {won(app.estimatedPrice)}원의 0.1%로 계산
                            </span>
                          ) : (
                            <span className="text-[#8A8378]">공고 금액 미기재 · 기본/최소 약정금</span>
                          )}
                        </p>
                        {app.memo ? (
                          <p className="sm:col-span-2 whitespace-pre-wrap">
                            <span className="font-bold text-[#6B6459]">신청 메모</span> {app.memo}
                          </p>
                        ) : null}
                        <div className="sm:col-span-2 rounded-xl border border-[#D8CFC0] bg-white p-2.5">
                          <p className="text-[11.5px] font-bold text-[#6B6459]">
                            계약 동의·서명{" "}
                            {app.contractAgreedAt
                              ? `· ${new Date(app.contractAgreedAt).toLocaleString("ko-KR", { hour12: false })}`
                              : "· 예전 신청(서명 기록 없음)"}
                            {app.signerName ? ` · 서명자 ${app.signerName}` : ""}
                            {app.contractVersion ? ` · 계약서 ${app.contractVersion}` : ""}
                          </p>
                          <p className="mt-1 text-[11px] font-semibold leading-relaxed text-[#9F1239]">
                            계약금은 소멸성이며 입찰에 떨어지더라도 입찰 참여수수료로 대체됩니다. 미낙찰·취소 시에도
                            환불되지 않습니다.
                          </p>
                          {app.signatureDataUrl ? (
                            <img
                              src={app.signatureDataUrl}
                              alt="신청자 계약 서명"
                              className="mt-2 h-24 w-full max-w-sm rounded-lg border border-dashed border-[#A3988B] bg-white object-contain"
                            />
                          ) : null}
                        </div>
                      </div>

                      <div className="mt-3 rounded-xl border border-[#EFE8DA] bg-[#FBF8F1] p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <p className="text-[11.5px] font-bold text-[#6B6459]">참여금 정산 · 원클릭 기록</p>
                          <button
                            type="button"
                            onClick={() => void lookupBidResult(app)}
                            disabled={resultBusy === app.id}
                            className="min-h-[36px] rounded-lg border border-[#5F574F] bg-[#5F574F] px-2.5 py-1.5 text-[11.5px] font-bold text-[#FAF8F5] hover:bg-[#4A433C] disabled:opacity-60"
                          >
                            {resultBusy === app.id ? "조회 중…" : "🔍 개찰결과 조회"}
                          </button>
                        </div>
                        <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                          {SETTLE_ACTIONS.map((action) => {
                            const active = app.settleStatus === action.value;
                            return (
                              <button
                                key={action.value}
                                type="button"
                                onClick={() => void settleApp(app, action.value)}
                                disabled={appsBusyId === app.id}
                                className={`min-h-[40px] rounded-lg border px-2 py-1.5 text-[11.5px] font-bold leading-tight transition-colors disabled:opacity-50 ${
                                  action.danger
                                    ? active
                                      ? "border-[#9F1239] bg-[#9F1239] text-white"
                                      : "border-[#BE123C]/40 bg-white text-[#9F1239] hover:bg-[#FECDD3]"
                                    : active
                                      ? "border-[#059669] bg-[#059669] text-white"
                                      : "border-[#D8CFC0] bg-white text-[#3F3A33] hover:border-[#059669]"
                                }`}
                              >
                                {action.danger ? `🚨 ${action.label}` : action.label}
                                {active ? " ✓" : ""}
                              </button>
                            );
                          })}
                        </div>
                        {results[app.id] ? (
                          <div
                            className={`mt-2 rounded-xl border px-2.5 py-2 text-[11.5px] leading-relaxed ${resultTone(
                              results[app.id].status,
                            )}`}
                          >
                            <p className="font-extrabold">{results[app.id].message}</p>
                            {results[app.id].winner ? (
                              <p className="mt-0.5 font-medium">
                                최종낙찰 {results[app.id].winner?.company || "-"} · 사업자번호{" "}
                                {showBizNo(results[app.id].winner?.bizNo || "")} · 낙찰금액{" "}
                                {won(results[app.id].winner?.amount)}원
                                {results[app.id].winner?.rate ? ` · 낙찰률 ${results[app.id].winner?.rate}%` : ""}
                                {results[app.id].winner?.openedAt ? ` · 개찰 ${results[app.id].winner?.openedAt}` : ""}
                              </p>
                            ) : null}
                            {results[app.id].status === "won" ? (
                              <button
                                type="button"
                                onClick={() => void settleApp(app, "낙찰 · 잔금 95% 완납")}
                                className="mt-1.5 min-h-[34px] rounded-lg border border-[#059669]/50 bg-white px-2.5 py-1 text-[11px] font-bold text-[#064E3B]"
                              >
                                이 결과로 ‘낙찰 · 잔금 95% 완납’ 기록
                              </button>
                            ) : null}
                            {results[app.id].status === "lost" ? (
                              <button
                                type="button"
                                onClick={() => void settleApp(app, "미낙찰 · 계약금 환불 불가 종료")}
                                className="mt-1.5 min-h-[34px] rounded-lg border border-[#F59E0B]/60 bg-white px-2.5 py-1 text-[11px] font-bold text-[#92400E]"
                              >
                                이 결과로 ‘미낙찰 · 계약금 환불 불가 종료’ 기록
                              </button>
                            ) : null}
                            {results[app.id].links?.length ? (
                              <div className="mt-1.5 flex flex-col gap-1">
                                {results[app.id].links?.map((link) => (
                                  <a
                                    key={link.url}
                                    href={link.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[11px] font-bold underline underline-offset-2"
                                  >
                                    {link.label} ↗
                                  </a>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                        <p className="mt-1.5 text-[10.5px] leading-relaxed text-[#8A8378]">
                          단추를 누르면 정산 상태만 기록됩니다. 실제 입금을 확인한 뒤 누르세요. 계약금은 소멸성이며 입찰에 떨어지더라도 입찰 참여수수료로 대체되어 환불되지 않습니다.
                          {" "}
                          {app.depositConfirmedAt ? `· 계약금 확인 ${new Date(app.depositConfirmedAt).toLocaleDateString("ko-KR")}` : ""}
                          {app.refundedAt ? ` · 미낙찰 종료 ${new Date(app.refundedAt).toLocaleDateString("ko-KR")}` : ""}
                          {app.settledAt ? ` · 완납 ${new Date(app.settledAt).toLocaleDateString("ko-KR")}` : ""}
                          {app.blockedAt ? ` · 차단 ${new Date(app.blockedAt).toLocaleDateString("ko-KR")}` : ""}
                        </p>
                        {app.depositDeclaredAt && !app.depositConfirmedAt ? (
                          <div className="mt-2 rounded-xl border border-[#F59E0B]/60 bg-[#FEF3C7]/70 px-2.5 py-2">
                            <p className="text-[11.5px] font-extrabold leading-relaxed text-[#92400E]">
                              ⚡ 입금 신고·자동 개방됨 (사장님 확인 전) · {new Date(app.depositDeclaredAt).toLocaleString("ko-KR", { hour12: false })}
                              {app.depositDeclaredAmount ? ` · 신고 금액 ${won(app.depositDeclaredAmount)}원` : ""}
                              {app.depositDeclaredName ? ` · 입금자명 ${app.depositDeclaredName}` : ""}
                            </p>
                            <p className="mt-0.5 text-[10.5px] font-medium leading-relaxed text-[#92400E]">
                              통장에서 실제 입금을 확인하세요. 입금이 맞으면 위 ‘계약금 5% 확인’을, 허위 신고면 아래 개방 취소를 누르세요.
                            </p>
                            {app.autoUnlockedAt && !app.unlockRevokedAt ? (
                              <button type="button" disabled={appsBusyId === app.id}
                                onClick={() => { if (window.confirm("허위 신고로 보고 자동 개방을 취소할까요? 추천 예상가가 다시 잠깁니다.")) void patchApp(app, { revokeUnlock: true }); }}
                                className="mt-1.5 min-h-[36px] rounded-lg border border-[#BE123C]/50 bg-white px-2.5 py-1.5 text-[11px] font-extrabold text-[#9F1239] disabled:opacity-50">
                                허위 신고 — 자동 개방 취소
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                        {app.unlockRevokedAt ? (
                          <p className="mt-2 rounded-xl border border-[#BE123C]/40 bg-[#FECDD3]/50 px-2.5 py-2 text-[11px] font-extrabold text-[#9F1239]">
                            자동 개방 취소됨 · {new Date(app.unlockRevokedAt).toLocaleString("ko-KR", { hour12: false })} (입금 확인 시 다시 열립니다)
                          </p>
                        ) : null}
                      </div>

                      {/* 🎯 추천 예상가 입력·전달 */}
                      <div className="mt-3 rounded-xl border border-[#059669]/35 bg-[#F0FDF4]/70 p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <p className="text-[11.5px] font-extrabold text-[#064E3B]">🎯 추천 예상가 · 분석 메모</p>
                          <p className="text-[10.5px] font-medium text-[#047857]">
                            {app.recommendedUpdatedAt
                              ? `저장 ${new Date(app.recommendedUpdatedAt).toLocaleString("ko-KR", { hour12: false })}`
                              : "아직 저장 전"}
                          </p>
                        </div>
                        <div className="mt-1.5 flex flex-col gap-1.5 sm:flex-row sm:items-center">
                          <label className="flex flex-1 flex-col gap-0.5">
                            <span className="text-[10px] font-bold text-[#3F3A33]">추천 예상가(원)</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={priceValueOf(app)}
                              onChange={(e) =>
                                setPriceDrafts((prev) => ({
                                  ...prev,
                                  [app.id]: e.target.value.replace(/[^0-9]/g, ""),
                                }))
                              }
                              placeholder="예: 87745000"
                              className="w-full rounded-lg border border-[#D8CFC0] bg-white px-2.5 py-2 text-[13px] font-bold tabular-nums outline-none focus:border-[#059669]"
                            />
                          </label>
                          <div className="flex gap-1.5 sm:pt-3.5">
                            <button
                              type="button"
                              onClick={() => autoFillRecommend(app)}
                              className="min-h-[38px] rounded-lg border border-[#059669]/40 bg-[#D1FAE5] px-2.5 py-1.5 text-[11.5px] font-bold text-[#064E3B] hover:bg-[#A7F3D0]"
                              title={`추정가격 × 낙찰하한율 ${BID_FLOOR_RATE}% 참고치`}
                            >
                              자동 채우기
                            </button>
                            <button
                              type="button"
                              onClick={() => void saveRecommend(app)}
                              disabled={recBusyId === app.id || appsBusyId === app.id}
                              className="min-h-[38px] rounded-lg px-3 py-1.5 text-[11.5px] font-bold text-white disabled:opacity-60"
                              style={{ backgroundColor: accent }}
                            >
                              {recBusyId === app.id ? "저장 중…" : "저장"}
                            </button>
                          </div>
                        </div>
                        <label className="mt-1.5 flex flex-col gap-0.5">
                          <span className="text-[10px] font-bold text-[#3F3A33]">분석 메모</span>
                          <input
                            type="text"
                            value={noteValueOf(app)}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({ ...prev, [app.id]: e.target.value }))
                            }
                            placeholder="예: 하한율 87.745% 기준, 경쟁 여유 0.3% 반영 권장"
                            className="w-full rounded-lg border border-[#D8CFC0] bg-white px-2.5 py-2 text-[12.5px] outline-none focus:border-[#059669]"
                          />
                        </label>
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5">
                          <p className="text-[10.5px] font-bold tabular-nums text-[#064E3B]">
                            {Number(priceValueOf(app).replace(/[^0-9]/g, "")) > 0
                              ? `추천 예상가 ${won(Number(priceValueOf(app).replace(/[^0-9]/g, "")))}원`
                              : "추천 예상가를 적고 저장해 주세요."}
                          </p>
                          {app.recommendedPrice && app.recommendedPrice > 0 ? (
                            <a
                              href={recommendSmsLink(app)}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#059669] px-2.5 py-1.5 text-[11.5px] font-bold text-white hover:bg-[#047857]"
                            >
                              📩 문자로 예상가 보내기
                            </a>
                          ) : (
                            <span className="text-[10.5px] font-medium text-[#047857]">
                              저장하면 문자 보내기 버튼이 열립니다.
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-[10px] leading-relaxed text-[#047857]">
                          자동 채우기 = 공고 추정가격 × 낙찰하한율 {BID_FLOOR_RATE}%(사정률 100% 가정) 참고치.
                          보내기 전 꼭 확인·수정하세요. 문자에는 “{RECOMMEND_DISCLAIMER}” 문구가 함께 들어갑니다.
                        </p>
                      </div>

                      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={memoDrafts[app.id] ?? app.adminMemo}
                          onChange={(e) => setMemoDrafts((prev) => ({ ...prev, [app.id]: e.target.value }))}
                          placeholder="관리자 메모 (상담 내용·약정 조건 등)"
                          className="w-full flex-1 rounded-xl border border-[#D8CFC0] bg-[#FBFAF7] px-3 py-2 text-[13px] outline-none focus:border-[#059669]"
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void patchApp(app, { adminMemo: memoDrafts[app.id] ?? app.adminMemo })
                            }
                            disabled={appsBusyId === app.id}
                            className="rounded-xl px-3 py-2 text-[12.5px] font-bold text-white disabled:opacity-50"
                            style={{ backgroundColor: accent }}
                          >
                            메모 저장
                          </button>
                          <button
                            type="button"
                            onClick={() => void removeApp(app)}
                            disabled={appsBusyId === app.id}
                            className="rounded-xl border border-[#D8CFC0] bg-[#FBFAF7] px-3 py-2 text-[12.5px] font-bold text-[#B3261E] disabled:opacity-50"
                          >
                            삭제
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="mt-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold tracking-tight">
                  🚫 미납 차단 업체 목록{" "}
                  <span className="text-[13px] font-bold text-[#8A8378]">({blocks.length}곳)</span>
                </h2>
                <button
                  type="button"
                  onClick={() => void loadApps()}
                  className="rounded-xl border border-[#D8CFC0] bg-white px-3 py-2 text-[13px] font-bold text-[#3F3A33]"
                >
                  차단 목록 새로고침
                </button>
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[#8A8378]">
                잔금 95%를 내지 않은 업체가 영구 등록되는 곳입니다. 여기에 있는 업체명·사업자등록번호로는
                새 입찰 자문 신청이 서버에서 거부(403)됩니다. 차단 해제하면 다시 신청할 수 있습니다.
              </p>

              <div className="mt-3 rounded-2xl border border-[#E0D6C4] bg-white p-4">
                <p className="text-[12.5px] font-bold text-[#3F3A33]">직접 차단 등록 (선택)</p>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_160px_1fr_auto]">
                  <input
                    type="text"
                    value={blockDraft.company}
                    onChange={(e) => setBlockDraft((prev) => ({ ...prev, company: e.target.value }))}
                    placeholder="업체명"
                    className="rounded-xl border border-[#D8CFC0] bg-[#FBFAF7] px-3 py-2 text-[13px] outline-none focus:border-[#059669]"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    value={blockDraft.bizNo}
                    onChange={(e) => setBlockDraft((prev) => ({ ...prev, bizNo: e.target.value }))}
                    placeholder="사업자번호 10자리"
                    className="rounded-xl border border-[#D8CFC0] bg-[#FBFAF7] px-3 py-2 text-[13px] tabular-nums outline-none focus:border-[#059669]"
                  />
                  <input
                    type="text"
                    value={blockDraft.reason}
                    onChange={(e) => setBlockDraft((prev) => ({ ...prev, reason: e.target.value }))}
                    placeholder="사유 (예: 잔금 95% 미납)"
                    className="rounded-xl border border-[#D8CFC0] bg-[#FBFAF7] px-3 py-2 text-[13px] outline-none focus:border-[#059669]"
                  />
                  <button
                    type="button"
                    onClick={() => void addBlockManually()}
                    disabled={blockBusy === "new"}
                    className="min-h-[40px] rounded-xl border border-[#BE123C]/40 bg-white px-3 py-2 text-[12.5px] font-bold text-[#9F1239] disabled:opacity-50"
                  >
                    차단 등록
                  </button>
                </div>
              </div>

              {blocks.length === 0 ? (
                <p className="mt-3 rounded-2xl border border-dashed border-[#D8CFC0] bg-white px-4 py-6 text-center text-sm text-[#8A8378]">
                  차단된 업체가 없습니다.
                </p>
              ) : (
                <div className="mt-3 overflow-x-auto rounded-2xl border border-[#E0D6C4] bg-white">
                  <table className="w-full min-w-[620px] border-collapse text-left">
                    <thead>
                      <tr className="bg-[#F3EEE3] text-[13px] font-bold text-[#5B554C]">
                        <th className="px-4 py-3">업체명</th>
                        <th className="px-4 py-3">사업자등록번호</th>
                        <th className="px-4 py-3">사유</th>
                        <th className="px-4 py-3">차단일</th>
                        <th className="px-4 py-3 text-right">관리</th>
                      </tr>
                    </thead>
                    <tbody>
                      {blocks.map((block) => (
                        <tr key={block.id} className="text-[13.5px] text-[#3F3A33]">
                          <td className="border-t border-[#EFE8DA] px-4 py-3 font-bold">
                            {block.company || "-"}
                          </td>
                          <td className="border-t border-[#EFE8DA] px-4 py-3 tabular-nums">
                            {showBizNo(block.bizNo)}
                          </td>
                          <td className="border-t border-[#EFE8DA] px-4 py-3">{block.reason || "-"}</td>
                          <td className="border-t border-[#EFE8DA] px-4 py-3 text-[12.5px] text-[#6B6459]">
                            {new Date(block.blockedAt).toLocaleDateString("ko-KR")}
                          </td>
                          <td className="border-t border-[#EFE8DA] px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => void unblock(block)}
                              disabled={blockBusy === block.id}
                              className="rounded-lg border border-[#D8CFC0] bg-[#FBFAF7] px-3 py-1.5 text-[12.5px] font-bold text-[#064E3B] disabled:opacity-50"
                            >
                              차단 해제
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <p className="mt-6 rounded-2xl border border-[#E6DCC8] bg-[#FFFBF0] px-4 py-3.5 text-[13px] leading-relaxed text-[#7A6A3A]">
              ※ {stats.note}
              <br />※ 방문자는 같은 날 같은 인터넷 주소(IP)를 1명으로 세는 추정치입니다. 기록 시작: {dateLabel(stats.allTime.firstRecordDate)}
            </p>
          </>
        ) : (
          <p className="mt-8 text-[15px] text-[#6B6459]">통계를 불러오는 중입니다…</p>
        )}
      </div>
    </div>
  );
}
