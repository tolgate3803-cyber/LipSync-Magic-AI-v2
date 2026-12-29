/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BID_CONTRACT_NON_REFUNDABLE_TEXT,
  BID_CONTRACT_RECOMMEND_TEXT,
  BID_CONTRACT_VERSION,
  BID_FEE_DEFAULT,
  BID_FEE_MAX,
  BID_FEE_MIN,
  BID_FEE_RULE_TEXT,
  resolveBidFee,
} from '@/bid-fee';
import {
  RECOMMEND_DISCLAIMER_LONG,
} from '@/recommend';
import { ACCOUNT_HOLDER, BANK_ACCOUNT, BANK_NAME } from '../lib/excelOrder';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Home,
  Info,
  Layers,
  Loader2,
  RefreshCw,
  ScanLine,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
  X,
  Zap,
} from 'lucide-react';

/* =========================================================================
 * 🏛️ 입찰 공고 · 투찰가 계산기
 *  - 투찰가(입찰금액) 계산기: 기초금액 × 사정률 → 예정가격, × 낙찰하한율 → 하한가
 *  - 나라장터(G2B) 입찰공고 조회: 공공데이터포털 조달청_나라장터 입찰공고정보서비스
 *  - 주요 입찰 사이트 바로가기 + 입찰 참여 4단계 가이드
 * ========================================================================= */

interface BiddingToolsSectionProps {
  /** ①+② 예상 총 사업 비용 (현재 계산된 견적 총액) */
  quoteTotal: number;
  /** ① 순수 공사비 최종 합계 */
  quoteDirectCost: number;
}

type BizType = 'all' | 'cnstwk' | 'servc';

interface BidNotice {
  key: string;
  name: string;
  no: string;
  ord: string;
  instt: string;
  demand: string;
  price: number;
  closeAt: string;
  url: string;
  biz: 'cnstwk' | 'servc';
  /** 공고 종류: 등록공고 · 변경공고 · 취소공고 */
  kind: string;
}

/** 공공데이터포털 인증키는 이 브라우저(localStorage)에만 저장한다. */
const DATA_KEY_STORAGE = 'sb_data_go_kr_service_key';

/**
 * 참여 약정금은 공고의 추정가격에서 자동 계산합니다(0.1%, 천 원 단위, 5만~100만 원).
 * 규칙은 bid-fee.ts 한 곳에 있고 화면·서버가 함께 씁니다.
 */

/** 사업자등록번호를 123-45-67890 모양으로 보여 준다(저장은 숫자만). */
const formatBizNo = (value: string) => {
  const digits = value.replace(/[^0-9]/g, '').slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
};

/**
 * 조달청_나라장터 입찰공고정보서비스 (2026-11 기준 운영 오퍼레이션)
 * 브라우저에서 공공데이터포털을 직접 부르면 CORS·키 노출 문제가 있어,
 * 같은 서버의 /api/bids 프록시를 거쳐 조회한다.
 */
const G2B_PROXY_PATH = '/api/bids';

/** 인증키 발급 안내 페이지 (조달청_나라장터 입찰공고정보서비스) */
const DATA_GO_KR_PAGE = 'https://www.data.go.kr/data/15129394/openapi.do';
/** 나라장터 (메인 화면에 입찰공고 검색 폼이 있습니다. 사이트가 주소로 검색어를 받지 않아 키워드는 복사해 붙여넣습니다.) */
const G2B_LIST_URL = 'https://www.g2b.go.kr';

const FLOOR_PRESETS: number[] = [87.745, 86.745, 89.745];
const MARGIN_PRESETS: number[] = [0, 0.1, 0.3];

const SITE_LINKS = [
  {
    name: '나라장터 (G2B)',
    url: 'https://www.g2b.go.kr',
    sub: '공공 건축·설계·토목 입찰',
    icon: Building2,
  },
  {
    name: 'K-APT 공동주택관리정보시스템',
    url: 'https://www.k-apt.go.kr',
    sub: '아파트 유지·보수 입찰',
    icon: Home,
  },
  {
    name: 'LH 전자조달',
    url: 'https://ebid.lh.or.kr',
    sub: '한국토지주택공사 발주',
    icon: Layers,
  },
  {
    name: '한국전력 전자조달',
    url: 'https://srm.kepco.net',
    sub: '전력·시설 공사 입찰',
    icon: Zap,
  },
];

const BID_STEPS = [
  {
    title: '① 사업자·공동인증서 준비',
    body: '사업자등록증과 공동인증서(전자입찰용)를 준비하고 나라장터 이용자 등록을 마칩니다.',
  },
  {
    title: '② 나라장터 업체 등록',
    body: '업종코드(건축·토목·설계 등)와 시공능력·면허 정보를 등록해 참가 자격을 갖춥니다.',
  },
  {
    title: '③ 적정 투찰가 계산',
    body: '공고문의 기초금액·사정률·낙찰하한율을 확인해 위 계산기로 투찰가를 정합니다.',
  },
  {
    title: '④ 마감 전 인증서로 전자투찰',
    body: '마감 1~2시간 전에 미리 접속해 인증서로 투찰하고, 투찰 결과를 반드시 확인합니다.',
  },
];

const pad2 = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
const won = (n: number) => Math.round(n).toLocaleString('ko-KR');
const eokText = (n: number) =>
  (n / 100000000).toLocaleString('ko-KR', { maximumFractionDigits: 2 });
const digitsOnly = (s: string) => s.replace(/[^0-9]/g, '');
const fmtAmount = (s: string) => digitsOnly(s).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const toNumber = (v: unknown) => {
  const n = Number(String(v ?? '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/** "2026-12-10 14:00:00" · "20261210140000" 등을 "2026-12-10 14:00" 로 */
const formatCloseAt = (raw: string) => {
  const d = digitsOnly(raw);
  if (d.length >= 12) {
    return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)} ${d.slice(8, 10)}:${d.slice(10, 12)}`;
  }
  return raw || '-';
};

const closeTimestamp = (raw: string) => {
  const d = digitsOnly(raw);
  if (d.length >= 12) {
    return new Date(
      Number(d.slice(0, 4)),
      Number(d.slice(4, 6)) - 1,
      Number(d.slice(6, 8)),
      Number(d.slice(8, 10)),
      Number(d.slice(10, 12)),
    ).getTime();
  }
  return 0;
};

const pickField = (obj: unknown, keys: string[]): string => {
  if (!obj || typeof obj !== 'object') return '';
  const record = obj as Record<string, unknown>;
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') return String(value);
  }
  return '';
};

const toNotice = (item: unknown, biz: 'cnstwk' | 'servc'): BidNotice => {
  const no = pickField(item, ['bidNtceNo']);
  const ord = pickField(item, ['bidNtceOrd']);
  const name = pickField(item, ['bidNtceNm']);
  return {
    key: `${biz}-${no}-${ord}-${name}`.slice(0, 120),
    name,
    no,
    ord,
    instt: pickField(item, ['ntceInsttNm', 'dminsttNm']),
    demand: pickField(item, ['dminsttNm']),
    price: toNumber(pickField(item, ['presmptPrce', 'mainCnsttyPresmptPrce', 'bdgtAmt', 'asignBdgtAmt'])),
    closeAt: pickField(item, ['bidClseDt', 'opengDt', 'rgstDt']),
    url: pickField(item, ['bidNtceDtlUrl', 'bidNtceUrl', 'ntceDtlUrl']),
    biz,
    kind: pickField(item, ['ntceKindNm']),
  };
};

const parseNoticesFromJson = (raw: unknown, biz: 'cnstwk' | 'servc'): BidNotice[] => {
  const root = raw as Record<string, any> | null;
  if (!root) return [];

  // 인증키 오류 등 OpenAPI 서비스 오류 응답
  if (root.OpenAPI_ServiceResponse) {
    const header = root.OpenAPI_ServiceResponse.cmmMsgHeader || {};
    throw new Error(
      header.returnAuthMsg || header.errMsg || '공공데이터포털 인증키를 확인해 주세요.',
    );
  }

  const header = root.response?.header;
  const resultCode = header ? String(header.resultCode ?? '') : '00';
  if (header && resultCode !== '00') {
    throw new Error(header.resultMsg ? String(header.resultMsg) : `API 오류 (${resultCode})`);
  }

  let items = root.response?.body?.items;
  if (items && !Array.isArray(items)) items = items.item;
  if (!items) return [];
  const list: unknown[] = Array.isArray(items) ? items : [items];
  return list.map((item) => toNotice(item, biz)).filter((n) => n.name.length > 0);
};

const parseNoticesFromXml = (text: string, biz: 'cnstwk' | 'servc'): BidNotice[] => {
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  const authMsg = doc.querySelector('returnAuthMsg')?.textContent;
  const errMsg = doc.querySelector('errMsg')?.textContent;
  if (authMsg || errMsg) throw new Error(authMsg || errMsg || 'API 오류');
  const nodes = Array.from(doc.getElementsByTagName('item'));
  return nodes
    .map((node) => {
      const record: Record<string, string> = {};
      Array.from(node.children).forEach((child) => {
        record[child.tagName] = child.textContent ?? '';
      });
      return toNotice(record, biz);
    })
    .filter((n) => n.name.length > 0);
};

const requestNotices = async (
  biz: 'cnstwk' | 'servc',
  serviceKey: string,
  keyword: string,
): Promise<BidNotice[]> => {
  const now = new Date();
  const from = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
  const params = new URLSearchParams();
  params.set('pageNo', '1');
  params.set('numOfRows', '40');
  params.set('inqryDiv', '1');
  params.set('inqryBgnDt', `${ymd(from)}0000`);
  params.set('inqryEndDt', `${ymd(now)}2359`);
  params.set('type', 'json');
  if (keyword.trim()) params.set('bidNtceNm', keyword.trim());

  params.set('biz', biz);
  const key = serviceKey.trim();
  if (key) params.set('serviceKey', key);

  let response: Response;
  try {
    response = await fetch(`${G2B_PROXY_PATH}?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new Error('공고 조회 서버에 연결하지 못했습니다. 네트워크 상태를 확인해 주세요.');
  }

  const text = await response.text();
  const trimmed = text.trim();
  if (!response.ok) {
    let message = '공고 조회에 실패했습니다. 잠시 후 다시 시도해 주세요.';
    try {
      const err = JSON.parse(trimmed);
      message = err?.message || err?.error || message;
    } catch {
      /* 본문이 JSON이 아니면 기본 안내 */
    }
    throw new Error(message);
  }
  if (!trimmed) throw new Error('공고 조회 결과가 비어 있습니다. 잠시 후 다시 시도해 주세요.');

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('공고 조회 응답을 해석하지 못했습니다.');
    }
    return parseNoticesFromJson(parsed, biz);
  }
  return parseNoticesFromXml(trimmed, biz);
};

const BizBadge = ({ biz }: { biz: 'cnstwk' | 'servc' }) => (
  <span
    className={cnBadge(
      biz === 'cnstwk'
        ? 'bg-[#D1FAE5] text-[#064E3B] border-[#059669]/30'
        : 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]/40',
    )}
  >
    {biz === 'cnstwk' ? '공사' : '용역'}
  </span>
);

function cnBadge(extra: string) {
  return `shrink-0 text-[10px] font-bold border rounded-md px-1.5 py-0.5 ${extra}`;
}

/** 공고 카드에 붙는 예상 참여금 한 줄 (추정가격의 0.1%, 5만~100만 원) */
const NoticeFeeLine = ({ price }: { price: number }) => {
  const fee = resolveBidFee(price);
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-lg border border-[#059669]/30 bg-[#D1FAE5]/60 px-2.5 py-1.5 text-[10px] font-bold tabular-nums text-[#064E3B]">
      <Wallet size={11} className="shrink-0" />
      <span>
        예상 참여금 약정 <strong>{won(fee.feeTotal)}원</strong> · 계약금 5%{' '}
        <strong>{won(fee.contract5)}원</strong>
      </span>
      <span className="font-medium text-[#047857]">
        {fee.estimatedPrice > 0
          ? `(추정가격 ${won(fee.estimatedPrice)}원의 0.1%)`
          : '(공고 금액 미기재 · 최소 약정금)'}
      </span>
    </p>
  );
};

/** 신청자 본인 조회 결과 한 건 (서버가 본인 일치 건만 돌려준다) */
type LookupItem = {
  ref: string;
  company: string;
  contactMasked: string;
  noticeName: string;
  noticeNo: string;
  createdAt: string;
  status: string;
  settleStatus: string;
  feeTotal: number;
  contract5: number;
  balance95: number;
  contractAgreedAt?: string;
  contractVersion?: string;
  depositConfirmedAt: string;
  refundedAt: string;
  settledAt: string;
  recommendedPrice: number;
  recommendedNote: string;
  recommendedUpdatedAt: string;
  recommendedAuto?: boolean;
  estimatedPrice?: number;
  unlocked?: boolean;
  depositDeclaredAt?: string;
  autoUnlockedAt?: string;
  unlockRevokedAt?: string;
};

/** 정산 상태 색상 */
const settleToneClass = (status: string) => {
  switch (status) {
    case '계약금 5% 확인':
      return 'border-[#059669]/40 bg-[#D1FAE5] text-[#064E3B]';
    case '미낙찰 · 계약금 환불 불가 종료':
      return 'border-[#2563EB]/30 bg-[#DBEAFE] text-[#1E3A8A]';
    case '낙찰 · 잔금 95% 완납':
      return 'border-[#7C3AED]/30 bg-[#EDE9FE] text-[#4C1D95]';
    case '95% 미납 · 차단':
      return 'border-[#BE123C]/40 bg-[#FECDD3] text-[#9F1239]';
    default:
      return 'border-[#D8CFC0] bg-[#F3EEE3] text-[#5B554C]';
  }
};

export default function BiddingToolsSection({
  quoteTotal,
  quoteDirectCost,
}: BiddingToolsSectionProps) {
  /* ---------------------------- 계산기 상태 ---------------------------- */
  const [baseAmount, setBaseAmount] = useState<string>('');
  const [loadedLabel, setLoadedLabel] = useState<string>('');
  const [sRate, setSRate] = useState<string>('100.0');
  const [floorRate, setFloorRate] = useState<string>('87.745');
  const [marginRate, setMarginRate] = useState<string>('0');

  /* ---------------------------- 공고 조회 상태 ---------------------------- */
  const envKey = String(((import.meta as any)?.env?.VITE_G2B_API_KEY as string) || '');
  const [serviceKey, setServiceKey] = useState<string>('');
  const [keyDraft, setKeyDraft] = useState<string>('');
  const [keyOpen, setKeyOpen] = useState<boolean>(false);
  const [keyword, setKeyword] = useState<string>('건축');
  // '건축' 검색 시 용역(방과후·급식 등)이 섞이지 않도록 기본은 공사만 보여 준다. 전체/용역은 버튼으로 전환.
  const [bizType, setBizType] = useState<BizType>('cnstwk');
  const [loading, setLoading] = useState<boolean>(false);
  const [noticeList, setNoticeList] = useState<BidNotice[]>([]);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [searched, setSearched] = useState<boolean>(false);
  const [lastQueriedAt, setLastQueriedAt] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string>('');
  /** 입찰 분석·자문 신청 창 */
  const [applyOpen, setApplyOpen] = useState<boolean>(false);
  const [applyNotice, setApplyNotice] = useState<{ name: string; no: string; price: number } | null>(null);
  const [applyForm, setApplyForm] = useState({
    company: '',
    bizNo: '',
    manager: '',
    contact: '',
    license: '',
    memo: '',
  });
  const [applyAgreed, setApplyAgreed] = useState<boolean>(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string>('');
  const signatureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const signatureDrawingRef = useRef<boolean>(false);
  const [applyBusy, setApplyBusy] = useState<boolean>(false);
  const [applyError, setApplyError] = useState<string>('');
  const [applyBlocked, setApplyBlocked] = useState<boolean>(false);
  const [applyDoneId, setApplyDoneId] = useState<string>('');
  /** 접수 응답으로 돌려받은 확정 참여금(없으면 미리 계산값) */
  const [applyDoneFee, setApplyDoneFee] = useState<{ feeTotal: number; contract5: number; balance95: number } | null>(
    null,
  );
  /** 접수 완료 화면에서 입금자명 안내에 쓸 업체명(폼 초기화 전에 보관) */
  const [applyDoneCompany, setApplyDoneCompany] = useState<string>('');
  const [applyDoneBizNo, setApplyDoneBizNo] = useState<string>('');
  const [applyDoneLast4, setApplyDoneLast4] = useState<string>('');
  const [declareAgree, setDeclareAgree] = useState<boolean>(false);
  const [declareBusy, setDeclareBusy] = useState<boolean>(false);
  const [declareError, setDeclareError] = useState<string>('');
  const [declareDone, setDeclareDone] = useState<{ price: number; note: string; estimatedPrice: number } | null>(null);
  const [lookupDeclareAgree, setLookupDeclareAgree] = useState<Record<string, boolean>>({});
  const [lookupDeclareBusy, setLookupDeclareBusy] = useState<string>('');
  const [lookupDeclareError, setLookupDeclareError] = useState<string>('');
  /** 서버(환경변수)에 인증키가 연결돼 있으면 방문자는 키를 넣지 않아도 조회된다. */
  const [serverKeyReady, setServerKeyReady] = useState<boolean>(false);
  const [keyChecked, setKeyChecked] = useState<boolean>(false);
  const autoRanRef = useRef<boolean>(false);

  /** 내 신청 · 추천 예상가 조회 창 */
  const [lookupOpen, setLookupOpen] = useState<boolean>(false);
  const [lookupForm, setLookupForm] = useState({ bizNo: '', company: '', last4: '' });
  const [lookupBusy, setLookupBusy] = useState<boolean>(false);
  const [lookupError, setLookupError] = useState<string>('');
  const [lookupRows, setLookupRows] = useState<LookupItem[] | null>(null);
  const [lookupDisclaimer, setLookupDisclaimer] = useState<string>(RECOMMEND_DISCLAIMER_LONG);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(DATA_KEY_STORAGE) || '';
      if (saved) {
        setServiceKey(saved);
        setKeyDraft(saved);
      }
    } catch {
      /* localStorage 접근 불가 시 무시 */
    }
  }, []);

  // 서버에 인증키가 준비돼 있는지 확인한다(키 값은 내려오지 않는다).
  // 무료 서버가 잠들었다 깨는 동안 첫 요청이 실패할 수 있어 한 번 더 확인한다.
  useEffect(() => {
    let cancelled = false;
    const check = async (attempt: number): Promise<void> => {
      try {
        const response = await fetch(`${G2B_PROXY_PATH}/status`, {
          headers: { Accept: 'application/json' },
        });
        if (response.ok) {
          const data = (await response.json()) as { serverKey?: boolean };
          if (!cancelled) setServerKeyReady(Boolean(data?.serverKey));
          return;
        }
      } catch {
        /* 아래에서 한 번 더 시도한다. */
      }
      if (cancelled || attempt >= 2) return;
      await new Promise((resolve) => setTimeout(resolve, 2500));
      if (!cancelled) await check(attempt + 1);
    };
    void check(0).finally(() => {
      /* 확인 실패 시에는 방문자 키 입력 방식만 사용한다. */
      if (!cancelled) setKeyChecked(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const effectiveKey = useMemo(() => serviceKey || envKey, [serviceKey, envKey]);
  const hasKey = serverKeyReady || effectiveKey.trim().length > 10;

  const saveKey = () => {
    const value = keyDraft.trim();
    if (!value) {
      setKeyOpen(true);
      return;
    }
    setServiceKey(value);
    try {
      window.localStorage.setItem(DATA_KEY_STORAGE, value);
    } catch {
      /* 저장 실패 시 메모리에만 유지 */
    }
    setKeyOpen(false);
    setErrorMessage('');
  };

  const removeKey = () => {
    setServiceKey('');
    setKeyDraft('');
    setErrorMessage('');
    setNoticeList([]);
    setSearched(false);
    setLastQueriedAt('');
    try {
      window.localStorage.removeItem(DATA_KEY_STORAGE);
    } catch {
      /* 무시 */
    }
  };

  const maskedKey = useMemo(() => {
    const value = effectiveKey.trim();
    if (!value) return '';
    if (value.length <= 12) return `${value.slice(0, 4)}••••`;
    return `${value.slice(0, 6)}••••••${value.slice(-4)}`;
  }, [effectiveKey]);

  /* ---------------------------- 계산 ---------------------------- */
  const base = toNumber(baseAmount);
  const rate = toNumber(sRate);
  const floor = toNumber(floorRate);
  const margin = toNumber(marginRate);

  const plannedPrice = base > 0 ? Math.round((base * rate) / 100) : 0;
  const floorPrice = plannedPrice > 0 ? Math.round((plannedPrice * floor) / 100) : 0;
  const bidPrice = plannedPrice > 0 ? Math.round((plannedPrice * (floor + margin)) / 100) : 0;

  const quoteReady = quoteTotal > 0;
  const diffAmount = quoteReady && bidPrice > 0 ? quoteTotal - bidPrice : 0;
  const diffRate = quoteReady && bidPrice > 0 ? (diffAmount / bidPrice) * 100 : 0;

  const loadQuote = () => {
    if (!quoteReady) return;
    setBaseAmount(fmtAmount(String(Math.round(quoteTotal))));
    setLoadedLabel(
      `AI 스마트 견적의 ①+② 예상 총 사업 비용 ${won(quoteTotal)}원을 기초금액으로 불러왔습니다.`,
    );
  };

  const applyNoticeAmount = (notice: BidNotice) => {
    if (notice.price <= 0) {
      setErrorMessage('이 공고는 추정가격·기초금액 정보가 없습니다. 공고문에서 금액을 확인해 주세요.');
      return;
    }
    setBaseAmount(fmtAmount(String(Math.round(notice.price))));
    setLoadedLabel(
      `공고 "${notice.name}" 의 추정가격 ${won(notice.price)}원을 기초금액으로 넣었습니다.`,
    );
    setErrorMessage('');
  };

  /* ---------------------------- 공고 조회 실행 ---------------------------- */
  const searchNotices = async () => {
    if (!hasKey) {
      setKeyOpen(true);
      setErrorMessage('');
      return;
    }
    setLoading(true);
    setErrorMessage('');
    setSearched(false);
    try {
      const targets: Array<'cnstwk' | 'servc'> =
        bizType === 'all' ? ['cnstwk', 'servc'] : [bizType];
      const collected: BidNotice[] = [];
      for (const target of targets) {
        // 업무구분별 오퍼레이션이 다르므로 순차 호출한다(일일 호출 한도 보호).
        const result = await requestNotices(target, effectiveKey, keyword);
        collected.push(...result);
      }
      // 검색어가 있으면 공고명에 검색어(공백 기준 모든 단어)가 들어간 공고만 남긴다.
      // (업스트림이 검색어를 무시하고 관계없는 공고를 섞어 보내는 경우에도 걸러낸다.)
      const tokens = keyword.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const matched = tokens.length
        ? collected.filter((n) => {
            const name = n.name.replace(/\s+/g, '').toLowerCase();
            return tokens.every((t) => name.includes(t.replace(/\s+/g, '')));
          })
        : collected;
      // 같은 공고번호의 차수(등록·변경·취소)가 여러 건 오면 가장 최근 차수만 남기고,
      // 최신 차수가 취소공고인 공고는 목록에서 뺀다.
      const latestByNo = new Map<string, BidNotice>();
      for (const n of matched) {
        const noKey = `${n.biz}-${n.no || n.key}`;
        const prev = latestByNo.get(noKey);
        if (!prev || Number(n.ord || 0) >= Number(prev.ord || 0)) latestByNo.set(noKey, n);
      }
      const deduped = Array.from(latestByNo.values()).filter((n) => !n.kind.includes('취소'));
      // 마감이 지난 공고는 뒤로 보내고, 아직 열려 있는 공고를 마감 임박 순으로 먼저 보여 준다.
      const nowTs = Date.now();
      const closedAt = (n: BidNotice) => {
        const t = closeTimestamp(n.closeAt);
        return t > 0 && t < nowTs ? t : 0;
      };
      const upcoming = deduped.filter((n) => closedAt(n) === 0);
      const expired = deduped.filter((n) => closedAt(n) > 0);
      upcoming.sort((a, b) => {
        const ta = closeTimestamp(a.closeAt) || Number.MAX_SAFE_INTEGER;
        const tb = closeTimestamp(b.closeAt) || Number.MAX_SAFE_INTEGER;
        return ta - tb;
      });
      expired.sort((a, b) => closedAt(b) - closedAt(a));
      setNoticeList([...upcoming, ...expired].slice(0, 40));
      setSearched(true);
      const now = new Date();
      setLastQueriedAt(
        `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())} ${pad2(now.getHours())}:${pad2(now.getMinutes())}`,
      );
    } catch (error) {
      setNoticeList([]);
      setSearched(true);
      setErrorMessage(error instanceof Error ? error.message : '공고를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  };

  // 서버 키가 연결돼 있으면 방문자가 아무것도 누르지 않아도 최근 공고를 먼저 보여 준다.
  useEffect(() => {
    if (!keyChecked || autoRanRef.current || !hasKey) return;
    autoRanRef.current = true;
    void searchNotices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyChecked, hasKey]);

  const openApply = (notice?: BidNotice) => {
    setApplyNotice(
      notice
        ? {
            name: notice.name,
            no: `${notice.no}${notice.ord ? `-${notice.ord}` : ''}`,
            price: Number.isFinite(notice.price) && notice.price > 0 ? Math.round(notice.price) : 0,
          }
        : null,
    );
    setApplyError('');
    setApplyBlocked(false);
    setApplyAgreed(false);
    setSignatureDataUrl('');
    setApplyDoneId('');
    setApplyDoneFee(null);
    setApplyDoneCompany('');
    setApplyDoneBizNo('');
    setApplyDoneLast4('');
    setDeclareAgree(false);
    setDeclareError('');
    setDeclareDone(null);
    setApplyOpen(true);
  };

  /** 내 신청·추천 예상가 조회 창을 연다(입력값은 남겨 두고 결과만 지운다). */
  const openLookup = () => {
    setLookupOpen(true);
    setLookupError('');
    setLookupRows(null);
  };

  /** 사업자등록번호(또는 업체명) + 연락처 뒤 4자리로 본인 신청을 조회한다. */
  const submitLookup = async () => {
    if (lookupBusy) return;
    const bizNoDigits = lookupForm.bizNo.replace(/[^0-9]/g, '');
    const last4 = lookupForm.last4.replace(/[^0-9]/g, '').slice(0, 4);
    if (bizNoDigits.length !== 10 && lookupForm.company.trim().length < 2) {
      setLookupError('사업자등록번호(숫자 10자리) 또는 업체명 중 하나를 정확히 적어 주세요.');
      return;
    }
    if (last4.length !== 4) {
      setLookupError('신청할 때 적은 연락처 뒷 4자리를 숫자로 적어 주세요.');
      return;
    }
    setLookupBusy(true);
    setLookupError('');
    try {
      const response = await fetch('/api/bidding/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          bizNo: bizNoDigits,
          company: lookupForm.company.trim(),
          contactLast4: last4,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        items?: LookupItem[];
        disclaimer?: string;
        error?: string;
      };
      if (!response.ok || !data?.ok) {
        setLookupRows([]);
        setLookupError(
          data?.error ||
            '조회에 실패했습니다. 사업자등록번호와 연락처 뒷 4자리를 다시 확인해 주세요.',
        );
        return;
      }
      setLookupRows(Array.isArray(data.items) ? data.items : []);
      if (data.disclaimer) setLookupDisclaimer(data.disclaimer);
    } catch {
      setLookupRows([]);
      setLookupError('서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setLookupBusy(false);
    }
  };

  /** 선택한 공고의 추정가격으로 자동 계산한 참여금(계약금 5% 소멸성·환불 불가 · 잔금 95%) */
  const applyFee = useMemo(
    () => resolveBidFee(applyNotice ? applyNotice.price : null),
    [applyNotice],
  );
  const BID_FEE_TOTAL = applyFee.feeTotal;
  const BID_FEE_DEPOSIT = applyFee.contract5;
  const BID_FEE_BALANCE = applyFee.balance95;

  const applyBizDigits = applyForm.bizNo.replace(/[^0-9]/g, '');
  const applyReady =
    applyForm.company.trim().length >= 2 &&
    applyBizDigits.length === 10 &&
    applyForm.manager.trim().length >= 2 &&
    applyForm.contact.replace(/[^0-9]/g, '').length >= 7 &&
    applyAgreed &&
    signatureDataUrl.length > 0;

  const submitApply = async () => {
    if (applyBusy) return;
    setApplyError('');
    if (!applyReady) {
      setApplyError(
        '회사명·사업자등록번호(10자리)·담당자명·연락처를 적고, 계약서에 동의한 뒤 서명해 주세요. 계약금은 소멸성이며 입찰에 떨어지더라도 입찰 참여수수료로 대체되어 환불되지 않습니다.',
      );
      return;
    }
    setApplyBusy(true);
    try {
      const response = await fetch('/api/bidding/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          ...applyForm,
          bizNo: applyBizDigits,
          feeTotal: applyFee.feeTotal,
          estimatedPrice: applyFee.estimatedPrice,
          noticeName: applyNotice?.name || '',
          noticeNo: applyNotice?.no || '',
          contractAgreed: applyAgreed,
          contractVersion: BID_CONTRACT_VERSION,
          signerName: applyForm.manager.trim(),
          signatureDataUrl,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        id?: string;
        error?: string;
        blocked?: boolean;
        feeTotal?: number;
        contract5?: number;
        balance95?: number;
      };
      if (!response.ok || !data?.ok) {
        setApplyBlocked(Boolean(data?.blocked));
        setApplyError(data?.error || '신청을 접수하지 못했습니다. 잠시 후 다시 시도해 주세요.');
        return;
      }
      setApplyBlocked(false);
      setApplyDoneCompany(applyForm.company.trim());
      setApplyDoneBizNo(applyBizDigits);
      setApplyDoneLast4(applyForm.contact.replace(/[^0-9]/g, '').slice(-4));
      setApplyDoneId(data.id || '접수');
      setApplyDoneFee(
        Number.isFinite(Number(data.feeTotal))
          ? {
              feeTotal: Number(data.feeTotal),
              contract5: Number(data.contract5) || Math.round(Number(data.feeTotal) * 0.05),
              balance95:
                Number(data.balance95) ||
                Number(data.feeTotal) - Math.round(Number(data.feeTotal) * 0.05),
            }
          : { feeTotal: applyFee.feeTotal, contract5: applyFee.contract5, balance95: applyFee.balance95 },
      );
      setApplyForm({ company: '', bizNo: '', manager: '', contact: '', license: '', memo: '' });
      setApplyAgreed(false);
      setSignatureDataUrl('');
    } catch {
      setApplyError('서버에 연결하지 못했습니다. 네트워크 상태를 확인해 주세요.');
    } finally {
      setApplyBusy(false);
    }
  };

  /** 계약금 입금 신고 → 관리자 확인 없이 추천 예상가 자동 개방 */
  const declareDeposit = async (payload: Record<string, unknown>) => {
    const response = await fetch('/api/bidding/deposit-declare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      credentials: 'same-origin',
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify(payload),
    });
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean; error?: string; recommendedPrice?: number; recommendedNote?: string; estimatedPrice?: number;
    };
    if (!response.ok || !data?.ok) throw new Error(data?.error || '입금 신고를 접수하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    return data;
  };

  const submitDeclareDone = async () => {
    if (declareBusy || !declareAgree) return;
    setDeclareBusy(true); setDeclareError('');
    try {
      const fee = applyDoneFee || applyFee;
      const data = await declareDeposit({
        id: applyDoneId, bizNo: applyDoneBizNo, company: applyDoneCompany,
        contactLast4: applyDoneLast4, amount: fee.contract5,
        depositorName: `${applyDoneCompany}(입찰계약금)`, declared: true,
      });
      setDeclareDone({ price: Number(data.recommendedPrice) || 0, note: data.recommendedNote || '', estimatedPrice: Number(data.estimatedPrice) || 0 });
    } catch (e) { setDeclareError(e instanceof Error ? e.message : '입금 신고에 실패했습니다.'); }
    finally { setDeclareBusy(false); }
  };

  const submitLookupDeclare = async (item: LookupItem) => {
    if (lookupDeclareBusy || !lookupDeclareAgree[item.ref]) return;
    setLookupDeclareBusy(item.ref); setLookupDeclareError('');
    try {
      await declareDeposit({
        ref: item.ref, bizNo: lookupForm.bizNo.replace(/[^0-9]/g, ''), company: lookupForm.company.trim() || item.company,
        contactLast4: lookupForm.last4, amount: item.contract5,
        depositorName: `${item.company}(입찰계약금)`, declared: true,
      });
      await submitLookup();
    } catch (e) { setLookupDeclareError(e instanceof Error ? e.message : '입금 신고에 실패했습니다.'); }
    finally { setLookupDeclareBusy(''); }
  };

  /** 개방된 공고 추정가격을 투찰가 계산기에 넣고 계산기로 이동 */
  const loadToCalculator = (estimatedPrice: number, noticeName?: string) => {
    if (estimatedPrice > 0) {
      setBaseAmount(fmtAmount(String(Math.round(estimatedPrice))));
      setLoadedLabel(`신청 공고${noticeName ? ` "${noticeName}"` : ''} 추정가격 ${won(estimatedPrice)}원을 기초금액으로 넣었습니다. 추천 예상가를 보고 투찰가를 정해 보세요.`);
    }
    setApplyOpen(false); setLookupOpen(false);
    window.setTimeout(() => document.getElementById('bidding-tools')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  /* ---------------------------- 계약 서명 패드 ---------------------------- */
  const signaturePoint = (event: any) => {
    const canvas = signatureCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };
  const startSignature = (event: any) => {
    const canvas = signatureCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    event.preventDefault();
    canvas.setPointerCapture?.(event.pointerId);
    ctx.strokeStyle = '#1C1917';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const point = signaturePoint(event);
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(point.x + 0.1, point.y + 0.1);
    ctx.stroke();
    signatureDrawingRef.current = true;
  };
  const moveSignature = (event: any) => {
    const canvas = signatureCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !signatureDrawingRef.current) return;
    event.preventDefault();
    const point = signaturePoint(event);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
  };
  const finishSignature = () => {
    const canvas = signatureCanvasRef.current;
    if (!canvas || !signatureDrawingRef.current) return;
    signatureDrawingRef.current = false;
    setSignatureDataUrl(canvas.toDataURL('image/png'));
    setApplyError('');
  };
  const clearSignature = () => {
    const canvas = signatureCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    signatureDrawingRef.current = false;
    setSignatureDataUrl('');
  };

  const copyText = async (text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedKey(text);
      window.setTimeout(() => setCopiedKey((cur) => (cur === text ? '' : cur)), 2000);
    } catch {
      setCopiedKey('');
    }
  };

  const keywordSearchUrl = G2B_LIST_URL;

  return (
    <section id="bidding-tools" className="w-full flex flex-col gap-5 text-left scroll-mt-24">
      {/* ================= 헤더 ================= */}
      <div className="relative overflow-hidden rounded-3xl border border-[#6E655D] bg-[#5F574F] p-5 md:p-6 text-[#FAF8F5]">
        <div className="absolute -right-10 -top-12 h-40 w-40 rounded-full bg-[#059669]/20 blur-2xl pointer-events-none" />
        <div className="relative flex flex-col gap-2">
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-[#6EE7B7]">
            <ScanLine size={14} />
            BID NOTICE &amp; BID PRICE
          </div>
          <h2 className="text-lg md:text-xl font-extrabold leading-snug">
            🏛️ 입찰 공고 조회 · 투찰가 계산기
          </h2>
          <p className="text-xs md:text-[13px] font-medium leading-relaxed text-[#E7E2D8]">
            지금 계산된 견적 금액을 기초금액으로 바로 불러와 예정가격과 적정 투찰금액을 확인하고,
            나라장터 공고를 찾아 금액을 그대로 넘겨받으세요.
          </p>
        </div>
      </div>

      {/* ================= 1. 투찰가 계산기 ================= */}
      <div className="rounded-3xl border border-[#D8CFC0] bg-[#E8E0D2] p-4 sm:p-5 md:p-6 text-[#1C1917]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8CFC0] pb-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="text-[#064E3B]" size={18} />
            <h3 className="text-sm font-bold">투찰가(입찰금액) 계산기</h3>
          </div>
          <span className="text-[10px] font-bold rounded-md border border-[#059669]/40 bg-[#D1FAE5] px-2.5 py-1 text-[#064E3B]">
            예정가격 · 하한가 자동 계산
          </span>
        </div>

        {/* 기초금액 */}
        <div className="mt-4 flex flex-col gap-2">
          <label className="text-[11px] font-bold text-[#302B26]">기초금액 (원)</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                inputMode="numeric"
                value={baseAmount}
                onChange={(e) => {
                  setBaseAmount(fmtAmount(e.target.value));
                  setLoadedLabel('');
                }}
                placeholder="예: 7,669,294,932"
                className="w-full rounded-xl border border-[#D8CFC0] bg-[#EFE9DC] px-3 py-2.5 pr-8 text-sm font-bold tabular-nums text-[#1C1917] outline-none focus:ring-2 focus:ring-[#059669]/40"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-[#A3988B]">
                원
              </span>
            </div>
            <button
              type="button"
              onClick={loadQuote}
              disabled={!quoteReady}
              className="min-h-[44px] shrink-0 rounded-xl border border-[#059669]/40 bg-[#D1FAE5] px-3.5 py-2.5 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#A7F3D0] disabled:cursor-not-allowed disabled:opacity-50"
            >
              현재 견적 금액 불러오기
            </button>
          </div>
          {loadedLabel && (
            <p className="flex items-start gap-1.5 rounded-lg border border-[#059669]/30 bg-[#F7F4EC] px-2.5 py-2 text-[11px] font-medium leading-relaxed text-[#064E3B]">
              <CheckCircle2 size={13} className="mt-0.5 shrink-0" />
              <span>{loadedLabel}</span>
            </p>
          )}
          {quoteReady && !loadedLabel && (
            <p className="text-[10px] font-medium text-[#44403C]">
              현재 견적: ① 순수 공사비 {won(quoteDirectCost)}원 · ①+② 예상 총 사업 비용{' '}
              <strong className="text-[#1C1917]">{won(quoteTotal)}원</strong>
            </p>
          )}
          {!quoteReady && (
            <p className="text-[10px] font-medium text-[#44403C]">
              견적 탭에서 금액을 먼저 산출하면 이 버튼으로 총액을 바로 채울 수 있습니다.
            </p>
          )}
        </div>

        {/* 사정률 */}
        <div className="mt-4 rounded-2xl border border-[#D8CFC0] bg-[#F7F4EC] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-[11px] font-bold text-[#302B26]">사정률 (%)</label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                step="0.1"
                min="90"
                max="110"
                value={sRate}
                onChange={(e) => setSRate(e.target.value)}
                className="w-20 rounded-lg border border-[#D8CFC0] bg-[#EFE9DC] px-2 py-1.5 text-right text-xs font-bold tabular-nums text-[#1C1917] outline-none focus:ring-2 focus:ring-[#059669]/40"
              />
              <span className="text-[11px] font-bold text-[#A3988B]">%</span>
            </div>
          </div>
          <input
            type="range"
            min="95"
            max="105"
            step="0.1"
            value={Math.min(105, Math.max(95, toNumber(sRate)))}
            onChange={(e) => setSRate(e.target.value)}
            className="mt-2 w-full accent-[#059669]"
            aria-label="사정률 조절"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[98, 100, 102].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setSRate(preset.toFixed(1))}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  toNumber(sRate) === preset
                    ? 'border-[#059669] bg-[#059669] text-white'
                    : 'border-[#D8CFC0] bg-[#EFE9DC] text-[#302B26] hover:border-[#059669]'
                }`}
              >
                {preset.toFixed(1)}%
              </button>
            ))}
            <span className="ml-auto self-center text-[10px] font-medium text-[#44403C]">
              98.0 ~ 102.0% 범위에서 조정
            </span>
          </div>
        </div>

        {/* 낙찰하한율 */}
        <div className="mt-3 rounded-2xl border border-[#D8CFC0] bg-[#F7F4EC] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-[11px] font-bold text-[#302B26]">낙찰하한율 (%)</label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                step="0.001"
                value={floorRate}
                onChange={(e) => setFloorRate(e.target.value)}
                className="w-24 rounded-lg border border-[#D8CFC0] bg-[#EFE9DC] px-2 py-1.5 text-right text-xs font-bold tabular-nums text-[#1C1917] outline-none focus:ring-2 focus:ring-[#059669]/40"
              />
              <span className="text-[11px] font-bold text-[#A3988B]">%</span>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {FLOOR_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setFloorRate(preset.toFixed(3))}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold tabular-nums transition-colors ${
                  Math.abs(toNumber(floorRate) - preset) < 0.0005
                    ? 'border-[#059669] bg-[#059669] text-white'
                    : 'border-[#D8CFC0] bg-[#EFE9DC] text-[#302B26] hover:border-[#059669]'
                }`}
              >
                {preset.toFixed(3)}%
              </button>
            ))}
            <div className="ml-auto flex items-center gap-1">
              <span className="text-[10px] font-bold text-[#44403C]">안전마진</span>
              {MARGIN_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setMarginRate(String(preset))}
                  className={`rounded-lg border px-2 py-1 text-[10px] font-bold tabular-nums transition-colors ${
                    Math.abs(toNumber(marginRate) - preset) < 0.0005
                      ? 'border-[#059669] bg-[#D1FAE5] text-[#064E3B]'
                      : 'border-[#D8CFC0] bg-[#EFE9DC] text-[#302B26] hover:border-[#059669]'
                  }`}
                >
                  +{preset}%
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 결과 */}
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#D8CFC0] bg-[#F7F4EC] p-3.5">
            <p className="text-[10px] font-bold text-[#44403C]">예정가격</p>
            <p className="mt-1 text-base font-extrabold tabular-nums text-[#1C1917] break-all">
              {plannedPrice > 0 ? `${won(plannedPrice)}원` : '-'}
            </p>
            <p className="mt-1 text-[10px] font-medium text-[#44403C]">
              기초금액 × 사정률 {toNumber(sRate).toFixed(1)}%
            </p>
          </div>
          <div className="rounded-2xl border border-[#6E655D] bg-[#5F574F] p-3.5">
            <p className="text-[10px] font-bold text-[#A7F3D0]">적정 투찰금액</p>
            <p className="mt-1 text-base font-extrabold tabular-nums text-[#6EE7B7] break-all">
              {bidPrice > 0 ? `${won(bidPrice)}원` : '-'}
            </p>
            <p className="mt-1 text-[10px] font-medium text-[#E7E2D8]">
              낙찰하한가 {floorPrice > 0 ? `${won(floorPrice)}원` : '-'} (하한 {floor.toFixed(3)}%
              {margin > 0 ? ` + 마진 ${margin}%` : ''})
            </p>
          </div>
          <div className="rounded-2xl border border-[#D8CFC0] bg-[#F7F4EC] p-3.5">
            <p className="text-[10px] font-bold text-[#44403C]">내 견적 대비</p>
            {quoteReady && bidPrice > 0 ? (
              <>
                <p
                  className={`mt-1 text-base font-extrabold tabular-nums break-all ${
                    diffAmount >= 0 ? 'text-[#064E3B]' : 'text-[#BE123C]'
                  }`}
                >
                  {diffAmount >= 0 ? '+' : '-'}
                  {won(Math.abs(diffAmount))}원
                </p>
                <p className={`mt-1 text-[10px] font-bold ${diffRate >= 0 ? 'text-[#064E3B]' : 'text-[#BE123C]'}`}>
                  내 견적 {won(quoteTotal)}원 · 투찰가 대비 {diffRate >= 0 ? '여유 ' : '부족 '}
                  {Math.abs(diffRate).toFixed(2)}%
                </p>
              </>
            ) : (
              <p className="mt-1 text-[11px] font-medium text-[#44403C]">
                기초금액과 견적 금액을 넣으면 차이를 계산합니다.
              </p>
            )}
          </div>
        </div>

        {plannedPrice > 0 && (
          <div className="mt-2.5 flex items-start gap-1.5 rounded-xl border border-[#D8CFC0] bg-[#EFE9DC] px-2.5 py-2">
            <Info size={13} className="mt-0.5 shrink-0 text-[#064E3B]" />
            <p className="text-[10px] font-medium leading-relaxed text-[#302B26]">
              예정가격 약 {eokText(plannedPrice)}억 원 · 적정 투찰가 약 {eokText(bidPrice)}억 원.
              낙찰하한가 미만으로 투찰하면 자동 유찰되므로, 공고문의 사정률·낙찰하한율을 반드시
              확인하세요.
            </p>
          </div>
        )}
      </div>

      {/* ================= 2. 나라장터 공고 조회 ================= */}
      <div className="rounded-3xl border border-[#D8CFC0] bg-[#E8E0D2] p-4 sm:p-5 md:p-6 text-[#1C1917]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8CFC0] pb-3">
          <div className="flex items-center gap-2">
            <ScanLine className="text-[#064E3B]" size={18} />
            <h3 className="text-sm font-bold">나라장터(G2B) 입찰공고 실시간 조회</h3>
          </div>
          <span
            className={`text-[10px] font-bold rounded-md border px-2.5 py-1 ${
              hasKey
                ? 'border-[#059669]/40 bg-[#D1FAE5] text-[#064E3B]'
                : 'border-[#A3988B] bg-[#EFE9DC] text-[#44403C]'
            }`}
          >
            {serverKeyReady && !serviceKey.trim()
              ? '실시간 조회 연결됨'
              : hasKey
                ? 'API 키 연결됨'
                : 'API 키 미연결'}
          </span>
        </div>

        {/* API 키 설정 */}
        <div className="mt-3 rounded-2xl border border-[#D8CFC0] bg-[#F7F4EC] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Info size={13} className="shrink-0 text-[#064E3B]" />
              <p className="text-[11px] font-bold text-[#302B26]">
                공공데이터포털(data.go.kr) 일반 인증키
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {hasKey && (
                <span className="rounded-md border border-[#059669]/30 bg-[#D1FAE5] px-2 py-1 text-[10px] font-bold tabular-nums text-[#064E3B]">
                  {maskedKey}
                </span>
              )}
              <button
                type="button"
                onClick={() => setKeyOpen((prev) => !prev)}
                className="rounded-lg border border-[#D8CFC0] bg-[#EFE9DC] px-2.5 py-1 text-[10px] font-bold text-[#064E3B] hover:border-[#059669]"
              >
                {keyOpen ? '닫기' : hasKey ? '키 변경' : '키 입력'}
              </button>
            </div>
          </div>

          {serverKeyReady && (
            <p className="mt-2 text-[10px] font-bold leading-relaxed text-[#064E3B]">
              서버에 공공데이터포털 인증키가 연결되어 있어, 방문자는 키를 입력하지 않아도 나라장터
              실시간 공고를 바로 볼 수 있습니다. 개인 키를 넣으면 그 키가 우선 사용됩니다.
            </p>
          )}

          {keyOpen && (
            <div className="mt-2.5 flex flex-col gap-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  placeholder="공공데이터포털에서 발급받은 일반 인증키(Encoding) 붙여넣기"
                  className="w-full flex-1 rounded-xl border border-[#D8CFC0] bg-[#EFE9DC] px-3 py-2 text-[11px] font-medium text-[#1C1917] outline-none focus:ring-2 focus:ring-[#059669]/40"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={saveKey}
                    className="min-h-[40px] flex-1 rounded-xl bg-[#059669] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#047857] sm:flex-none"
                  >
                    저장
                  </button>
                  {hasKey && (
                    <button
                      type="button"
                      onClick={removeKey}
                      className="min-h-[40px] rounded-xl border border-[#D8CFC0] bg-[#F7F4EC] px-2.5 py-2 text-[11px] font-bold text-[#BE123C] hover:border-[#BE123C]"
                      aria-label="저장된 API 키 삭제"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
              <p className="text-[10px] font-medium leading-relaxed text-[#44403C]">
                키는 이 브라우저(localStorage)에만 저장되며, 조회할 때만 이 사이트 서버를 거쳐
                공공데이터포털로 전달됩니다.{' '}
                <a
                  href={DATA_GO_KR_PAGE}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-[#064E3B] underline underline-offset-2"
                >
                  공공데이터포털에서 무료 키 발급받기
                </a>
              </p>
            </div>
          )}
        </div>

        {/* 키 없음 안내 배너 */}
        {!hasKey && (
          <div className="mt-3 rounded-2xl border border-[#F59E0B]/50 bg-[#FEF3C7] p-3.5">
            <p className="text-[11px] font-bold leading-relaxed text-[#92400E]">
              실시간 공고 자동 조회를 위해 공공데이터포털(data.go.kr) 무료 API 키 연결이 필요합니다.
            </p>
            <p className="mt-1 text-[10px] font-medium leading-relaxed text-[#92400E]">
              키 없이도 아래 버튼으로 나라장터에서 &lsquo;{keyword || '건축'}&rsquo; 공고를 직접
              검색할 수 있습니다. ‘나라장터 열기’를 누르면 나라장터 메인 화면이 열리고,
              ‘공고명’ 칸에 복사한 검색어를 붙여넣어 바로 찾을 수 있습니다. 실제 공고 목록은 키를
              연결한 뒤 자동으로 불러옵니다.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <a
                href={keywordSearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#059669] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#047857]"
              >
                <ExternalLink size={13} />
                나라장터 열기
              </a>
              <button
                type="button"
                onClick={() => void copyText(keyword || '건축')}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#F59E0B]/60 bg-[#F7F4EC] px-3 py-2 text-[11px] font-bold text-[#92400E] hover:border-[#F59E0B]"
              >
                {copiedKey === (keyword || '건축') ? <Check size={13} /> : <Copy size={13} />}
                검색어 &lsquo;{keyword || '건축'}&rsquo; 복사
              </button>
              <a
                href={DATA_GO_KR_PAGE}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#F59E0B]/60 bg-[#F7F4EC] px-3 py-2 text-[11px] font-bold text-[#92400E] hover:border-[#F59E0B]"
              >
                <FileSpreadsheet size={13} />
                API 키 발급 안내
              </a>
            </div>
          </div>
        )}

        {/* 검색 조건 */}
        <div className="mt-3 flex flex-col gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all' as BizType, label: '전체' },
                { id: 'cnstwk' as BizType, label: '공사' },
                { id: 'servc' as BizType, label: '용역' },
              ]
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setBizType(option.id)}
                className={`rounded-lg border px-3 py-1.5 text-[11px] font-bold transition-colors ${
                  bizType === option.id
                    ? 'border-[#059669] bg-[#059669] text-white'
                    : 'border-[#D8CFC0] bg-[#EFE9DC] text-[#302B26] hover:border-[#059669]'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void searchNotices();
                }
              }}
              placeholder="검색어 (예: 건축, 설계, 리모델링)"
              className="w-full flex-1 rounded-xl border border-[#D8CFC0] bg-[#EFE9DC] px-3 py-2.5 text-sm font-semibold text-[#1C1917] outline-none focus:ring-2 focus:ring-[#059669]/40"
            />
            <button
              type="button"
              onClick={() => void searchNotices()}
              disabled={loading}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#059669] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#047857] disabled:cursor-wait disabled:opacity-70"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              {loading ? '조회 중…' : '공고 조회'}
            </button>
          </div>
          <p className="text-[10px] font-medium text-[#44403C]">
            최근 7일간 게시된 입찰공고를 공고명으로 검색합니다. (공공데이터포털 조회기간 제한 7일)
            {lastQueriedAt ? ` · 마지막 조회 ${lastQueriedAt}` : ''}
          </p>
          <button
            type="button"
            onClick={() => openApply()}
            className="mt-1 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#5F574F]/40 bg-[#F7F4EC] px-3 py-2 text-[11px] font-bold text-[#302B26] hover:border-[#5F574F]"
          >
            <Building2 size={13} />
            업체 제휴 · 입찰 분석·투찰가 자문 상담 신청
          </button>
          <button
            type="button"
            onClick={() => openLookup()}
            className="mt-1 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#059669]/40 bg-white px-3 py-2 text-[11px] font-bold text-[#064E3B] hover:bg-[#D1FAE5]"
          >
            <Search size={13} />
            내 신청 · 추천 예상가 조회
          </button>
        </div>

        {/* 오류 */}
        {errorMessage && (
          <div className="mt-3 flex items-start gap-2 rounded-2xl border border-[#BE123C]/40 bg-[#FECDD3]/50 p-3">
            <X size={14} className="mt-0.5 shrink-0 text-[#BE123C]" />
            <p className="text-[11px] font-semibold leading-relaxed text-[#9F1239]">
              {errorMessage}
            </p>
          </div>
        )}

        {/* 결과 */}
        {loading && (
          <div className="mt-3 flex items-center gap-2 rounded-2xl border border-[#D8CFC0] bg-[#F7F4EC] p-4">
            <Loader2 size={16} className="animate-spin text-[#059669]" />
            <p className="text-[11px] font-bold text-[#302B26]">
              나라장터 공고를 불러오는 중입니다…
            </p>
          </div>
        )}

        {!loading && noticeList.length > 0 && (
          <ul className="mt-3 flex flex-col gap-2">
            {noticeList.map((notice) => {
              const closeTs = closeTimestamp(notice.closeAt);
              const isExpired = closeTs > 0 && closeTs < Date.now();
              return (
              <li
                key={notice.key}
                className={`rounded-2xl border border-[#D8CFC0] bg-[#F7F4EC] p-3.5 ${isExpired ? 'opacity-70' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <h4 className="text-xs font-bold leading-snug text-[#1C1917] break-words sm:text-[13px]">
                    {notice.name}
                  </h4>
                  <span className="flex shrink-0 items-center gap-1">
                    {isExpired && (
                      <span className="rounded-md border border-[#A3988B] bg-[#E8E0D2] px-1.5 py-0.5 text-[9px] font-bold text-[#5F574F]">
                        마감
                      </span>
                    )}
                    <BizBadge biz={notice.biz} />
                  </span>
                </div>
                <div className="mt-1.5 grid grid-cols-1 gap-x-3 gap-y-1 text-[10px] font-medium text-[#302B26] sm:grid-cols-2">
                  <p className="break-all">
                    <span className="font-bold text-[#44403C]">공고번호</span>{' '}
                    {notice.no}
                    {notice.ord ? `-${notice.ord}` : ''}
                    {notice.no && (
                      <button
                        type="button"
                        onClick={() => void copyText(notice.no)}
                        className="ml-1 inline-flex align-middle text-[#064E3B]"
                        aria-label="공고번호 복사"
                      >
                        {copiedKey === notice.no ? <Check size={11} /> : <Copy size={11} />}
                      </button>
                    )}
                  </p>
                  <p className="break-words">
                    <span className="font-bold text-[#44403C]">발주기관</span>{' '}
                    {notice.instt || '-'}
                  </p>
                  <p className="tabular-nums">
                    <span className="font-bold text-[#44403C]">추정가격</span>{' '}
                    {notice.price > 0 ? `${won(notice.price)}원` : '공고문 확인'}
                  </p>
                  <p className="tabular-nums">
                    <span className="font-bold text-[#44403C]">입찰마감</span>{' '}
                    {formatCloseAt(notice.closeAt)}
                  </p>
                </div>
                <NoticeFeeLine price={notice.price} />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => openApply(notice)}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#5F574F] px-2.5 py-1.5 text-[10px] font-bold text-[#FAF8F5] hover:bg-[#4A433C]"
                  >
                    <Building2 size={12} />
                    이 공고 분석·자문 신청
                  </button>
                  <button
                    type="button"
                    onClick={() => applyNoticeAmount(notice)}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#059669]/40 bg-[#D1FAE5] px-2.5 py-1.5 text-[10px] font-bold text-[#064E3B] hover:bg-[#A7F3D0]"
                  >
                    <FileSpreadsheet size={12} />
                    투찰계산기에 금액 넣기
                  </button>
                  {notice.url ? (
                    <a
                      href={notice.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#D8CFC0] bg-[#EFE9DC] px-2.5 py-1.5 text-[10px] font-bold text-[#302B26] hover:border-[#059669]"
                    >
                      <ExternalLink size={12} />
                      나라장터 원문
                    </a>
                  ) : (
                    <a
                      href={keywordSearchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#D8CFC0] bg-[#EFE9DC] px-2.5 py-1.5 text-[10px] font-bold text-[#302B26] hover:border-[#059669]"
                    >
                      <ExternalLink size={12} />
                      나라장터에서 검색
                    </a>
                  )}
                </div>
              </li>
              );
            })}
          </ul>
        )}

        {!loading && searched && noticeList.length === 0 && !errorMessage && (
          <div className="mt-3 rounded-2xl border border-[#D8CFC0] bg-[#F7F4EC] p-4 text-center">
            <p className="text-[11px] font-bold text-[#302B26]">
              최근 7일 내 &lsquo;{keyword}&rsquo; 조건에 맞는 공고가 없습니다.
            </p>
            <a
              href={keywordSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#064E3B] underline underline-offset-2"
            >
              <ExternalLink size={12} />
              나라장터에서 직접 검색하기 (검색어 복사 후 ‘공고명’ 칸에 붙여넣기)
            </a>
          </div>
        )}
      </div>

      {/* ================= 3. 주요 입찰 사이트 ================= */}
      <div className="rounded-3xl border border-[#D8CFC0] bg-[#E8E0D2] p-4 sm:p-5 md:p-6 text-[#1C1917]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8CFC0] pb-3">
          <div className="flex items-center gap-2">
            <Building2 className="text-[#064E3B]" size={18} />
            <h3 className="text-sm font-bold">주요 입찰 사이트 공고 바로가기</h3>
          </div>
          <span className="text-[10px] font-bold text-[#44403C]">새 창으로 열립니다</span>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {SITE_LINKS.map((site) => {
            const Icon = site.icon;
            return (
              <a
                key={site.url}
                href={site.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex min-h-[64px] items-center gap-3 rounded-2xl border border-[#D8CFC0] bg-[#F7F4EC] p-3.5 transition-colors hover:border-[#059669] hover:bg-[#D1FAE5]/40"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#5F574F] text-[#6EE7B7]">
                  <Icon size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-bold leading-snug text-[#1C1917]">
                    {site.name}
                  </span>
                  <span className="mt-0.5 block text-[10px] font-medium text-[#44403C]">
                    {site.sub}
                  </span>
                </span>
                <ExternalLink
                  size={14}
                  className="shrink-0 text-[#A3988B] group-hover:text-[#059669]"
                />
              </a>
            );
          })}
        </div>
      </div>

      {/* ================= 4. 입찰 참여 4단계 ================= */}
      <div className="rounded-3xl border border-[#D8CFC0] bg-[#E8E0D2] p-4 sm:p-5 md:p-6 text-[#1C1917]">
        <div className="flex items-center gap-2 border-b border-[#D8CFC0] pb-3">
          <Sparkles className="text-[#064E3B]" size={18} />
          <h3 className="text-sm font-bold">입찰 참여 4단계 가이드</h3>
        </div>
        <ol className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {BID_STEPS.map((step, index) => (
            <li
              key={step.title}
              className="flex items-start gap-2.5 rounded-2xl border border-[#D8CFC0] bg-[#F7F4EC] p-3.5"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#059669] text-[11px] font-extrabold text-white">
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold leading-snug text-[#1C1917]">{step.title}</p>
                <p className="mt-1 text-[10px] font-medium leading-relaxed text-[#302B26]">
                  {step.body}
                </p>
              </div>
              <ChevronRight size={14} className="mt-1 shrink-0 text-[#A3988B]" />
            </li>
          ))}
        </ol>
        <div className="mt-3 flex items-start gap-1.5 rounded-xl border border-[#D8CFC0] bg-[#EFE9DC] px-2.5 py-2">
          <Clock size={13} className="mt-0.5 shrink-0 text-[#064E3B]" />
          <p className="text-[10px] font-medium leading-relaxed text-[#302B26]">
            계산 결과는 참고용입니다. 실제 투찰 전 공고문의 기초금액·사정률·낙찰하한율과 현장설명
            일정을 꼭 확인하세요.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openApply()}
          className="mt-2.5 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#5F574F] px-3 py-2.5 text-xs font-extrabold text-[#FAF8F5] hover:bg-[#4A433C] sm:w-auto"
        >
          <Wallet size={14} />
          참여금 안내 · 입찰 자문 신청 (공고 없이도 가능)
        </button>
        <button
          type="button"
          onClick={() => openLookup()}
          className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#059669]/50 bg-white px-3 py-2.5 text-xs font-extrabold text-[#064E3B] hover:bg-[#D1FAE5] sm:ml-2 sm:mt-0 sm:w-auto"
        >
          <Search size={14} />
          내 신청 · 추천 예상가 조회
        </button>
        <p className="mt-1.5 text-[10px] font-medium leading-relaxed text-[#44403C]">
          참여금 = 공고 {BID_FEE_RULE_TEXT} · 계약금 5%(소멸성·환불 불가) + 낙찰 시 잔금 95%. 계약금은 소멸성이며 입찰에 떨어지더라도 입찰 참여수수료로 대체됩니다. 공고를 고르지 않고 신청하면 기본
          약정금 {won(BID_FEE_DEFAULT)}원 기준입니다.
        </p>
      </div>

      {/* ================= 5. 내 신청 · 추천 예상가 조회 창 ================= */}
      {lookupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bidding-lookup-title"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[#FAF8F5] p-4 text-[#1C1917] shadow-2xl sm:rounded-3xl sm:p-6">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#059669]">
                  MY APPLICATION
                </p>
                <h3 id="bidding-lookup-title" className="mt-1 text-base font-extrabold">
                  내 신청 · 추천 예상가 조회
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLookupOpen(false)}
                className="rounded-lg border border-[#D8CFC0] bg-[#EFE9DC] p-1.5 text-[#302B26]"
                aria-label="조회 창 닫기"
              >
                <X size={14} />
              </button>
            </div>

            <p className="mt-2 rounded-xl border border-[#059669]/30 bg-[#D1FAE5]/60 px-3 py-2 text-[10.5px] font-medium leading-relaxed text-[#064E3B]">
              신청할 때 적은 사업자등록번호(또는 업체명)와 연락처 뒷 4자리를 넣으면 본인 신청의
              정산 상태와 사장님이 분석한 추천 예상가를 볼 수 있습니다. 다른 업체 신청 내역은
              보이지 않습니다.
            </p>

            <div className="mt-3 flex flex-col gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[10.5px] font-bold text-[#302B26]">사업자등록번호 (숫자 10자리)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={lookupForm.bizNo}
                  onChange={(e) =>
                    setLookupForm((prev) => ({ ...prev, bizNo: formatBizNo(e.target.value) }))
                  }
                  placeholder="예: 123-45-67890"
                  className="w-full rounded-xl border border-[#D8CFC0] bg-white px-3 py-2.5 text-sm font-semibold tabular-nums outline-none focus:ring-2 focus:ring-[#059669]/40"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[10.5px] font-bold text-[#302B26]">
                  또는 업체명
                </span>
                <input
                  type="text"
                  value={lookupForm.company}
                  onChange={(e) => setLookupForm((prev) => ({ ...prev, company: e.target.value }))}
                  placeholder="예: ○○종합건설"
                  className="w-full rounded-xl border border-[#D8CFC0] bg-white px-3 py-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#059669]/40"
                />
                <span className="text-[9.5px] font-medium text-[#8A8378]">
                  사업자등록번호와 업체명 중 하나만 적어도 됩니다. 둘 다 적으면 사업자등록번호로
                  확인합니다.
                </span>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[10.5px] font-bold text-[#302B26]">연락처 뒷 4자리 *</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={lookupForm.last4}
                  onChange={(e) =>
                    setLookupForm((prev) => ({
                      ...prev,
                      last4: e.target.value.replace(/[^0-9]/g, '').slice(0, 4),
                    }))
                  }
                  placeholder="예: 5678"
                  className="w-full rounded-xl border border-[#D8CFC0] bg-white px-3 py-2.5 text-sm font-extrabold tabular-nums tracking-[0.2em] outline-none focus:ring-2 focus:ring-[#059669]/40"
                />
              </label>

              <button
                type="button"
                onClick={() => void submitLookup()}
                disabled={lookupBusy}
                className="mt-1 inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-[#059669] px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-60"
              >
                {lookupBusy ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
                {lookupBusy ? '조회 중…' : '내 신청 조회'}
              </button>
            </div>

            {lookupError && (
              <div className="mt-3 rounded-xl border border-[#BE123C]/40 bg-[#FECDD3]/50 px-3 py-2">
                <p className="text-[11px] font-semibold leading-relaxed text-[#9F1239]">{lookupError}</p>
              </div>
            )}

            {lookupRows && lookupRows.length > 0 && (
              <div className="mt-3">
                <p className="text-[11px] font-extrabold text-[#302B26]">
                  조회된 신청 {lookupRows.length}건
                </p>
                {lookupRows.map((item) => (
                  <div
                    key={item.ref}
                    className="mt-2.5 rounded-2xl border border-[#D8CFC0] bg-white p-3.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-1.5">
                      <div className="min-w-0">
                        <p className="text-[12px] font-bold leading-snug">
                          {item.noticeName || '공고를 고르지 않은 신청'}
                        </p>
                        <p className="mt-0.5 text-[10.5px] font-medium text-[#6B6459]">
                          {item.company} · {item.contactMasked}
                        </p>
                        <p className="mt-0.5 text-[10px] font-medium text-[#8A8378]">
                          공고번호 {item.noticeNo || '-'} · 접수{' '}
                          {new Date(item.createdAt).toLocaleDateString('ko-KR')}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-md border px-2 py-0.5 text-[10.5px] font-extrabold ${settleToneClass(
                          item.settleStatus,
                        )}`}
                      >
                        {item.settleStatus}
                      </span>
                    </div>

                    <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                      <div className="rounded-lg border border-[#EFE8DA] bg-[#FBFAF7] px-1 py-1.5">
                        <p className="text-[9px] font-bold text-[#6B6459]">참여 약정금</p>
                        <p className="text-[11px] font-extrabold tabular-nums">{won(item.feeTotal)}원</p>
                      </div>
                      <div className="rounded-lg border border-[#059669]/30 bg-[#D1FAE5]/60 px-1 py-1.5">
                        <p className="text-[9px] font-bold text-[#064E3B]">계약금 5%</p>
                        <p className="text-[11px] font-extrabold tabular-nums text-[#064E3B]">
                          {won(item.contract5)}원
                        </p>
                      </div>
                      <div className="rounded-lg border border-[#EFE8DA] bg-[#FBFAF7] px-1 py-1.5">
                        <p className="text-[9px] font-bold text-[#6B6459]">잔금 95%</p>
                        <p className="text-[11px] font-extrabold tabular-nums">{won(item.balance95)}원</p>
                      </div>
                    </div>

                    {item.depositConfirmedAt || item.refundedAt || item.settledAt ? (
                      <p className="mt-1.5 text-[9.5px] font-medium text-[#6B6459]">
                        {item.depositConfirmedAt
                          ? `계약금 확인 ${new Date(item.depositConfirmedAt).toLocaleDateString('ko-KR')}`
                          : ''}
                        {item.refundedAt
                          ? ` · 미낙찰 종료 ${new Date(item.refundedAt).toLocaleDateString('ko-KR')}`
                          : ''}
                        {item.settledAt
                          ? ` · 완납 ${new Date(item.settledAt).toLocaleDateString('ko-KR')}`
                          : ''}
                      </p>
                    ) : null}

                    <div className="mt-2 rounded-xl border border-[#059669]/40 bg-[#F0FDF4] p-3">
                      <p className="text-[10.5px] font-extrabold text-[#064E3B]">
                        🎯 추천 예상가 {item.unlocked ? '(자동 개방됨)' : '(계약금 입금 후 개방)'}
                      </p>
                      {item.recommendedPrice > 0 ? (
                        <>
                          <p className="mt-0.5 text-xl font-extrabold tabular-nums text-[#064E3B]">
                            {won(item.recommendedPrice)}원
                          </p>
                          {item.recommendedNote ? (
                            <p className="mt-1 whitespace-pre-wrap text-[11px] font-medium leading-relaxed text-[#302B26]">
                              {item.recommendedNote}
                            </p>
                          ) : null}
                          {item.recommendedUpdatedAt ? (
                            <p className="mt-1 text-[9.5px] font-medium text-[#047857]">
                              분석 등록 {new Date(item.recommendedUpdatedAt).toLocaleString('ko-KR', { hour12: false })}
                            </p>
                          ) : null}
                        </>
                      ) : item.unlocked ? (
                        <p className="mt-0.5 text-[11px] font-medium leading-relaxed text-[#44403C]">
                          개방됐지만 이 공고는 금액 정보가 없어 자동 계산이 안 됩니다. 담당자가 분석해 연락드립니다.
                        </p>
                      ) : (
                        <div className="mt-1">
                          <p className="text-[11px] font-medium leading-relaxed text-[#44403C]">
                            계약금 {won(item.contract5)}원을 입금하셨다면 아래에서 신고해 주세요. 관리자 확인을
                            기다리지 않고 추천 예상가가 바로 열립니다.
                          </p>
                          <label className="mt-2 flex items-start gap-2 text-[11px] font-semibold leading-relaxed text-[#302B26]">
                            <input type="checkbox" checked={Boolean(lookupDeclareAgree[item.ref])}
                              onChange={(e) => setLookupDeclareAgree((prev) => ({ ...prev, [item.ref]: e.target.checked }))}
                              className="mt-0.5 h-4 w-4 shrink-0 accent-[#059669]" />
                            <span>계약금 {won(item.contract5)}원을 입금자명 {item.company}(입찰계약금)으로 입금 완료했습니다. 허위 신고 시 자동 개방이 취소되고 입찰 참여가 제한될 수 있음을 확인합니다.</span>
                          </label>
                          <button type="button" disabled={!lookupDeclareAgree[item.ref] || lookupDeclareBusy === item.ref}
                            onClick={() => void submitLookupDeclare(item)}
                            className="mt-2 min-h-[42px] w-full rounded-xl bg-[#059669] px-3 py-2 text-xs font-extrabold text-white disabled:opacity-50">
                            {lookupDeclareBusy === item.ref ? '여는 중…' : '입금 완료했어요 — 추천 예상가 바로 열기'}
                          </button>
                          {lookupDeclareError ? <p className="mt-1.5 text-[11px] font-bold text-[#9F1239]">{lookupDeclareError}</p> : null}
                        </div>
                      )}
                      {item.unlocked && item.recommendedPrice > 0 && (item.estimatedPrice || 0) > 0 ? (
                        <button type="button" onClick={() => loadToCalculator(item.estimatedPrice || 0, item.noticeName)}
                          className="mt-2 min-h-[40px] w-full rounded-xl border border-[#059669] bg-white px-3 py-2 text-xs font-extrabold text-[#064E3B]">
                          투찰가 계산기에 넣고 투찰가 정하기
                        </button>
                      ) : null}
                    </div>

                    <p className="mt-2 rounded-xl border-2 border-[#F59E0B] bg-[#FEF3C7] px-3 py-2.5 text-[13px] font-extrabold leading-relaxed text-[#92400E]">
                      {lookupDisclaimer}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <p className="mt-3 text-[9.5px] font-medium leading-relaxed text-[#8A8378]">
              본인 확인을 위해 사업자등록번호(또는 업체명)와 연락처 뒷 4자리만 사용하며, 조회 결과는
              화면에만 보이고 따로 저장하지 않습니다.
            </p>
          </div>
        </div>
      )}

      {/* ================= 5. 입찰 분석·자문 신청 창 ================= */}
      {applyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bidding-apply-title"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[#FAF8F5] p-4 text-[#1C1917] shadow-2xl sm:rounded-3xl sm:p-6">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#059669]">
                  BID CONSULTING
                </p>
                <h3 id="bidding-apply-title" className="mt-1 text-base font-extrabold">
                  입찰 분석·자문 신청
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setApplyOpen(false)}
                className="rounded-lg border border-[#D8CFC0] bg-[#EFE9DC] p-1.5 text-[#302B26]"
                aria-label="신청 창 닫기"
              >
                <X size={14} />
              </button>
            </div>

            <p className="mt-2 rounded-xl border border-[#059669]/30 bg-[#D1FAE5]/60 px-3 py-2 text-[10.5px] font-medium leading-relaxed text-[#064E3B]">
              분석·투찰가 자문 상담 신청입니다. 실제 투찰은 보유 면허 업체의 대표자·임직원이 직접
              진행합니다.
            </p>

            {applyDoneId ? (
              <div className="mt-4 rounded-2xl border border-[#059669]/40 bg-[#D1FAE5] p-4">
                <p className="text-sm font-extrabold text-[#064E3B]">신청이 접수되었습니다.</p>
                <p className="mt-1 text-[11px] font-medium leading-relaxed text-[#064E3B]">
                  접수번호 <span className="font-bold tabular-nums">{applyDoneId.slice(0, 8)}</span>
                  <br />
                  확인 후 적어 주신 연락처로 연락드리겠습니다. 감사합니다.
                </p>
                <p className="mt-2 rounded-xl border border-[#059669]/30 bg-white/70 px-2.5 py-2 text-[10.5px] font-medium leading-relaxed text-[#064E3B]">
                  참여 약정금{' '}
                  <strong>{won((applyDoneFee || applyFee).feeTotal)}원</strong> · 계약금 5%{' '}
                  <strong>{won((applyDoneFee || applyFee).contract5)}원</strong> / 잔금 95%{' '}
                  <strong>{won((applyDoneFee || applyFee).balance95)}원</strong>. 아래 계좌로 계약금{' '}
                  <strong>{won((applyDoneFee || applyFee).contract5)}원</strong>을 지금 입금해 주세요.
                  계약금은 소멸성이며 입찰에 떨어지더라도 입찰 참여수수료로 대체되어 환불되지 않습니다.
                  서명이 계약 기록으로 저장되었습니다.
                </p>
                <div className="mt-2 rounded-2xl border border-[#6E655D] bg-[#5F574F] p-3.5 text-[#FAF8F5]">
                  <p className="text-[11px] font-extrabold text-[#6EE7B7]">
                    계약금 5% 입금 계좌 · {won((applyDoneFee || applyFee).contract5)}원
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[13px] font-bold sm:text-sm">
                      {BANK_NAME}{' '}
                      <span className="tabular-nums tracking-tight text-[#6EE7B7]">{BANK_ACCOUNT}</span>
                      <span className="ml-1.5 text-[11px] font-semibold text-[#E7E2D8]">
                        예금주 {ACCOUNT_HOLDER}
                      </span>
                    </p>
                    <button
                      type="button"
                      onClick={() => void copyText(BANK_ACCOUNT)}
                      className="flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#6E655D] bg-[#302B26] px-3 py-1.5 text-[11.5px] font-extrabold text-[#FAF8F5] transition-colors hover:bg-[#3D3630]"
                    >
                      {copiedKey === BANK_ACCOUNT ? (
                        <Check size={13} className="text-[#6EE7B7]" />
                      ) : (
                        <Copy size={13} />
                      )}
                      <span>{copiedKey === BANK_ACCOUNT ? '복사 완료!' : '계좌번호 복사'}</span>
                    </button>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#6E655D] bg-[#4A433D] px-3 py-2">
                    <p className="text-[11px] font-medium leading-relaxed text-[#E7E2D8]">
                      입금자명은 업체명 뒤에 <strong className="text-white">(입찰계약금)</strong>을 붙여
                      주세요.{' '}
                      <span className="font-extrabold text-[#6EE7B7]">
                        {applyDoneCompany ? `${applyDoneCompany}(입찰계약금)` : '예: 오주건설(입찰계약금)'}
                      </span>
                    </p>
                    {applyDoneCompany && (
                      <button
                        type="button"
                        onClick={() => void copyText(`${applyDoneCompany}(입찰계약금)`)}
                        className="flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#6E655D] bg-[#302B26] px-3 py-1.5 text-[11px] font-extrabold text-[#FAF8F5] transition-colors hover:bg-[#3D3630]"
                      >
                        {copiedKey === `${applyDoneCompany}(입찰계약금)` ? (
                          <Check size={13} className="text-[#6EE7B7]" />
                        ) : (
                          <Copy size={13} />
                        )}
                        <span>
                          {copiedKey === `${applyDoneCompany}(입찰계약금)` ? '복사 완료!' : '입금자명 복사'}
                        </span>
                      </button>
                    )}
                  </div>
                  <p className="mt-2 text-[10.5px] font-medium leading-relaxed text-[#E7E2D8]">
                    입금하신 뒤 아래에서 신고하시면 담당자 확인을 기다리지 않고 추천 예상가가 바로 열려
                    투찰가를 정하실 수 있습니다. 이 화면을 닫아도 신청 기록은 남아 있습니다.
                  </p>
                </div>
                {declareDone ? (
                  <div className="mt-3 rounded-2xl border border-[#059669]/50 bg-white p-3.5">
                    <p className="text-[12px] font-extrabold text-[#064E3B]">✅ 자동 개방됐습니다 — 추천 예상가</p>
                    {declareDone.price > 0 ? (
                      <>
                        <p className="mt-1 text-2xl font-extrabold tabular-nums text-[#064E3B]">{won(declareDone.price)}원</p>
                        {declareDone.note ? <p className="mt-1 whitespace-pre-wrap text-[11px] font-medium leading-relaxed text-[#302B26]">{declareDone.note}</p> : null}
                        <p className="mt-2 rounded-xl border-2 border-[#F59E0B] bg-[#FEF3C7] px-3 py-2.5 text-[13px] font-extrabold leading-relaxed text-[#92400E]">{RECOMMEND_DISCLAIMER_LONG}</p>
                        {declareDone.estimatedPrice > 0 ? (
                          <button type="button" onClick={() => loadToCalculator(declareDone.estimatedPrice, applyNotice?.name)}
                            className="mt-2 min-h-[44px] w-full rounded-xl bg-[#059669] px-3 py-2 text-sm font-extrabold text-white">
                            투찰가 계산기에 넣고 투찰가 정하기
                          </button>
                        ) : null}
                      </>
                    ) : (
                      <p className="mt-1 text-[11px] font-medium leading-relaxed text-[#44403C]">이 공고는 금액 정보가 없어 자동 계산이 안 됩니다. 담당자가 분석해 연락드립니다.</p>
                    )}
                  </div>
                ) : (
                  <div className="mt-3 rounded-2xl border border-[#059669]/40 bg-white/80 p-3.5">
                    <label className="flex items-start gap-2 text-[11.5px] font-semibold leading-relaxed text-[#1C1917]">
                      <input type="checkbox" checked={declareAgree} onChange={(e) => setDeclareAgree(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[#059669]" />
                      <span>계약금 {won((applyDoneFee || applyFee).contract5)}원을 입금자명 {applyDoneCompany}(입찰계약금)으로 입금 완료했습니다. 허위 신고 시 자동 개방이 취소되고 입찰 참여가 제한될 수 있음을 확인합니다.</span>
                    </label>
                    <button type="button" disabled={!declareAgree || declareBusy} onClick={() => void submitDeclareDone()}
                      className="mt-2 min-h-[46px] w-full rounded-xl bg-[#059669] px-3 py-2 text-sm font-extrabold text-white disabled:opacity-50">
                      {declareBusy ? '여는 중…' : '입금 완료했어요 — 추천 예상가 바로 열기'}
                    </button>
                    {declareError ? <p className="mt-1.5 text-[11px] font-bold text-[#9F1239]">{declareError}</p> : null}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setApplyOpen(false)}
                  className="mt-3 min-h-[40px] w-full rounded-xl border border-[#059669]/50 bg-white px-3 py-2 text-xs font-bold text-[#064E3B]"
                >
                  닫기
                </button>
              </div>
            ) : (
              <div className="mt-3 flex flex-col gap-2.5">
                {applyNotice && (
                  <div className="rounded-xl border border-[#D8CFC0] bg-[#EFE9DC] px-3 py-2">
                    <p className="text-[10px] font-bold text-[#44403C]">신청 공고 (자동 입력)</p>
                    <p className="mt-0.5 text-[11px] font-bold leading-snug text-[#1C1917]">
                      {applyNotice.name || '공고명 없음'}
                    </p>
                    <p className="mt-0.5 text-[10px] font-medium text-[#44403C]">
                      공고번호 {applyNotice.no || '-'}
                    </p>
                    <p className="mt-0.5 text-[10px] font-medium tabular-nums text-[#44403C]">
                      추정가격{' '}
                      {applyNotice.price > 0 ? `${won(applyNotice.price)}원` : '공고문 금액 미기재'}
                    </p>
                  </div>
                )}
                {!applyNotice && (
                  <p className="text-[10.5px] font-medium leading-relaxed text-[#44403C]">
                    공고 카드의 [이 공고 분석·자문 신청]을 누르면 공고명·공고번호가 자동으로 들어갑니다.
                  </p>
                )}

                {/* 참여금 구조 안내 — 선택 공고의 추정가격에서 자동 계산 */}
                <div className="rounded-2xl border border-[#D8CFC0] bg-[#EFE9DC] p-3.5">
                  <div className="flex items-center gap-1.5">
                    <Wallet size={14} className="text-[#064E3B]" />
                    <p className="text-[11.5px] font-extrabold text-[#1C1917]">입찰 참여금(계약금 5% 소멸성·환불 불가 · 잔금 95%)</p>
                  </div>
                  <p className="mt-1 text-[10px] font-medium leading-relaxed text-[#44403C]">
                    {applyFee.estimatedPrice > 0 ? (
                      <>
                        선택한 공고 추정가격{' '}
                        <strong className="tabular-nums text-[#1C1917]">{won(applyFee.estimatedPrice)}원</strong>의
                        0.1%로 자동 계산했습니다.
                      </>
                    ) : applyNotice ? (
                      <>이 공고는 금액 정보가 없어 최소 약정금 {won(BID_FEE_MIN)}원 기준으로 안내합니다.</>
                    ) : (
                      <>공고를 고르지 않은 신청이라 기본 약정금 {won(BID_FEE_DEFAULT)}원 기준으로 안내합니다.</>
                    )}{' '}
                    규칙: {BID_FEE_RULE_TEXT}.
                  </p>
                  <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                    <div className="rounded-xl border border-[#D8CFC0] bg-white px-1.5 py-2">
                      <p className="text-[9.5px] font-bold text-[#44403C]">참여 약정금</p>
                      <p className="mt-0.5 text-[12px] font-extrabold tabular-nums text-[#1C1917]">
                        {won(applyFee.feeTotal)}원
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#059669]/40 bg-[#D1FAE5] px-1.5 py-2">
                      <p className="text-[9.5px] font-bold text-[#064E3B]">계약금 5%</p>
                      <p className="mt-0.5 text-[12px] font-extrabold tabular-nums text-[#064E3B]">
                        {won(applyFee.contract5)}원
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#D8CFC0] bg-white px-1.5 py-2">
                      <p className="text-[9.5px] font-bold text-[#44403C]">잔금 95%</p>
                      <p className="mt-0.5 text-[12px] font-extrabold tabular-nums text-[#1C1917]">
                        {won(applyFee.balance95)}원
                      </p>
                    </div>
                  </div>
                  <ul className="mt-2 flex flex-col gap-1.5 text-[10.5px] font-medium leading-relaxed text-[#302B26]">
                    <li>
                      <strong className="text-[#064E3B]">① 계약 체결·입찰 시작 전</strong> — 계약금 5%{' '}
                      <strong className="text-[#064E3B]">{won(BID_FEE_DEPOSIT)}원</strong> 입금 (소멸성·환불 불가)
                    </li>
                    <li>
                      <strong className="text-[#064E3B]">② 미낙찰(입찰 실패) 시</strong> — 계약금은{' '}
                      <strong className="text-[#064E3B]">환불되지 않으며</strong> 잔금도 없습니다
                    </li>
                    <li>
                      <strong className="text-[#064E3B]">③ 낙찰(당첨) 시</strong> — 계약금은 입찰 참여수수료로
                      대체되고, 잔금 95%{' '}
                      <strong className="text-[#064E3B]">{won(BID_FEE_BALANCE)}원</strong>을 별도로 입금합니다
                    </li>
                  </ul>
                  <div className="mt-2 rounded-xl border-2 border-[#BE123C]/50 bg-white p-3">
                    <p className="text-[11px] font-extrabold text-[#9F1239]">📄 계약서 — 꼭 읽어 주세요</p>
                    <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[10.5px] font-medium leading-relaxed text-[#302B26]">
                      <li>
                        참여 약정금은 <strong>{won(BID_FEE_TOTAL)}원</strong>이며, 계약금 5%{' '}
                        <strong>{won(BID_FEE_DEPOSIT)}원</strong>을 먼저 입금하고 낙찰 시 잔금 95%{' '}
                        <strong>{won(BID_FEE_BALANCE)}원</strong>을 입금합니다.
                      </li>
                      <li>
                        <strong className="text-[#9F1239]">{BID_CONTRACT_NON_REFUNDABLE_TEXT}</strong>
                      </li>
                      <li>
                        <strong className="text-[#9F1239]">{BID_CONTRACT_RECOMMEND_TEXT}</strong>
                      </li>
                      <li>낙찰 후 잔금 95%를 입금하지 않으면 입찰 참여 권한이 영구 제한될 수 있습니다.</li>
                      <li>
                        아래 서명은 이 계약서에 동의한다는 전자서명이며, 신청 기록과 함께 저장됩니다. 서명자는
                        업체를 대표하거나 신청 권한이 있는 담당자여야 합니다.
                      </li>
                    </ol>
                  </div>
                  <p className="mt-2 rounded-lg border border-[#D8CFC0] bg-[#FAF8F5] px-2 py-1.5 text-[9.5px] font-medium leading-relaxed text-[#5B554C]">
                    ※ 이 사이트는 자동 결제·자동 이체를 하지 않습니다. 신청을 접수하면 완료 화면에 계약금
                    입금 계좌가 바로 표시되며, 계약금·완납·미납 차단은 관리자 화면에서 확인해 기록합니다.
                  </p>
                </div>

                {/* 미납 경고 + 필수 동의 */}
                <div className="rounded-2xl border border-[#BE123C]/40 bg-[#FECDD3]/40 p-3.5">
                  <div className="flex items-start gap-1.5">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0 text-[#9F1239]" />
                    <div className="min-w-0">
                      <p className="text-[11.5px] font-extrabold text-[#9F1239]">⚠️ 미납 시 이용 제한 안내</p>
                      <p className="mt-1 text-[10.5px] font-medium leading-relaxed text-[#9F1239]">
                        낙찰 후 나머지 95%({won(BID_FEE_BALANCE)}원)를 입금하지 않을 경우, 본 사이트의 해당 입찰
                        진행이 취소(제한)되며 <strong>해당 업체명 및 사업자등록번호는 향후 본 사이트의 모든 입찰 참여
                        권한이 영구 제한</strong>됩니다.
                      </p>
                    </div>
                  </div>
                  <label className="mt-2 flex min-h-[38px] cursor-pointer items-start gap-2 rounded-xl border border-[#BE123C]/30 bg-white px-2.5 py-2">
                    <input
                      type="checkbox"
                      checked={applyAgreed}
                      onChange={(e) => {
                        setApplyAgreed(e.target.checked);
                        setApplyError('');
                      }}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[#BE123C]"
                    />
                    <span className="text-[10.5px] font-bold leading-relaxed text-[#9F1239]">
                      위 계약서를 읽었고, 계약금은 소멸성이며 입찰에 떨어지더라도 입찰 참여수수료로 대체되어 환불되지 않는다는 점, 추천 예상가는 참고용이며 낙찰을 보장하지 않고 미낙찰은 환불 사유가 되지 않는다는 점과 미납 시 이용 제한에 동의합니다. (필수)
                    </span>
                  </label>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] font-bold text-[#302B26]">업체명 *</span>
                  <input
                    type="text"
                    value={applyForm.company}
                    onChange={(e) => setApplyForm((prev) => ({ ...prev, company: e.target.value }))}
                    placeholder="예: ○○종합건설"
                    className="w-full rounded-xl border border-[#D8CFC0] bg-white px-3 py-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#059669]/40"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] font-bold text-[#302B26]">사업자등록번호 * (숫자 10자리)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={applyForm.bizNo}
                    onChange={(e) =>
                      setApplyForm((prev) => ({ ...prev, bizNo: formatBizNo(e.target.value) }))
                    }
                    placeholder="예: 123-45-67890"
                    className="w-full rounded-xl border border-[#D8CFC0] bg-white px-3 py-2.5 text-sm font-semibold tabular-nums outline-none focus:ring-2 focus:ring-[#059669]/40"
                  />
                  <span className="text-[9.5px] font-medium text-[#8A8378]">
                    하이픈 없이 숫자 10자리만 적으셔도 됩니다. 미납 이력 확인과 입찰 참여 제한 판단에만 씁니다.
                  </span>
                </label>

                {(
                  [
                    { key: 'manager' as const, label: '담당자명 *', placeholder: '예: 홍길동' },
                    { key: 'contact' as const, label: '연락처 *', placeholder: '예: 010-1234-5678' },
                    { key: 'license' as const, label: '보유 면허·업종', placeholder: '예: 건축공사업, 실내건축공사업' },
                  ]
                ).map((field) => (
                  <label key={field.key} className="flex flex-col gap-1">
                    <span className="text-[10.5px] font-bold text-[#302B26]">{field.label}</span>
                    <input
                      type="text"
                      value={applyForm[field.key]}
                      onChange={(e) =>
                        setApplyForm((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      placeholder={field.placeholder}
                      className="w-full rounded-xl border border-[#D8CFC0] bg-white px-3 py-2.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-[#059669]/40"
                    />
                  </label>
                ))}

                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] font-bold text-[#302B26]">메모 (선택)</span>
                  <textarea
                    value={applyForm.memo}
                    onChange={(e) => setApplyForm((prev) => ({ ...prev, memo: e.target.value }))}
                    rows={3}
                    placeholder="궁금한 점이나 원하는 상담 내용을 적어 주세요."
                    className="w-full rounded-xl border border-[#D8CFC0] bg-white px-3 py-2.5 text-[12px] font-medium outline-none focus:ring-2 focus:ring-[#059669]/40"
                  />
                </label>

                {/* 계약 서명 */}
                <div className="rounded-2xl border border-[#D8CFC0] bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-extrabold text-[#1C1917]">
                      ✍️ 계약 서명 <span className="text-[#9F1239]">(필수)</span>
                    </p>
                    <button
                      type="button"
                      onClick={clearSignature}
                      className="min-h-[34px] rounded-lg border border-[#D8CFC0] bg-[#FAF8F5] px-2.5 py-1 text-[10.5px] font-bold text-[#44403C]"
                    >
                      다시 쓰기
                    </button>
                  </div>
                  <p className="mt-1 text-[10px] font-medium leading-relaxed text-[#6B6459]">
                    담당자{applyForm.manager.trim() ? ` ${applyForm.manager.trim()}` : ''}님이 손가락이나 마우스로
                    아래 칸에 서명해 주세요. 서명하면 계약서에 동의한 것으로 기록됩니다.
                  </p>
                  <canvas
                    ref={signatureCanvasRef}
                    width={640}
                    height={220}
                    onPointerDown={startSignature}
                    onPointerMove={moveSignature}
                    onPointerUp={finishSignature}
                    onPointerLeave={finishSignature}
                    onPointerCancel={finishSignature}
                    className="mt-2 h-36 w-full touch-none rounded-xl border border-dashed border-[#A3988B] bg-[#FFFEFA]"
                    aria-label="계약 서명 칸"
                  />
                  <p className="mt-1 text-[10px] font-bold text-[#064E3B]">
                    {signatureDataUrl ? '✓ 서명이 입력되었습니다.' : '아직 서명이 없습니다.'}
                  </p>
                </div>

                {applyError && (
                  <div
                    className={
                      applyBlocked
                        ? 'rounded-xl border border-[#BE123C] bg-[#FECDD3]/70 px-3 py-2.5'
                        : 'rounded-xl border border-[#BE123C]/40 bg-[#FECDD3]/50 px-3 py-2'
                    }
                  >
                    {applyBlocked && (
                      <p className="flex items-center gap-1 text-[11px] font-extrabold text-[#9F1239]">
                        <ShieldCheck size={13} /> 입찰 참여 제한 업체
                      </p>
                    )}
                    <p className="mt-0.5 text-[11px] font-semibold leading-relaxed text-[#9F1239]">
                      {applyError}
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void submitApply()}
                  disabled={applyBusy || !applyReady}
                  className="mt-1 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#059669] px-4 py-2.5 text-sm font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {applyBusy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                  {applyBusy ? '접수 중…' : '계약 동의·서명하고 신청하기'}
                </button>
                <p className="text-[9.5px] font-medium leading-relaxed text-[#8A8378]">
                  적어 주신 업체명·사업자등록번호·담당자명·연락처와 서명은 상담 진행, 계약 확인과 참여금 정산 확인 목적으로만
                  사용하며, 사장님만 볼 수 있습니다.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
