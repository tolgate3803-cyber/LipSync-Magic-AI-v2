import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import AdminDashboard from './components/AdminDashboard.tsx';
import { captureAffiliateReferral } from './lib/affiliate';
import './index.css';

// 제휴 전용 링크(?ref=pyeonhan24 · ?ref=pinda24 · ?ref=aipida)로 들어오면 첫 렌더 전에 바로 기억해 둔다.
captureAffiliateReferral();

/**
 * 사장님 전용 관리자 화면.
 * 주소 뒤에 #admin 을 붙였을 때만 앱 대신 이 화면을 보여 줍니다.
 * (일반 방문자는 앱 화면만 보이고, 이 화면은 비밀번호를 넣어야 열립니다.)
 */
const ADMIN_EVENT_LABELS: Record<string, string> = {
  blueprint_3d: '도면 3D 변환',
  quote_calc: '견적 산출',
  excel_download: '엑셀 다운로드',
  calc_order_create: '맞춤 계산 이용권 주문 신청(10,000원)',
  excel_order_create: '엑셀 주문 신청(50,000원)',
  pyeonhan24_order_create: '편한24 할인 주문 신청(20%)',
  pinda24_order_create: '핀다구독 할인 주문 신청(20%)',
  aipida_order_create: 'AIPida 할인 주문 신청(20%)',
  pdf_print: '견적서 인쇄·PDF',
  bid_lookup: '나라장터 입찰 조회',
  bidding_lookup: '신청 공고 개찰결과 조회',
  bidding_apply: '입찰 분석·자문 신청',
  bidding_recommend_save: '추천 예상가 저장',
  estimate_run: '견적 산출',
  preset_30pyeong: '예시 30평 버튼',
  avatar_briefing: '아바타 브리핑',
  youtube_video: '홍보 영상 만들기',
};

const isAdminHash = () => {
  const raw = (window.location.hash || '').replace(/^#\/?/, '').trim().toLowerCase();
  return raw === 'admin' || raw === '관리자';
};

function Root() {
  const [isAdmin, setIsAdmin] = useState(isAdminHash);

  useEffect(() => {
    const onHashChange = () => setIsAdmin(isAdminHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    const prevTitle = document.title;
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    document.title = '관리자 · 건축도면 자동설계';
    return () => {
      document.title = prevTitle;
      meta.remove();
    };
  }, [isAdmin]);

  if (isAdmin) {
    return (
      <AdminDashboard
        siteTitle="건축도면 자동설계"
        siteSubtitle="jip.ojust.kr · 사장님 전용"
        accent="#059669"
        eventLabels={ADMIN_EVENT_LABELS}
      />
    );
  }

  return <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
