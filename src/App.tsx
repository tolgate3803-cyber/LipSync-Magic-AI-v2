/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { 
  Upload, 
  Mic, 
  Play, 
  Pause, 
  RotateCcw, 
  Settings2, 
  Sparkles, 
  Camera,
  Music,
  Download,
  Share2,
  Minimize2,
  Maximize2,
  Loader2,
  Video,
  Type,
  Trash2,
  Plus,
  FileSpreadsheet,
  Volume2,
  RefreshCw,
  FileDown,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Menu,
  X,
  Building2,
  Pencil,
  Info,
  Clock,
  Zap,
  Home,
  Layers,
  FileImage,
  ScanLine,
  SlidersHorizontal,
  CheckCircle2,
  ExternalLink,
  Smartphone,
  Copy,
  Check,
  DownloadCloud
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { createPortal } from 'react-dom';
import { useDropzone } from 'react-dropzone';
import { cn } from './lib/utils';
import { DEFAULT_AVATAR_IMAGE, DEFAULT_AVATAR_MOUTH } from './lib/avatarPreset';
import { AvatarBriefingSection } from './components/AvatarBriefingSection';
import BiddingToolsSection from './components/BiddingToolsSection';
import IntroVideoSection from './components/IntroVideoSection';
import PageNav, { scrollPageToTop } from './components/PageNav';
import ExcelPaywallModal from './components/ExcelPaywallModal';
import { getSavedExcelOrderId, saveExcelOrderId, getSavedCalcOrderId, saveCalcOrderId, getFreeCalcUsed, saveFreeCalcUsed } from './lib/excelOrder';
import { AFFILIATE_PARTNERS, captureAffiliateReferral, getActiveAffiliatePartner, type AffiliateKey } from './lib/affiliate';
import { ESTIMATE_DISCLAIMER } from './lib/disclaimer';

interface EstimateItem {
  id: string;
  category?: string;
  name: string;
  spec: string;
  quantity: number;
  price: number;
  laborCost?: number;
  equipmentCost?: number;
}

const QUOTE_TEMPLATES = [
  {
    name: "🏡 단독·전원주택 신축",
    title: "2026 표준품셈 기반 단독·전원주택 신축 공사 견적서",
    items: [
      { id: 'h1', category: '토목공사', name: '부지 정지 및 기초 터파기 공사', spec: '단독주택 기초 터파기 및 배수 유공관 매설', quantity: 180, price: 42000, laborCost: 17000, equipmentCost: 25000 },
      { id: 'h2', category: '기초공사', name: '철근콘크리트 매트기초 타설 (25-24-150)', spec: '동결심도 900mm 반영 단열 기초판 시공', quantity: 55, price: 135000, laborCost: 45000, equipmentCost: 15000 },
      { id: 'h3', category: '칸막이공사', name: '경량목구조 및 철근콘크리트 골조공사', spec: '내진설계 기준 골조 및 외벽 합판·투습방수', quantity: 165, price: 480000, laborCost: 220000, equipmentCost: 35000 },
      { id: 'h4', category: '방수공사', name: '스패니쉬 점토기와 지붕 및 처마 방수', spec: '고단열 지붕 벤트 및 방수시트 일체 시공', quantity: 145, price: 95000, laborCost: 38000, equipmentCost: 7000 },
      { id: 'h5', category: '창호공사', name: '독일식 3중 로이 시스템 단열 창호', spec: '아르곤 가스 충진 1등급 기밀 단열 창호', quantity: 42, price: 460000, laborCost: 95000, equipmentCost: 20000 },
      { id: 'h6', category: '기계및배관공사', name: '난방 엑셀배관 및 급·배수 위생 설비', spec: '기포콘크리트 타설 및 분배기·보일러 연계', quantity: 132, price: 125000, laborCost: 55000, equipmentCost: 10000 },
      { id: 'h7', category: '전기및소방공사', name: '세대 분전반 및 난연 전선 배관배선', spec: '주택용 감지기·누전차단기 및 LED 조명 배선', quantity: 132, price: 98000, laborCost: 48000, equipmentCost: 5000 },
      { id: 'h8', category: '인테리어공사', name: '친환경 강마루·실크벽지 및 주방·욕실 마감', spec: 'E0 등급 친환경 자재 및 시스템 가구 시공', quantity: 132, price: 320000, laborCost: 130000, equipmentCost: 15000 }
    ]
  },
  {
    name: "🏢 근린생활·상가 신축",
    title: "정부고시 표준품셈 연동 종합 건축공사 견적서",
    items: [
      { id: 'c1', category: '토목공사', name: '토목 터파기 및 기초 굴착공사', spec: '2026년 표준품셈 터파기 기준', quantity: 3003, price: 43000, laborCost: 18000, equipmentCost: 25000 },
      { id: 'c2', category: '토목공사', name: '잔토 처리 및 사토', spec: '사토지 운반 포함 15톤 덤프', quantity: 3754, price: 40000, laborCost: 8000, equipmentCost: 32000 },
      { id: 'c3', category: '토목공사', name: '되메우기 및 흙막이', spec: '되메우기 및 토사 다짐', quantity: 1201, price: 30000, laborCost: 12000, equipmentCost: 18000 },
      { id: 'c1_1', category: '토목공사', name: '중장비 임대 - 궤도식 굴착기 포크레인 (0.6m³/06W)', spec: '터파기 및 기초 작업용 (일대)', quantity: 12, price: 750000, laborCost: 250000, equipmentCost: 500000 },
      { id: 'c1_2', category: '토목공사', name: '중장비 임대 - 미니 굴착기 포크레인 (0.2m³/02)', spec: '협소지 정리 및 복구 작업용 (일대)', quantity: 6, price: 450000, laborCost: 150000, equipmentCost: 300000 },
      { id: 'c4', category: '기초공사', name: '철골 컬럼 및 H빔 보강', spec: 'SD400 기둥 보강재 설치', quantity: 17, price: 1800000, laborCost: 450000, equipmentCost: 150000 },
      { id: 'c5_1', category: '기초공사', name: '레미콘 타설 (버림 콘크리트 규격 25-18-120)', spec: '구조물 바닥 평탄용 버림 콘크리트', quantity: 80, price: 120000, laborCost: 40000, equipmentCost: 15000 },
      { id: 'c5_2', category: '기초공사', name: '레미콘 타설 (기초 매트 규격 25-24-150)', spec: '기초 온통 매트 구조용 무근/철근콘크리트', quantity: 416, price: 135000, laborCost: 45000, equipmentCost: 15000 },
      { id: 'c5_3', category: '기초공사', name: '레미콘 타설 (옹벽/슬래브 규격 25-27-150)', spec: '건축 상부 지상 슬래브 및 내력벽 구조용', quantity: 300, price: 145000, laborCost: 50000, equipmentCost: 15000 },
      { id: 'c6_1', category: '기초공사', name: '거푸집 가설 조립 및 해체 (유로폼)', spec: '강재 거푸집 가설 (기초 및 벽체용)', quantity: 594, price: 48000, laborCost: 32000, equipmentCost: 5000 },
      { id: 'c7_1', category: '기초공사', name: '구조용 철근 가공 및 배근 - D10 (10mm)', spec: 'SD400 이형철근 가공 및 슬래브 조립 배근', quantity: 5, price: 1150000, laborCost: 350000, equipmentCost: 80000 },
      { id: 'c7_2', category: '기초공사', name: '구조용 철근 가공 및 배근 - D13 (13mm)', spec: 'SD400 이형철근 가공 및 내부 전단보강근 배근', quantity: 8, price: 1150000, laborCost: 350000, equipmentCost: 80000 },
      { id: 'c7_3', category: '기초공사', name: '구조용 철근 가공 및 배근 - D16 (16mm)', spec: 'SD400 이형철근 가공 및 기초/기둥 주철근 배근', quantity: 12, price: 1150000, laborCost: 350000, equipmentCost: 80000 },
      { id: 'c7_4', category: '기초공사', name: '구조용 철근 가공 및 배근 - D19 (19mm 이상)', spec: 'SD400 이형철근 대구경 기초용 가공 조립', quantity: 6, price: 1180000, laborCost: 360000, equipmentCost: 80000 },
      { id: 'c5_4', category: '기초공사', name: '중장비 임대 - 레미콘 콘크리트 펌프카 (붐 32m/55m)', spec: '고고도 및 장거리 콘크리트 압송 타설용', quantity: 8, price: 1200000, laborCost: 300000, equipmentCost: 900000 },
      { id: 'c4_1', category: '기초공사', name: '중장비 임대 - 하이드로 크레인 (25톤)', spec: '자재 인양 및 철골 목재 양중 작업용 (일대)', quantity: 5, price: 900000, laborCost: 200000, equipmentCost: 700000 },
      { id: 'c8', category: '방수공사', name: '스패니쉬 점토 기와', spec: '수입 기와 마감재 (자재 인양 크레인 포함)', quantity: 363, price: 50000, laborCost: 0, equipmentCost: 5000 },
      { id: 'c9', category: '방수공사', name: '지붕 방수 시트 및 합판', spec: '지붕 기초 방수 공정 (자재 양중 크레인)', quantity: 363, price: 14000, laborCost: 0, equipmentCost: 2000 },
      { id: 'c10', category: '방수공사', name: '지붕 기와공 노무 투입', spec: '지붕 기와 전문 기능공 (안전 비계 및 호이스트)', quantity: 18, price: 305000, laborCost: 290000, equipmentCost: 15000 },
      { id: 'c11', category: '방수공사', name: '최상층 옥상 우레탄 3회 도포 방수', spec: '옥상 스라브면 우레탄 방수 공정 (자재 펌프/호이스트)', quantity: 363, price: 63000, laborCost: 22000, equipmentCost: 3000 },
      { id: 'c12', category: '방수공사', name: '각 층 실내 액체 및 시트 방수', spec: '화장실, 다용도실 층간 방수 (리프트 이동)', quantity: 990, price: 35000, laborCost: 18000, equipmentCost: 2000 },
      { id: 'c13', category: '칸막이공사', name: '철근 콘크리트 칸막이 벽체 시공', spec: '방음 및 실내 격벽 구조 (콘크리트 펌프카 타설)', quantity: 5940, price: 140000, laborCost: 85000, equipmentCost: 10000 },
      { id: 'c14', category: '창호공사', name: '외벽 치장 세라믹 사이딩 마감', spec: '외벽 치장 세라믹 사이딩 시공 (크레인 이용 양중 포함)', quantity: 1650, price: 120000, laborCost: 45000, equipmentCost: 10000 },
      { id: 'c15', category: '창호공사', name: '외벽 고단열 복합 패널 시공', spec: '고단열 복합 샌드위치 패널 시공 (크레인 양중 작업)', quantity: 1320, price: 150000, laborCost: 50000, equipmentCost: 15000 },
      { id: 'c16', category: '창호공사', name: '외벽 비계 조립 및 안전망 설치', spec: '외벽 작업용 강관 비계 및 분진망 설치', quantity: 1980, price: 22000, laborCost: 12000, equipmentCost: 2000 },
      { id: 'c17', category: '창호공사', name: '시스템 알루미늄 이중 단열 유리창', spec: '시스템 알루미늄 이중 단열 창호 (유리 이송용 크레인 양중)', quantity: 594, price: 320000, laborCost: 85000, equipmentCost: 25000 },
      { id: 'c18', category: '창호공사', name: '강화유리 및 고정 단열 창틀', spec: '고정 단열 아존 창틀 복층유리 (크레인 이동 설치)', quantity: 396, price: 215000, laborCost: 60000, equipmentCost: 15000 },
      { id: 'c19', category: '창호공사', name: '현관 단열 방화 도어 시공', spec: '현관 갑종 단열 방화 도어 및 락세트 (크레인 이동)', quantity: 40, price: 610000, laborCost: 120000, equipmentCost: 40000 },
      { id: 'c20', category: '기계및배관공사', name: '기계실 및 공조실 공조기 AHU', spec: '공조기 AHU 유닛 공기조화기 (초대형 크레인 양중 안착)', quantity: 2, price: 10800000, laborCost: 1500000, equipmentCost: 800000 },
      { id: 'c21', category: '기계및배관공사', name: '옥상형 냉각탑 cooling tower', spec: '옥상 환수 순환계통 대형 냉각탑 (대형 크레인 옥상 양중)', quantity: 1, price: 16000000, laborCost: 2500000, equipmentCost: 1500000 },
      { id: 'c22', category: '기계및배관공사', name: '공조 덕트 및 기계 환기 배관', spec: '공조 덕트 및 배기 환기 배관 시공 (고소 작업용 스카이 리프트)', quantity: 2640, price: 80000, laborCost: 30000, equipmentCost: 5000 },
      { id: 'c23', category: '기계및배관공사', name: '수도 공급용 동파이프 배관', spec: '위생 급배수 메인 관선 시공 (배관 인양용 윈치/크레인)', quantity: 3960, price: 41000, laborCost: 20000, equipmentCost: 3000 },
      { id: 'c24', category: '기계및배관공사', name: '배관 보온재 및 소음 마감', spec: '이중 배관 보온 및 단열 소음방지 (고소 스캐폴드/작업대)', quantity: 3300, price: 4000, laborCost: 0, equipmentCost: 500 },
      { id: 'c25', category: '기계및배관공사', name: '밸브류 및 위생 설비 소품', spec: '위생 기구 밸브 및 소품 가설 (화물 리프트 운반)', quantity: 1, price: 1400000, laborCost: 450000, equipmentCost: 100000 },
      { id: 'e29', category: '전기및소방공사', name: '난연 전선 배선 (F-CV 2.5sq 2C)', spec: '전등 및 전열 회로선 구성용 (배선공사)', quantity: 1800, price: 2500, laborCost: 1500, equipmentCost: 100 },
      { id: 'e30', category: '전기및소방공사', name: '난연 전선 배선 (F-CV 4.0sq 2C)', spec: '대용량 전력 기기 전원 공급선 구성', quantity: 900, price: 4200, laborCost: 2000, equipmentCost: 100 },
      { id: 'e31', category: '전기및소방공사', name: '메인 동력 케이블 배선 (F-CV 6.0sq 3C/4C)', spec: '배전반 분전함 인입선 배선공사', quantity: 450, price: 8500, laborCost: 3500, equipmentCost: 200 },
      { id: 'e32', category: '전기및소방공사', name: '전기배관용 난연 CD관 (16mm)', spec: '전선 보호용 가요 전선관 가설', quantity: 1500, price: 800, laborCost: 400, equipmentCost: 0 },
      { id: 'e33', category: '전기및소방공사', name: '전기배관용 난연 CD관 (22mm)', spec: '메인 인입 가요 전선관 가설', quantity: 750, price: 1400, laborCost: 600, equipmentCost: 0 },
      { id: 'c26', category: '인테리어공사', name: '석고보드 드라이월 및 벽체', spec: '벽체 및 천정 석고보드 가설 (보드 호이스트/윈치 인양)', quantity: 7260, price: 56500, laborCost: 45000, equipmentCost: 3000 },
      { id: 'c27', category: '인테리어공사', name: '마루 및 친환경 바닥재', spec: '원목 마루 및 친환경 본드 마감 (지게차/화물 리프트 양중)', quantity: 2805, price: 101000, laborCost: 65000, equipmentCost: 4000 },
      { id: 'c28', category: '인테리어공사', name: 'LED 미적 조명 및 인테리어 마감', spec: '실내 LED 디자인 조명 설치 마감 (이동식 비계/리프트)', quantity: 1, price: 2500000, laborCost: 850000, equipmentCost: 150000 }
    ]
  },
  {
    name: "🚜 토목·기초 공사",
    title: "2026 표준품셈 토목 터파기 및 기초 골조공사 견적서",
    items: [
      { id: 'g1', category: '토목공사', name: '현장 토공 터파기 및 굴착공사', spec: '2026 표준품셈 토사 굴착 기준 (㎡/㎥)', quantity: 1250, price: 43000, laborCost: 18000, equipmentCost: 25000 },
      { id: 'g2', category: '토목공사', name: '잔토 반출 및 사토 처리 (15톤 덤프)', spec: '사토장 반입비 및 운반비 포함', quantity: 1500, price: 40000, laborCost: 8000, equipmentCost: 32000 },
      { id: 'g3', category: '토목공사', name: 'CIP 흙막이 및 차수 가시설 공사', spec: '지하 굴착 안전 흙막이 벽체 및 띠장', quantity: 420, price: 165000, laborCost: 65000, equipmentCost: 45000 },
      { id: 'g4', category: '토목공사', name: '중장비 임대 - 굴착기 06W 및 미니굴착기', spec: '기초 터파기 및 되메우기 다짐 작업', quantity: 10, price: 750000, laborCost: 250000, equipmentCost: 500000 },
      { id: 'g5', category: '기초공사', name: '잡석 다짐 및 PE 필름·버림콘크리트', spec: '바닥 평탄화 및 먹매김 바탕 (규격 25-18-120)', quantity: 95, price: 122000, laborCost: 42000, equipmentCost: 15000 },
      { id: 'g6', category: '기초공사', name: '매트 기초 철근 가공·배근 (SD400 D13~D19)', spec: '기초 주근·부근 배근 및 스페이서 설치 (톤)', quantity: 24, price: 1160000, laborCost: 360000, equipmentCost: 80000 },
      { id: 'g7', category: '기초공사', name: '기초 매트 레미콘 타설 및 펌프카 압송', spec: '고강도 레미콘 25-24-150 및 바이브레이터 다짐', quantity: 280, price: 142000, laborCost: 48000, equipmentCost: 22000 }
    ]
  },
  {
    name: "🪑 인테리어·리모델링",
    title: "2026 표준품셈 실내 인테리어 및 리모델링 견적서",
    items: [
      { id: 'r1', category: '인테리어공사', name: '기존 마감재 철거 및 폐기물 반출', spec: '내부 가벽·바닥재 철거 및 지정 폐기물 처리', quantity: 165, price: 78000, laborCost: 45000, equipmentCost: 18000 },
      { id: 'r2', category: '칸막이공사', name: '경량 스터드 및 석고보드 2P 방음벽체', spec: '유리면 흡음재 충진 및 친환경 석고보드 마감', quantity: 320, price: 62000, laborCost: 36000, equipmentCost: 3000 },
      { id: 'r3', category: '방수공사', name: '화장실·주방 도막 및 시트 복합 방수', spec: '프라이머 도포 후 2중 방수 및 담수 테스트', quantity: 48, price: 68000, laborCost: 38000, equipmentCost: 4000 },
      { id: 'r4', category: '창호공사', name: '단열 이중창 교체 및 ABS·중문 도어 시공', spec: '단열 복층유리 창호 및 3연동 슬림 중문', quantity: 14, price: 420000, laborCost: 95000, equipmentCost: 15000 },
      { id: 'r5', category: '전기및소방공사', name: '전기 증설 배선 및 매입 LED 간접조명', spec: '난연 F-CV 배선 교체 및 라인조명·스위치 마감', quantity: 165, price: 85000, laborCost: 42000, equipmentCost: 5000 },
      { id: 'r6', category: '인테리어공사', name: '친환경 원목 마루 및 포세린 타일 마감', spec: '친환경 황토 본드 및 비둘기색 줄눈 시공', quantity: 165, price: 118000, laborCost: 58000, equipmentCost: 5000 },
      { id: 'r7', category: '인테리어공사', name: '친환경 도장·도배 및 맞춤 붙박이 가구', spec: '수성 도장·천연벽지 및 E0 등급 붙박이장', quantity: 1, price: 14500000, laborCost: 4800000, equipmentCost: 350000 }
    ]
  }
];

// 첫 화면 원터치 프리셋 「예시 30평으로 바로 해보기」 기본 조건
//  · 바닥 30평(약 99㎡) · 지상 2층 단독주택 · 지하 없음 — 숫자 입력 없이 한 번에 견적 미리보기
//  · 기존 정책 그대로: 무료 체험 1회를 사용하며, 이미 사용했고 이용권이 없으면 맞춤 계산 이용권(10,000원) 안내
const PRESET_30PYEONG = {
  buildingName: "예시 · 30평 단독주택",
  buildingUsage: "단독주택",
  buildingStructure: "철근콘크리트",
  landArea: 165,          // 약 50평 대지 (건폐율 약 60%)
  pyungArea: 30,
  buildingArea: 99,       // 30평 × 3.30578 ≒ 99㎡
  roofArea: 109,          // 99㎡ × 1.1
  floorsAbove: 2,
  floorsBelow: 0,
  floorHeight: 2.8,
  buildingHeight: 5.6,    // 지상 2층 × 2.8m
  waterLevel: 3,
  excavationDepth: 1.5,
  foundationThickness: 400,
  roofType: "스패니쉬 기와 마감",
  tier: "standard" as const,
  title: "예시 견적서 · 30평 단독주택 신축 (지상 2층)",
  prompt: "바닥면적 30평에 지상 2층 단독주택 신축 견적을 뽑아줘",
};

export const APP_CATEGORIES = [
  {
    id: 'estimate' as const,
    name: '스마트 견적 & 엑셀',
    sub: '표준품셈 기준 물량산출',
    badge: '물량·품셈',
    icon: FileSpreadsheet,
    color: 'amber',
    accentColor: '#f59e0b'
  },
  {
    id: 'blueprint' as const,
    name: '도면 3D 변환기',
    sub: '평면도·입면도·3D 조감도 변환',
    badge: 'HOT',
    icon: Home,
    color: 'emerald',
    accentColor: '#10b981'
  },
  {
    id: 'youtube' as const,
    name: '유튜브 크리에이터 동영상',
    sub: '건축 홍보 영상·쇼츠 대본 시트',
    badge: '홍보 영상',
    icon: Sparkles,
    color: 'orange',
    accentColor: '#f97316'
  },
  {
    id: 'avatar' as const,
    name: '아바타 실시간 브리핑',
    sub: 'AI 립싱크 브리핑·현장 비디오',
    badge: '실시간 AI',
    icon: Volume2,
    color: 'sky',
    accentColor: '#0ea5e9'
  }
];

export default function App() {
  const [activeTab, setActiveTab] = useState<'avatar' | 'estimate' | 'youtube' | 'blueprint'>('estimate');
  const [isMobileNavOpen, setIsMobileNavOpen] = useState<boolean>(false);
  const [estimateView, setEstimateView] = useState<'estimate' | 'bidding'>('estimate');
  // 첫 화면 「예시 30평으로 바로 해보기」 실행 후 히어로 카드 안에 보여 주는 견적 미리보기
  const [presetPreviewOpen, setPresetPreviewOpen] = useState<boolean>(false);
  // 제휴 전용 링크(?ref=pyeonhan24 · ?ref=pinda24)로 들어왔을 때 화면 맨 위에 띄우는 20% 할인 안내
  const [affiliateKey, setAffiliateKey] = useState<AffiliateKey | null>(() => {
    if (typeof window === 'undefined') return null;
    captureAffiliateReferral();
    return getActiveAffiliatePartner()?.key ?? null;
  });
  useEffect(() => {
    captureAffiliateReferral();
    setAffiliateKey(getActiveAffiliatePartner()?.key ?? null);
  }, []);
  
  // Custom briefing media player states
  const [briefingMode, setBriefingMode] = useState<'default' | 'youtube' | 'uploaded'>('default');
  const [briefingVideoUrl, setBriefingVideoUrl] = useState<string>('https://www.youtube.com/watch?v=1zz7qsxEksE');
  const [briefingUploadedVideo, setBriefingUploadedVideo] = useState<string | null>(null);

  const getYouTubeId = (url: string) => {
    if (!url) return null;
    const clean = url.trim();
    // Matches: youtube.com/watch?v=ID, youtu.be/ID, youtube.com/embed/ID, youtube.com/shorts/ID, etc.
    const regExp = /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([a-zA-Z0-9_-]{11})/;
    const match = clean.match(regExp);
    if (match && match[1]) return match[1];
    if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) return clean;
    return null;
  };

  const [image, setImage] = useState<string | null>(DEFAULT_AVATAR_IMAGE);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [mouthPosition, setMouthPosition] = useState({ ...DEFAULT_AVATAR_MOUTH.position }); // Percentage of image box (built-in avatar's mouth)
  const [mouthWidth, setMouthWidth] = useState(DEFAULT_AVATAR_MOUTH.width); // Percentage of image width
  const [mouthHeight, setMouthHeight] = useState(DEFAULT_AVATAR_MOUTH.height); // Percentage of image height
  const [narrationText, setNarrationText] = useState("안녕하십니까. 건축도면 자동설계 스마트 브리핑입니다. 입력하신 대지면적과 건축 규모, 앱에 내장된 표준품셈 기준 단가표로 산출한 공정별 예상 공사비와 주요 자재 물량, 설계 핵심 포인트를 알기 쉽게 안내해 드리겠습니다.");
  const [gender, setGender] = useState<'male' | 'female'>('female');
  const [voiceAge, setVoiceAge] = useState(30);
  const [timeLeft, setTimeLeft] = useState(0);
  const [isRecording, setIsRecording] = useState(false);

  // Blueprint Converter State variables
  const [blueprintMode, setBlueprintMode] = useState<'blueprint-to-building' | 'building-to-blueprint' | 'prompt-to-building'>('blueprint-to-building');
  const [blueprintFloorPlan, setBlueprintFloorPlan] = useState<string | null>(null);
  const [blueprintElevation, setBlueprintElevation] = useState<string | null>(null);
  const [blueprintBuilding, setBlueprintBuilding] = useState<string | null>(null);
  const [blueprintStyle, setBlueprintStyle] = useState<string>('modern');
  const [blueprintMaterials, setBlueprintMaterials] = useState<string>('노출 콘크리트, 전면 유리창, 친환경 목재, 따뜻한 톤의 간접 조명');
  const [isConvertingBlueprint, setIsConvertingBlueprint] = useState<boolean>(false);
  const [blueprintError, setBlueprintError] = useState<string | null>(null);
  const [blueprintResultBuilding, setBlueprintResultBuilding] = useState<string | null>(null);
  const [blueprintResultFloorPlan, setBlueprintResultFloorPlan] = useState<string | null>(null);
  const [blueprintResultElevation, setBlueprintResultElevation] = useState<string | null>(null);
  const [blueprintPrompt, setBlueprintPrompt] = useState<string | null>(null);
  const [blueprintPromptKorean, setBlueprintPromptKorean] = useState<string | null>(null);
  const [blueprintDescription, setBlueprintDescription] = useState<string | null>(null);

  // AI Custom Build Generator States (Text ➔ Blueprints & Rendering)
  const [buildGenPrompt, setBuildGenPrompt] = useState<string>("200평의 대지에 바닥평수 100평에 10층의 건물을 지을 수 있게 건물전경을 그려주고 도면도 만들어줘");
  const [isGeneratingBuildPlan, setIsGeneratingBuildPlan] = useState<boolean>(false);
  const [buildGenSpecs, setBuildGenSpecs] = useState<any>(null);
  const [buildGenBuildingImg, setBuildGenBuildingImg] = useState<string | null>(null);
  const [buildGenFloorPlanImg, setBuildGenFloorPlanImg] = useState<string | null>(null);
  const [buildGenElevationImg, setBuildGenElevationImg] = useState<string | null>(null);

  // 3D CAD Orbit Controller States
  const [orbitYaw, setOrbitYaw] = useState<number>(0);
  const [orbitPitch, setOrbitPitch] = useState<number>(0);
  const [isOrbitReRendering, setIsOrbitReRendering] = useState<boolean>(false);

  // YouTube Creator Sheet States
  const [creatorCommand, setCreatorCommand] = useState("");
  const [isProcessingCreatorSheet, setIsProcessingCreatorSheet] = useState(false);
  const [creatorSheetSummary, setCreatorSheetSummary] = useState(
    "유튜브 채널 성과 분석 및 효율 정산 시트입니다. 평균 참여율은 3.5%이며, 평균 수익 배수는 광고 대비 8.1배로 높은 마케팅 효율을 보이고 있습니다."
  );
  const [creatorSheetData, setCreatorSheetData] = useState<any[]>([
    { id: 1, title: "전원주택 단열재 시공 필수 체크리스트 5가지", views: 125000, likes: 4500, comments: 320, engagement: "3.8%", earnings: 450, adSpend: 50, roi: "9.0x" },
    { id: 2, title: "평당 500만원으로 고급 소형 전원주택 짓기 비결", views: 280000, likes: 12000, comments: 850, engagement: "4.6%", earnings: 1120, adSpend: 150, roi: "7.5x" },
    { id: 3, title: "목조주택 vs 콘크리트주택, 하자율 실제 비교해보니", views: 85000, likes: 2100, comments: 190, engagement: "2.7%", earnings: 290, adSpend: 30, roi: "9.7x" },
    { id: 4, title: "건축주들이 가장 후회하는 전원주택 인테리어 실수", views: 195000, likes: 6200, comments: 480, engagement: "3.4%", earnings: 780, adSpend: 100, roi: "7.8x" },
    { id: 5, title: "단독주택 마당 조경, 셀프로 하다가 병원비가 더 나옵니다", views: 142000, likes: 3900, comments: 270, engagement: "2.9%", earnings: 510, adSpend: 60, roi: "8.5x" },
  ]);

  // English Prompt Translation States
  const [koreanPromptManual, setKoreanPromptManual] = useState<string | null>(null);
  const [isTranslatingPrompt, setIsTranslatingPrompt] = useState<boolean>(false);

  // Reference Design Image for Custom Build Plan (Upload / Paste / Camera Capture)
  const [buildGenRefImage, setBuildGenRefImage] = useState<string | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState<boolean>(false);

  const buildGenVideoRef = useRef<HTMLVideoElement | null>(null);
  const buildGenStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (isCameraOpen) {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } })
        .then((stream) => {
          if (buildGenVideoRef.current) {
            buildGenVideoRef.current.srcObject = stream;
          }
          buildGenStreamRef.current = stream;
        })
        .catch((err) => {
          console.error("Camera access failed:", err);
          setBlueprintError("카메라 권한이 없거나 미디어 장치에 접근할 수 없습니다.");
          setIsCameraOpen(false);
        });
    } else {
      if (buildGenStreamRef.current) {
        buildGenStreamRef.current.getTracks().forEach(track => track.stop());
        buildGenStreamRef.current = null;
      }
    }

    return () => {
      if (buildGenStreamRef.current) {
        buildGenStreamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, [isCameraOpen]);

  const captureBuildGenPhoto = () => {
    if (buildGenVideoRef.current) {
      const canvas = document.createElement("canvas");
      canvas.width = buildGenVideoRef.current.videoWidth || 640;
      canvas.height = buildGenVideoRef.current.videoHeight || 480;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(buildGenVideoRef.current, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/png");
        setBuildGenRefImage(dataUrl);
        setIsCameraOpen(false);
      }
    }
  };

  // PWA Mobile App Installation States
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [isAppInstalled, setIsAppInstalled] = useState<boolean>(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  // 유료 경계 — 맞춤 계산 이용권 10,000원(calc) · 엑셀(.xlsx·14시트) 다운로드 50,000원(excel)
  //  · 첫 화면 기본 샘플 견적표 · 무료 체험 1회 맞춤 계산(AI 자연어/평수·층수) · 나라장터 입찰공고 조회 = 무료
  //  · 무료 1회 소진 후 추가 맞춤 계산 · 조건 변경 재계산 · A4 인쇄/PDF = 맞춤 계산 이용권(10,000원) 또는 엑셀(50,000원) 승인 주문
  //  · 엑셀(.xlsx·14시트) 다운로드 = 엑셀 50,000원 승인 주문 전용
  const [paywallProduct, setPaywallProduct] = useState<'calc' | 'excel' | null>(null);
  const [calcUnlocked, setCalcUnlocked] = useState<boolean>(false);
  const [excelUnlocked, setExcelUnlocked] = useState<boolean>(false);
  const [freeCalcUsed, setFreeCalcUsed] = useState<boolean>(() => getFreeCalcUsed());

  // 무료 체험(맞춤 계산 1회)을 화면에서 사용 처리하고, 서버 쿠키도 함께 소진한다.
  const markFreeCalcUsedLocal = () => {
    setFreeCalcUsed(true);
    saveFreeCalcUsed();
  };
  const markFreeCalcUsed = () => {
    markFreeCalcUsedLocal();
    void fetch('/api/calc-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ consumeFreeTrial: true }),
    }).catch(() => {});
  };
  // 입력칸을 타이핑하는 동안에는 매 글자마다 잠기지 않도록, 입력이 잠깐 멈추면(1.2초 뒤) 무료 1회를 소진한다.
  const freeCalcTimerRef = useRef<number | null>(null);
  const markFreeCalcUsedSoon = () => {
    if (typeof window === 'undefined') return;
    if (freeCalcTimerRef.current) window.clearTimeout(freeCalcTimerRef.current);
    freeCalcTimerRef.current = window.setTimeout(() => {
      freeCalcTimerRef.current = null;
      markFreeCalcUsed();
    }, 1200);
  };
  // 조건 변경처럼 화면에서 바로 다시 계산하는 동작의 잠금 확인. (무료 1회는 통과 후 소진)
  //  defer: true → 타이핑·연속 조작 한 묶음을 1회로 보고 입력이 멈춘 뒤 소진
  const checkCalcAllowed = (opts?: { defer?: boolean }): boolean => {
    if (calcUnlocked) return true;
    if (!freeCalcUsed) {
      if (opts?.defer) markFreeCalcUsedSoon();
      else markFreeCalcUsed();
      return true;
    }
    setPaywallProduct('calc');
    return false;
  };
  // 서버 맞춤 계산 API(/api/generate-quote · /api/generate-text-quote)에 넘길 승인 주문번호
  const calcOrderIdForRequest = (): string | undefined => {
    if (excelUnlocked) {
      const excelId = getSavedExcelOrderId();
      if (excelId) return excelId;
    }
    const calcId = getSavedCalcOrderId();
    return calcId || undefined;
  };

  // 저장된 승인 주문(엑셀 50,000원 / 맞춤 계산 10,000원)이 있으면 이용 권한을 켠다.
  // 엑셀(50,000원) 승인 주문이 있으면 화면 맞춤 계산도 함께 이용 가능하다.
  useEffect(() => {
    let cancelled = false;
    const fetchOrder = async (id: string): Promise<any | null> => {
      if (!id) return null;
      try {
        const res = await fetch(`/api/excel-orders/${encodeURIComponent(id)}`, { cache: 'no-store' });
        if (!res.ok) return null;
        const data = await res.json().catch(() => ({}));
        return data?.ok ? data.order : null;
      } catch {
        return null;
      }
    };
    void (async () => {
      let hasExcel = false;
      let hasCalc = false;
      const excelId = getSavedExcelOrderId();
      if (excelId) {
        const o = await fetchOrder(excelId);
        if (o?.status === 'approved' && (o.productType === 'excel' || !o.productType)) {
          hasExcel = true;
          hasCalc = true;
        }
      }
      const calcId = getSavedCalcOrderId();
      if (calcId) {
        const o = await fetchOrder(calcId);
        if (o?.status === 'approved' && (o.productType === 'calc' || o.productType === 'excel')) {
          hasCalc = true;
        }
      }
      if (!cancelled) {
        setExcelUnlocked(hasExcel);
        setCalcUnlocked(hasCalc);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || 
      (window.navigator as any).standalone === true;
    setIsAppInstalled(isStandalone);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };

    const handleAppInstalled = () => {
      setIsAppInstalled(true);
      setDeferredInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredInstallPrompt) {
      try {
        await deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          setIsAppInstalled(true);
        }
        // 설치를 취소해도 안내 모달을 띄우지 않고 그대로 닫습니다.
        setDeferredInstallPrompt(null);
        return;
      } catch (e) {
        console.error("Install prompt error:", e);
      }
    }
    setIsInstallModalOpen(true);
  };

  // YouTube Automation State variables
  const [ytTopic, setYtTopic] = useState("전원주택 지을 때 건축 공사비용 3천만원 무조건 아끼는 설계 꿀팁");
  const [isGeneratingYT, setIsGeneratingYT] = useState(false);
  const [ytProject, setYtProject] = useState<any>(null);
  const [ytCurrentSceneIndex, setYtCurrentSceneIndex] = useState(0);
  const [ytIsPlaying, setYtIsPlaying] = useState(false);
  const [ytAudioBlobUrl, setYtAudioBlobUrl] = useState<string | null>(null);
  const [loadingStep, setLoadingStep] = useState(0);
  const [isRecordingYT, setIsRecordingYT] = useState(false);
  const [ytRecordProgress, setYtRecordProgress] = useState(0);

  const ytAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioSourceRef = useRef<any>(null);

  // loading animation step text loop for YouTube Automation
  useEffect(() => {
    if (!isGeneratingYT) return;
    const steps = [
      "Gemini가 최신 바이럴 대본 기획안을 작성하는 중...",
      "유튜브 알고리즘용 고클릭 제목 및 태그 설계 중...",
      "각 장면에 알맞은 초고화질 Unsplash 연출 컷 매칭 중...",
      "AI 성우(Zephyr)가 나레이션 음성 립싱크를 녹음하는 중...",
      "오디오 트랙 합치기 및 고성능 랜더러 연동 중..."
    ];
    const interval = setInterval(() => {
      setLoadingStep((prev) => (prev + 1) % steps.length);
    }, 2500);
    return () => clearInterval(interval);
  }, [isGeneratingYT]);

  // Playback effect for YouTube automation simulator
  useEffect(() => {
    if (ytIsPlaying && ytProject && ytProject.scenes && ytProject.scenes[ytCurrentSceneIndex]) {
      const scene = ytProject.scenes[ytCurrentSceneIndex];
      if (scene.voiceBase64) {
        const rawBytes = b64ToUint8Array(scene.voiceBase64);
        const blob = buildAudioBlobFromTtsResponse(rawBytes, '', '', null);
        const url = URL.createObjectURL(blob);
        setYtAudioBlobUrl(url);

        if (ytAudioRef.current) {
          ytAudioRef.current.src = url;
          ytAudioRef.current.play().catch((err) => {
            console.error("Audio play blocked/failed:", err);
            // Fallback timeout on failure
            simulateSceneFallback(scene);
          });
          ytAudioRef.current.onended = () => {
            if (ytCurrentSceneIndex < ytProject.scenes.length - 1) {
              setYtCurrentSceneIndex(prev => prev + 1);
            } else {
              setYtIsPlaying(false);
              setYtCurrentSceneIndex(0);
            }
          };
        }
      } else {
        simulateSceneFallback(scene);
      }
    } else {
      if (ytAudioRef.current) {
        ytAudioRef.current.pause();
      }
    }
  }, [ytIsPlaying, ytCurrentSceneIndex, ytProject]);

  const simulateSceneFallback = (scene: any) => {
    const timer = setTimeout(() => {
      if (ytCurrentSceneIndex < ytProject.scenes.length - 1) {
        setYtCurrentSceneIndex(prev => prev + 1);
      } else {
        setYtIsPlaying(false);
        setYtCurrentSceneIndex(0);
      }
    }, (scene.duration || 5) * 1000);
    return () => clearTimeout(timer);
  };

  const generateYouTubeAutomation = async () => {
    if (!ytTopic.trim()) return;
    setIsGeneratingYT(true);
    setErrorHeader(null);
    setYtProject(null);
    setYtCurrentSceneIndex(0);
    setYtIsPlaying(false);
    setLoadingStep(0);

    try {
      const res = await fetch("/api/youtube/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: ytTopic }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to generate YouTube automation");
      }

      const data = await res.json();
      setYtProject(data);
    } catch (err: any) {
      console.error("YouTube automation failed:", err);
      setErrorHeader("유튜브 자동화 프로젝트 생성에 실패했습니다. (Gemini API 일시적 지연)");
    } finally {
      setIsGeneratingYT(false);
    }
  };
  const [showCaptions, setShowCaptions] = useState(true);
  const [isEditingSettings, setIsEditingSettings] = useState(false);

  // Estimate State variables
  const [estimateTitle, setEstimateTitle] = useState("정부고시 표준품셈 연동 종합 건축공사 견적서");
  const [clientName, setClientName] = useState("예비 건축주 귀하");
  const [estimateDate, setEstimateDate] = useState(new Date().toISOString().split('T')[0]);
  const [includeVAT, setIncludeVAT] = useState(true);

  // 견적서 발급 도구 상태 (공급자 정보 · 저장 목록)
  const LS_STORE: Storage | null = typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  const [supplierName, setSupplierName] = useState<string>('');
  const [supplierPhone, setSupplierPhone] = useState<string>('');
  const [supplierAddress, setSupplierAddress] = useState<string>('');
  const [supplierBizNo, setSupplierBizNo] = useState<string>('');
  const [savedQuotes, setSavedQuotes] = useState<any[]>([]);
  const [quoteSaveName, setQuoteSaveName] = useState<string>('');
  const [estimateItems, setEstimateItems] = useState<EstimateItem[]>([
    { id: 'c1', category: '토목공사', name: '토목 터파기 및 기초 굴착공사', spec: '2026년 표준품셈 터파기 기준', quantity: 3003, price: 43000, laborCost: 18000, equipmentCost: 25000 },
    { id: 'c2', category: '토목공사', name: '잔토 처리 및 사토', spec: '사토지 운반 포함 15톤 덤프', quantity: 3754, price: 40000, laborCost: 8000, equipmentCost: 32000 },
    { id: 'c3', category: '토목공사', name: '되메우기 및 흙막이', spec: '되메우기 및 토사 다짐', quantity: 1201, price: 30000, laborCost: 12000, equipmentCost: 18000 },
    { id: 'c1_1', category: '토목공사', name: '중장비 임대 - 궤도식 굴착기 포크레인 (0.6m³/06W)', spec: '터파기 및 기초 작업용 (일대)', quantity: 12, price: 750000, laborCost: 250000, equipmentCost: 500000 },
    { id: 'c1_2', category: '토목공사', name: '중장비 임대 - 미니 굴착기 포크레인 (0.2m³/02)', spec: '협소지 정리 및 복구 작업용 (일대)', quantity: 6, price: 450000, laborCost: 150000, equipmentCost: 300000 },
    { id: 'c4', category: '기초공사', name: '철골 컬럼 및 H빔 보강', spec: 'SD400 기둥 보강재 설치', quantity: 17, price: 1800000, laborCost: 450000, equipmentCost: 150000 },
    { id: 'c5_1', category: '기초공사', name: '레미콘 타설 (버림 콘크리트 규격 25-18-120)', spec: '구조물 바닥 평탄용 버림 콘크리트', quantity: 80, price: 120000, laborCost: 40000, equipmentCost: 15000 },
    { id: 'c5_2', category: '기초공사', name: '레미콘 타설 (기초 매트 규격 25-24-150)', spec: '기초 온통 매트 구조용 무근/철근콘크리트', quantity: 416, price: 135000, laborCost: 45000, equipmentCost: 15000 },
    { id: 'c5_3', category: '기초공사', name: '레미콘 타설 (옹벽/슬래브 규격 25-27-150)', spec: '건축 상부 지상 슬래브 및 내력벽 구조용', quantity: 300, price: 145000, laborCost: 50000, equipmentCost: 15000 },
    { id: 'c6_1', category: '기초공사', name: '거푸집 가설 조립 및 해체 (유로폼)', spec: '강재 거푸집 가설 (기초 및 벽체용)', quantity: 594, price: 48000, laborCost: 32000, equipmentCost: 5000 },
    { id: 'c7_1', category: '기초공사', name: '구조용 철근 가공 및 배근 - D10 (10mm)', spec: 'SD400 이형철근 가공 및 슬래브 조립 배근', quantity: 5, price: 1150000, laborCost: 350000, equipmentCost: 80000 },
    { id: 'c7_2', category: '기초공사', name: '구조용 철근 가공 및 배근 - D13 (13mm)', spec: 'SD400 이형철근 가공 및 내부 전단보강근 배근', quantity: 8, price: 1150000, laborCost: 350000, equipmentCost: 80000 },
    { id: 'c7_3', category: '기초공사', name: '구조용 철근 가공 및 배근 - D16 (16mm)', spec: 'SD400 이형철근 가공 및 기초/기둥 주철근 배근', quantity: 12, price: 1150000, laborCost: 350000, equipmentCost: 80000 },
    { id: 'c7_4', category: '기초공사', name: '구조용 철근 가공 및 배근 - D19 (19mm 이상)', spec: 'SD400 이형철근 대구경 기초용 가공 조립', quantity: 6, price: 1180000, laborCost: 360000, equipmentCost: 80000 },
    { id: 'c5_4', category: '기초공사', name: '중장비 임대 - 레미콘 콘크리트 펌프카 (붐 32m/55m)', spec: '고고도 및 장거리 콘크리트 압송 타설용', quantity: 8, price: 1200000, laborCost: 300000, equipmentCost: 900000 },
    { id: 'c4_1', category: '기초공사', name: '중장비 임대 - 하이드로 크레인 (25톤)', spec: '자재 인양 및 철골 목재 양중 작업용 (일대)', quantity: 5, price: 900000, laborCost: 200000, equipmentCost: 700000 },
    { id: 'c8', category: '방수공사', name: '스패니쉬 점토 기와', spec: '수입 기와 마감재 (자재 인양 크레인 포함)', quantity: 363, price: 50000, laborCost: 0, equipmentCost: 5000 },
    { id: 'c9', category: '방수공사', name: '지붕 방수 시트 및 합판', spec: '지붕 기초 방수 공정 (자재 양중 크레인)', quantity: 363, price: 14000, laborCost: 0, equipmentCost: 2000 },
    { id: 'c10', category: '방수공사', name: '지붕 기와공 노무 투입', spec: '지붕 기와 전문 기능공 (안전 비계 및 호이스트)', quantity: 18, price: 305000, laborCost: 290000, equipmentCost: 15000 },
    { id: 'c11', category: '방수공사', name: '최상층 옥상 우레탄 3회 도포 방수', spec: '옥상 스라브면 우레탄 방수 공정 (자재 펌프/호이스트)', quantity: 363, price: 63000, laborCost: 22000, equipmentCost: 3000 },
    { id: 'c12', category: '방수공사', name: '각 층 실내 액체 및 시트 방수', spec: '화장실, 다용도실 층간 방수 (리프트 이동)', quantity: 990, price: 35000, laborCost: 18000, equipmentCost: 2000 },
    { id: 'c13', category: '칸막이공사', name: '철근 콘크리트 칸막이 벽체 시공', spec: '방음 및 실내 격벽 구조 (콘크리트 펌프카 타설)', quantity: 5940, price: 140000, laborCost: 85000, equipmentCost: 10000 },
    { id: 'c14', category: '창호공사', name: '외벽 치장 세라믹 사이딩 마감', spec: '외벽 치장 세라믹 사이딩 시공 (크레인 이용 양중 포함)', quantity: 1650, price: 120000, laborCost: 45000, equipmentCost: 10000 },
    { id: 'c15', category: '창호공사', name: '외벽 고단열 복합 패널 시공', spec: '고단열 복합 샌드위치 패널 시공 (크레인 양중 작업)', quantity: 1320, price: 150000, laborCost: 50000, equipmentCost: 15000 },
    { id: 'c16', category: '창호공사', name: '외벽 비계 조립 및 안전망 설치', spec: '외벽 작업용 강관 비계 및 분진망 설치', quantity: 1980, price: 22000, laborCost: 12000, equipmentCost: 2000 },
    { id: 'c17', category: '창호공사', name: '시스템 알루미늄 이중 단열 유리창', spec: '시스템 알루미늄 이중 단열 창호 (유리 이송용 크레인 양중)', quantity: 594, price: 320000, laborCost: 85000, equipmentCost: 25000 },
    { id: 'c18', category: '창호공사', name: '강화유리 및 고정 단열 창틀', spec: '고정 단열 아존 창틀 복층유리 (크레인 이동 설치)', quantity: 396, price: 215000, laborCost: 60000, equipmentCost: 15000 },
    { id: 'c19', category: '창호공사', name: '현관 단열 방화 도어 시공', spec: '현관 갑종 단열 방화 도어 및 락세트 (크레인 이동)', quantity: 40, price: 610000, laborCost: 120000, equipmentCost: 40000 },
    { id: 'c20', category: '기계및배관공사', name: '기계실 및 공조실 공조기 AHU', spec: '공조기 AHU 유닛 공기조화기 (초대형 크레인 양중 안착)', quantity: 2, price: 10800000, laborCost: 1500000, equipmentCost: 800000 },
    { id: 'c21', category: '기계및배관공사', name: '옥상형 냉각탑 cooling tower', spec: '옥상 환수 순환계통 대형 냉각탑 (대형 크레인 옥상 양중)', quantity: 1, price: 16000000, laborCost: 2500000, equipmentCost: 1500000 },
    { id: 'c22', category: '기계및배관공사', name: '공조 덕트 및 기계 환기 배관', spec: '공조 덕트 및 배기 환기 배관 시공 (고소 작업용 스카이 리프트)', quantity: 2640, price: 80000, laborCost: 30000, equipmentCost: 5000 },
    { id: 'c23', category: '기계및배관공사', name: '수도 공급용 동파이프 배관', spec: '위생 급배수 메인 관선 시공 (배관 인양용 윈치/크레인)', quantity: 3960, price: 41000, laborCost: 20000, equipmentCost: 3000 },
    { id: 'c24', category: '기계및배관공사', name: '배관 보온재 및 소음 마감', spec: '이중 배관 보온 및 단열 소음방지 (고소 스캐폴드/작업대)', quantity: 3300, price: 4000, laborCost: 0, equipmentCost: 500 },
    { id: 'c25', category: '기계및배관공사', name: '밸브류 및 위생 설비 소품', spec: '위생 기구 밸브 및 소품 가설 (화물 리프트 운반)', quantity: 1, price: 1400000, laborCost: 450000, equipmentCost: 100000 },
    { id: 'e29', category: '전기및소방공사', name: '난연 전선 배선 (F-CV 2.5sq 2C)', spec: '전등 및 전열 회로선 구성용 (배선공사)', quantity: 1800, price: 2500, laborCost: 1500, equipmentCost: 100 },
    { id: 'e30', category: '전기및소방공사', name: '난연 전선 배선 (F-CV 4.0sq 2C)', spec: '대용량 전력 기기 전원 공급선 구성', quantity: 900, price: 4200, laborCost: 2000, equipmentCost: 100 },
    { id: 'e31', category: '전기및소방공사', name: '메인 동력 케이블 배선 (F-CV 6.0sq 3C/4C)', spec: '배전반 분전함 인입선 배선공사', quantity: 450, price: 8500, laborCost: 3500, equipmentCost: 200 },
    { id: 'e32', category: '전기및소방공사', name: '전기배관용 난연 CD관 (16mm)', spec: '전선 보호용 가요 전선관 가설', quantity: 1500, price: 800, laborCost: 400, equipmentCost: 0 },
    { id: 'e33', category: '전기및소방공사', name: '전기배관용 난연 CD관 (22mm)', spec: '메인 인입 가요 전선관 가설', quantity: 750, price: 1400, laborCost: 600, equipmentCost: 0 },
    { id: 'c26', category: '인테리어공사', name: '석고보드 드라이월 및 벽체', spec: '벽체 및 천정 석고보드 가설 (보드 호이스트/윈치 인양)', quantity: 7260, price: 56500, laborCost: 45000, equipmentCost: 3000 },
    { id: 'c27', category: '인테리어공사', name: '마루 및 친환경 바닥재', spec: '원목 마루 및 친환경 본드 마감 (지게차/화물 리프트 양중)', quantity: 2805, price: 101000, laborCost: 65000, equipmentCost: 4000 },
    { id: 'c28', category: '인테리어공사', name: 'LED 미적 조명 및 인테리어 마감', spec: '실내 LED 디자인 조명 설치 마감 (이동식 비계/리프트)', quantity: 1, price: 2500000, laborCost: 850000, equipmentCost: 150000 }
  ]);
  
  const [softCostItems, setSoftCostItems] = useState<EstimateItem[]>([
    { id: 's1', category: '부대비용', name: '설계 및 감리비', spec: '연면적 기준 (총 공사비의 약 5~8%)', quantity: 1, price: 550000000, laborCost: 0, equipmentCost: 0 },
    { id: 's2', category: '부대비용', name: '인허가 비용 및 각종 제세공과금', spec: '취득세, 대체산림/초지조성비, 면허세 등', quantity: 1, price: 180000000, laborCost: 0, equipmentCost: 0 },
    { id: 's3', category: '부대비용', name: '기반시설 인입비 (수도·전기·가스)', spec: '공사지 메인 관로 인입 및 분담금', quantity: 1, price: 80000000, laborCost: 0, equipmentCost: 0 },
    { id: 's4', category: '부대비용', name: '광역교통/학교/환경개선 부담금', spec: '법정 의무 부과금 및 개발 부담금', quantity: 1, price: 50000000, laborCost: 0, equipmentCost: 0 },
    { id: 's5', category: '부대비용', name: 'PF 금융 비용 및 대출 기성 이자', spec: 'PF 대출 수수료, 수수료 자문비, 선이자 분', quantity: 1, price: 750000000, laborCost: 0, equipmentCost: 0 },
    { id: 's6', category: '부대비용', name: '기타 비상 예비비 및 민원 대처비', spec: '지반 암반 돌발 공사 대처 및 인근 민원비', quantity: 1, price: 300000000, laborCost: 0, equipmentCost: 0 }
  ]);
  const [subSheetTab, setSubSheetTab] = useState<'construction' | 'soft_cost' | 'quantity_takeoff'>('construction');
  const [costTier, setCostTier] = useState<'economy' | 'standard' | 'premium' | 'luxury'>('standard');
  
  // AI Building Analysis & Dimension customizer states
  const [naturalLanguagePrompt, setNaturalLanguagePrompt] = useState("바닥면적 100평에 지하 2층, 지상 10층높이의 상가 빌딩 설계 및 자재 물량 품셈 견적을 뽑아줘");
  const [isGeneratingTextQuote, setIsGeneratingTextQuote] = useState(false);

  // Master Construction Input Specification ("입력정보")
  const [masterBuildingName, setMasterBuildingName] = useState("스마트 복합타워");
  const [masterBuildingUsage, setMasterBuildingUsage] = useState("주상복합");
  const [masterBuildingStructure, setMasterBuildingStructure] = useState("철근콘크리트");
  const [masterLandArea, setMasterLandArea] = useState<number>(1000);
  const [masterPyungArea, setMasterPyungArea] = useState<number>(100);
  const [masterBuildingArea, setMasterBuildingArea] = useState<number>(330);
  const [masterFloorsAbove, setMasterFloorsAbove] = useState<number>(10);
  const [masterFloorsBelow, setMasterFloorsBelow] = useState<number>(2);
  const [masterBuildingHeight, setMasterBuildingHeight] = useState<number>(30);
  const [masterFloorHeight, setMasterFloorHeight] = useState<number>(2.5);
  const [masterWaterLevel, setMasterWaterLevel] = useState<number>(5);
  const [masterExcavationDepth, setMasterExcavationDepth] = useState<number>(7);
  const [masterFoundationThickness, setMasterFoundationThickness] = useState<number>(1200);
  const [masterRoofType, setMasterRoofType] = useState("스패니쉬 기와 마감");
  const [masterRoofArea, setMasterRoofArea] = useState<number>(363);
  const [isAutoSync, setIsAutoSync] = useState(true);
  const [isInputAutoMode, setIsInputAutoMode] = useState(true);
  const [syncNotice, setSyncNotice] = useState<{ visible: boolean; message: string }>({
    visible: false,
    message: ''
  });

  const [buildingPhoto, setBuildingPhoto] = useState<string | null>(null);
  const [isAnalyzingPhoto, setIsAnalyzingPhoto] = useState(false);
  const [imaginedFloorPlan, setImaginedFloorPlan] = useState("");
  const [imaginedElevation, setImaginedElevation] = useState("");
  const [imaginedSchematic, setImaginedSchematic] = useState("");
  
  const [buildingWidth, setBuildingWidth] = useState(20);
  const [buildingLength, setBuildingLength] = useState(15);
  const [buildingHeight, setBuildingHeight] = useState(8);
  const [isGeneratingQuote, setIsGeneratingQuote] = useState(false);

  // Directly typed MM values for manual spec override
  const [inputWidthMM, setInputWidthMM] = useState<string>("20000");
  const [inputLengthMM, setInputLengthMM] = useState<string>("15000");
  const [inputHeightMM, setInputHeightMM] = useState<string>("8000");

  // Scanned blueprint scope and analysis state
  const [selectedScope, setSelectedScope] = useState<string>("all");
  const [blueprintScanImage, setBlueprintScanImage] = useState<string | null>(null);
  const [isScanningBlueprint, setIsScanningBlueprint] = useState<boolean>(false);
  const [scanReport, setScanReport] = useState<string>("");

  useEffect(() => {
    const widthMM = Math.round(buildingWidth * 1000).toString();
    if (parseFloat(inputWidthMM) !== buildingWidth * 1000) {
      setInputWidthMM(widthMM);
    }
  }, [buildingWidth]);

  useEffect(() => {
    const lengthMM = Math.round(buildingLength * 1000).toString();
    if (parseFloat(inputLengthMM) !== buildingLength * 1000) {
      setInputLengthMM(lengthMM);
    }
  }, [buildingLength]);

  useEffect(() => {
    const heightMM = Math.round(buildingHeight * 1000).toString();
    if (parseFloat(inputHeightMM) !== buildingHeight * 1000) {
      setInputHeightMM(heightMM);
    }
  }, [buildingHeight]);

  const costMultipliers = {
    economy: 0.75,
    standard: 1.00,
    premium: 1.35,
    luxury: 1.70
  };

  // 입력값으로 견적 항목 수량·단가를 다시 계산해 '새 목록'으로 돌려준다.
  // (템플릿을 막 불러온 목록처럼 state 반영 전 목록에도 바로 적용할 수 있게 순수 함수로 둔다)
  const buildRecalculatedItems = (
    items: EstimateItem[],
    area: number,
    above: number,
    below: number,
    height: number,
    excavation: number,
    foundation: number,
    roof: number,
    tier: 'economy' | 'standard' | 'premium' | 'luxury' = costTier
  ): EstimateItem[] => {
    const totalFloorArea = area * (above + below);
    const mult = costMultipliers[tier];
    return items.map(item => {
      let qty = item.quantity;
      if (item.id === 'c1') qty = Math.round((area * 1.3) * excavation);
      else if (item.id === 'c2') qty = Math.round(((area * 1.3) * excavation) * 1.25);
      else if (item.id === 'c3') qty = Math.round(((area * 1.3) * excavation) * 0.4);
      else if (item.id === 'c1_1') qty = Math.max(3, Math.round(1.5 * excavation * (above + below)));
      else if (item.id === 'c1_2') qty = Math.max(2, Math.round(1.0 * excavation * (above + below)));
      else if (item.id === 'c4') qty = Math.round(area * 0.05);
      else if (item.id === 'c5_1') qty = Math.round(area * 0.1);
      else if (item.id === 'c5_2') qty = Math.round(area * (foundation / 1000) * 1.05);
      else if (item.id === 'c5_3') qty = Math.round(area * 0.25 * (above + below) * 1.05);
      else if (item.id === 'c6_1') qty = Math.round(area * 1.8 * (above + below));
      else if (item.id === 'c7_1') qty = Math.round(area * (above + below) * 0.015);
      else if (item.id === 'c7_2') qty = Math.round(area * (above + below) * 0.025);
      else if (item.id === 'c7_3') qty = Math.round(area * (above + below) * 0.035);
      else if (item.id === 'c7_4') qty = Math.round(area * (above + below) * 0.020);
      else if (item.id === 'c5_4') qty = Math.max(1, Math.round(2 * (above + below)));
      else if (item.id === 'c4_1') qty = Math.max(1, Math.round(1.5 * (above + below)));
      else if (item.id === 'c8') qty = Math.round(roof);
      else if (item.id === 'c9') qty = Math.round(roof);
      else if (item.id === 'c10') qty = Math.round(roof * 0.05);
      else if (item.id === 'c11') qty = Math.round(area * 1.1);
      else if (item.id === 'c12') qty = Math.round(totalFloorArea * 0.3);
      else if (item.id === 'c13') qty = Math.round(totalFloorArea * 1.8);
      else if (item.id === 'c14') qty = Math.round(totalFloorArea * 0.5);
      else if (item.id === 'c15') qty = Math.round(totalFloorArea * 0.4);
      else if (item.id === 'c16') qty = Math.round(totalFloorArea * 0.6);
      else if (item.id === 'c17') qty = Math.round(totalFloorArea * 0.18);
      else if (item.id === 'c18') qty = Math.round(totalFloorArea * 0.12);
      else if (item.id === 'c19') qty = Math.round(above * 4);
      else if (item.id === 'c20') qty = totalFloorArea > 1000 ? 2 : 1;
      else if (item.id === 'c21') qty = 1;
      else if (item.id === 'c22') qty = Math.round(totalFloorArea * 0.8);
      else if (item.id === 'c23') qty = Math.round(totalFloorArea * 1.2);
      else if (item.id === 'c24') qty = Math.round(totalFloorArea * 1.0);
      else if (item.id === 'c25') qty = 1;
      else if (item.id === 'e29') qty = Math.round(totalFloorArea * 5);
      else if (item.id === 'e30') qty = Math.round(totalFloorArea * 2);
      else if (item.id === 'e31') qty = Math.round(totalFloorArea * 1);
      else if (item.id === 'e32') qty = Math.round(totalFloorArea * 4);
      else if (item.id === 'e33') qty = Math.round(totalFloorArea * 1.5);
      else if (item.id === 'c26') qty = Math.round(totalFloorArea * 2.2);
      else if (item.id === 'c27') qty = Math.round(totalFloorArea * 0.85);
      else if (item.id === 'c28') qty = 1;

      // Apply cost tier to unit price, laborCost, equipmentCost
      const baseItem = QUOTE_TEMPLATES[1].items.find(b => b.id === item.id) as any;
      let pPrice = item.price;
      let pLabor = item.laborCost;
      let pEquip = item.equipmentCost;

      if (baseItem) {
        pPrice = Math.round((baseItem.price * mult) / 100) * 100;
        if (baseItem.laborCost !== undefined) {
          pLabor = Math.round((baseItem.laborCost * mult) / 100) * 100;
        }
        if (baseItem.equipmentCost !== undefined) {
          pEquip = Math.round((baseItem.equipmentCost * mult) / 100) * 100;
        }
      }

      return {
        ...item,
        quantity: qty,
        price: pPrice,
        laborCost: pLabor,
        equipmentCost: pEquip
      };
    });
  };

  const recalculateAllQuantities = (
    area: number,
    above: number,
    below: number,
    height: number,
    excavation: number,
    foundation: number,
    roof: number,
    tier: 'economy' | 'standard' | 'premium' | 'luxury' = costTier
  ) => {
    setEstimateItems(prev => buildRecalculatedItems(prev, area, above, below, height, excavation, foundation, roof, tier));
  };

  const recalculateSoftCosts = (
    pyung: number,
    above: number,
    below: number,
    tier: 'economy' | 'standard' | 'premium' | 'luxury' = costTier
  ) => {
    const currentTotalPyung = pyung * (above + below);
    const baseTotalPyung = 1200; // 100 pyeong * (10 + 2 floors)
    const multiplier = (currentTotalPyung / baseTotalPyung) * costMultipliers[tier];

    setSoftCostItems(prev => prev.map(item => {
      let basePrice = item.price;
      if (item.id === 's1') basePrice = 550000000;
      else if (item.id === 's2') basePrice = 180000000;
      else if (item.id === 's3') basePrice = 80000000;
      else if (item.id === 's4') basePrice = 50000000;
      else if (item.id === 's5') basePrice = 750000000;
      else if (item.id === 's6') basePrice = 300000000;
      else return item; // Keep user-defined manual items as is

      // Proportional scale, rounded to nearest 10,000 KRW
      const scaledPrice = Math.round((basePrice * multiplier) / 10000) * 10000;
      return { ...item, price: scaledPrice };
    }));
  };

  useEffect(() => {
    if (isAutoSync) {
      recalculateAllQuantities(
        masterBuildingArea,
        masterFloorsAbove,
        masterFloorsBelow,
        masterBuildingHeight,
        masterExcavationDepth,
        masterFoundationThickness,
        masterRoofArea,
        costTier
      );
      recalculateSoftCosts(
        masterPyungArea,
        masterFloorsAbove,
        masterFloorsBelow,
        costTier
      );
    }
  }, [
    isAutoSync,
    masterBuildingArea,
    masterPyungArea,
    masterFloorsAbove,
    masterFloorsBelow,
    masterBuildingHeight,
    masterExcavationDepth,
    masterFoundationThickness,
    masterRoofArea,
    costTier
  ]);

  const syncSpecsToEstimator = (specsToSync?: any, shouldNavigate: boolean = false, silent: boolean = false) => {
    if (!specsToSync && !buildGenSpecs) {
      setSyncNotice({
        visible: true,
        message: "ℹ️ 아직 AI 도면 설계 결과가 없습니다. [2번 도면 3D 변환기]에서 건물을 먼저 만들면 그 규격을 그대로 가져옵니다. 지금 입력한 수치는 그대로 둡니다.",
      });
      setTimeout(() => setSyncNotice(prev => ({ ...prev, visible: false })), 5000);
      return;
    }
    const specs = specsToSync || buildGenSpecs;
    // 조건 변경 재계산: 무료 체험 1회 소진 후에는 승인된 calc/excel 주문이 있어야 한다.
    if (!checkCalcAllowed({ defer: true })) return;

    const footprintSqm = Math.round(specs.footprintAreaSqm || 396.7);
    const siteSqm = Math.round(specs.siteAreaSqm || 661.2);
    const pyung = Math.round(specs.footprintAreaPyeong || 120);
    const floors = specs.floors || 2;
    const belowFloors = typeof specs.floorsBelow === 'number' ? specs.floorsBelow : masterFloorsBelow;
    const isHanok = (specs.buildingType && specs.buildingType.includes("한옥")) || (specs.architecturalStyle && specs.architecturalStyle.includes("traditional"));
    
    const l = Math.round(Math.sqrt(footprintSqm / 1.2) * 10) / 10;
    const w = Math.round(l * 1.2 * 10) / 10;
    const h = (floors + belowFloors) * (isHanok ? 4.2 : 3.5);
    const roofSqm = Math.round(footprintSqm * 1.15);

    // Update physical and MM input states
    setBuildingWidth(w);
    setBuildingLength(l);
    setBuildingHeight(h);
    setInputWidthMM((w * 1000).toString());
    setInputLengthMM((l * 1000).toString());
    setInputHeightMM((h * 1000).toString());

    // Update master spec fields
    setMasterLandArea(siteSqm);
    setMasterBuildingArea(footprintSqm);
    setMasterPyungArea(pyung);
    setMasterFloorsAbove(floors);
    setMasterFloorsBelow(belowFloors);
    setMasterBuildingHeight(h);
    setMasterRoofArea(roofSqm);

    if (specs.buildingType) {
      setMasterBuildingUsage(specs.buildingType);
      setMasterBuildingName(`${specs.buildingType} 신축 프로젝트`);
    }

    if (isHanok) {
      setMasterBuildingStructure("전통 목구조 (배흘림기둥 & 팔작기와)");
      setMasterRoofType("전통 한식 토기와 마감");
    } else {
      setMasterBuildingStructure("철근콘크리트(RC) 라멘구조");
      setMasterRoofType("평지붕 우레탄 복합방수");
    }

    setIsAutoSync(true);

    // Recalculate all quantities immediately
    recalculateAllQuantities(
      footprintSqm,
      floors,
      belowFloors,
      h,
      masterExcavationDepth,
      masterFoundationThickness,
      roofSqm,
      costTier
    );

    if (!silent) {
      setSyncNotice({
        visible: true,
        message: `AI 설계 규격(대지 ${siteSqm}㎡ / 바닥 ${pyung}평 / 지상 ${floors}층 / ${specs.buildingType || '건물'})이 공사비 견적서에 성공적으로 자동 동기화되었습니다!`
      });

      setTimeout(() => {
        setSyncNotice(prev => ({ ...prev, visible: false }));
      }, 4500);
    }

    if (shouldNavigate) {
      setActiveTab('estimate');
    }
  };

  // 수동으로 숫자를 고치기 시작하면 AI 응답이 덮어쓰지 않도록 '수동 모드'로 자연 전환합니다.
  // 수량 재계산(자동동기화)은 그대로 켜 두어 연면적과 견적표가 입력값으로 즉시 다시 계산됩니다.
  const markManualInput = () => {
    if (isInputAutoMode) {
      setIsInputAutoMode(false);
      setSyncNotice({
        visible: true,
        message: "✍️ 직접 입력한 수치를 우선하도록 '수동 (직접 입력)' 모드로 자동 전환했습니다. 연면적과 견적표는 입력값으로 계속 다시 계산됩니다.",
      });
      setTimeout(() => setSyncNotice(prev => ({ ...prev, visible: false })), 4000);
    }
  };

  // 자연어 견적 산출 결과(건축물 기본 입력 정보)를 화면과 42개 공정 견적서에 그대로 반영합니다.
  const applyBuildingInfoToEstimator = (info: any): boolean => {
    if (!info || typeof info !== 'object') return false;
    const positive = (v: any) => typeof v === 'number' && isFinite(v) && v > 0;
    let changed = false;

    if (typeof info.buildingName === 'string' && info.buildingName.trim()) {
      setMasterBuildingName(info.buildingName.trim()); changed = true;
    }
    if (typeof info.buildingUsage === 'string' && info.buildingUsage.trim()) {
      setMasterBuildingUsage(info.buildingUsage.trim()); changed = true;
    }
    if (typeof info.buildingStructure === 'string' && info.buildingStructure.trim()) {
      setMasterBuildingStructure(info.buildingStructure.trim()); changed = true;
    }
    if (positive(info.landArea)) {
      setMasterLandArea(Math.round(info.landArea)); changed = true;
    }
    if (positive(info.buildingArea)) {
      const area = Math.round(info.buildingArea);
      const pyung = positive(info.buildingAreaPyeong)
        ? Math.round(info.buildingAreaPyeong * 10) / 10
        : Math.round((area / 3.30578) * 10) / 10;
      setMasterBuildingArea(area);
      setMasterPyungArea(pyung);
      setMasterRoofArea(Math.round(area * 1.1));
      changed = true;
    }
    if (positive(info.floorsAbove)) {
      setMasterFloorsAbove(Math.round(info.floorsAbove)); changed = true;
    }
    if (typeof info.floorsBelow === 'number' && isFinite(info.floorsBelow) && info.floorsBelow >= 0) {
      setMasterFloorsBelow(Math.round(info.floorsBelow)); changed = true;
    }
    if (positive(info.buildingHeight)) {
      setMasterBuildingHeight(Math.round(info.buildingHeight * 10) / 10); changed = true;
    }
    if (positive(info.floorHeight)) {
      setMasterFloorHeight(Math.round(info.floorHeight * 10) / 10); changed = true;
    }
    if (positive(info.waterLevel)) setMasterWaterLevel(info.waterLevel);
    if (positive(info.excavationDepth)) setMasterExcavationDepth(Math.round(info.excavationDepth * 10) / 10);
    if (positive(info.foundationThickness)) setMasterFoundationThickness(Math.round(info.foundationThickness));
    if (typeof info.roofType === 'string' && info.roofType.trim()) setMasterRoofType(info.roofType.trim());
    if (positive(info.roofArea)) setMasterRoofArea(Math.round(info.roofArea));

    // 견적 항목이 AI 문장으로 바뀌어 42개 공정표가 깨졌다면 표준 42개 공정표로 되돌립니다.
    setEstimateItems(prev => {
      const isStandard42 = prev.length >= 40 && prev.some(i => i.id === 'c1') && prev.some(i => i.id === 'c28');
      return isStandard42 ? prev : QUOTE_TEMPLATES[1].items.map(i => ({ ...i }));
    });

    setIsInputAutoMode(true);
    setIsAutoSync(true);
    return changed;
  };

  const [activeBlueprintTab, setActiveBlueprintTab] = useState<'floor' | 'elevation' | 'schematic'>('floor');
  const [errorHeader, setErrorHeader] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyzerRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const pendingPlayRef = useRef<boolean>(false);
  const isSpeechFallbackRef = useRef<boolean>(false);
  const connectedAudioElRef = useRef<HTMLAudioElement | null>(null);
  const decodedAudioBufferRef = useRef<AudioBuffer | null>(null);
  const bufferSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const playbackTokenRef = useRef<number>(0);
  const speechSessionIdRef = useRef<number>(0);

  const ensureAudioContextUnlocked = (): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return null;
    try {
      if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
        audioContextRef.current = new Ctx({ latencyHint: 'playback' });
      }
      if (audioContextRef.current.state === 'suspended') {
        audioContextRef.current.resume().catch(() => {});
      }
      return audioContextRef.current;
    } catch {
      return null;
    }
  };

  const stopBufferPlayback = () => {
    playbackTokenRef.current += 1;
    if (bufferSourceRef.current) {
      try {
        bufferSourceRef.current.onended = null;
        bufferSourceRef.current.stop();
      } catch {}
      try {
        bufferSourceRef.current.disconnect();
      } catch {}
      bufferSourceRef.current = null;
    }
  };

  const stopSpeechSynthesis = () => {
    speechSessionIdRef.current += 1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    isSpeechFallbackRef.current = false;
  };

  const cleanupAudioGraph = () => {
    stopBufferPlayback();
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (audioSourceRef.current) {
      try {
        audioSourceRef.current.disconnect();
      } catch {}
      audioSourceRef.current = null;
    }
    if (analyzerRef.current) {
      try {
        analyzerRef.current.disconnect();
      } catch {}
      analyzerRef.current = null;
    }
    connectedAudioElRef.current = null;
  };

  // Reset analyzer/source graph when source changes, then start pending playback cleanly
  useEffect(() => {
    cleanupAudioGraph();
    if (audioUrl && pendingPlayRef.current && decodedAudioBufferRef.current) {
      pendingPlayRef.current = false;
      void playDecodedAudioBuffer(decodedAudioBufferRef.current);
    } else if (!audioUrl) {
      setIsPlaying(false);
    }
    return () => {
      if (audioUrl && audioUrl.startsWith('blob:')) {
        URL.revokeObjectURL(audioUrl);
      }
    };
  }, [audioUrl]);

  const compressImage = (base64Str: string, maxWidth = 1024, maxHeight = 1024): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.8));
        } else {
          resolve(base64Str);
        }
      };
      img.onerror = () => resolve(base64Str);
      img.src = base64Str;
    });
  };

  const handleBuildingPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0];
    
    setIsAnalyzingPhoto(true);
    setErrorHeader(null);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const rawBase64 = reader.result as string;
        const compressedBase64 = await compressImage(rawBase64);
        setBuildingPhoto(compressedBase64);
        await analyzeBuildingPhoto(compressedBase64);
      } catch (err) {
        console.error("Compression or upload failed:", err);
        setErrorHeader("이미지 압축 및 로드 중 오류가 발생했습니다.");
        setIsAnalyzingPhoto(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const analyzeBuildingPhoto = async (base64Image: string) => {
    setIsAnalyzingPhoto(true);
    setErrorHeader(null);
    try {
      const res = await fetch("/api/analyze-building", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base64Image }),
      });
      if (!res.ok) {
        throw new Error("Failed to analyze image via server");
      }
      const result = await res.json();
      
      const fp = result.floorPlan || "평면도를 분석할 수 없습니다.";
      const el = result.elevation || "입면도를 분석할 수 없습니다.";
      const sc = result.schematic || "계통도를 분석할 수 없습니다.";
      
      setImaginedFloorPlan(fp);
      setImaginedElevation(el);
      setImaginedSchematic(sc);
      
      const w = typeof result.defaultWidth === 'number' ? result.defaultWidth : 20;
      const l = typeof result.defaultLength === 'number' ? result.defaultLength : 15;
      const h = typeof result.defaultHeight === 'number' ? result.defaultHeight : 8;
      
      setBuildingWidth(w);
      setBuildingLength(l);
      setBuildingHeight(h);
      
      await generateQuoteFromDimensions(base64Image, fp, el, sc, w, l, h);
      
    } catch (err) {
      console.error("Building analysis failed:", err);
      setErrorHeader("건물 전경 분석 도중 오류가 발생했습니다. 선명한 이미지 파일을 사용해 주세요.");
    } finally {
      setIsAnalyzingPhoto(false);
    }
  };

  const handleBlueprintScanUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0];
    
    setIsScanningBlueprint(true);
    setScanReport("");
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const rawBase64 = reader.result as string;
        const compressedBase64 = await compressImage(rawBase64);
        setBlueprintScanImage(compressedBase64);
        await scanBlueprintImage(compressedBase64);
      } catch (err) {
        console.error("Blueprint scan image read failed:", err);
        setErrorHeader("도면 이미지 처리 중 오류가 발생했습니다.");
        setIsScanningBlueprint(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const scanBlueprintImage = async (base64Image: string) => {
    setIsScanningBlueprint(true);
    try {
      const res = await fetch("/api/scan-blueprint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base64Image }),
      });
      if (!res.ok) {
        throw new Error("Failed to scan blueprint via server");
      }
      const result = await res.json();
      if (result.classification) {
        setSelectedScope(result.classification);
      }
      if (result.analysisReport) {
        setScanReport(result.analysisReport);
      }
    } catch (err) {
      console.error("Blueprint scanning failed:", err);
      setErrorHeader("도면 자동 해독 및 분류 스캔에 실패했습니다.");
    } finally {
      setIsScanningBlueprint(false);
    }
  };

  // 전경 사진/슬라이더에서 읽은 치수(가로·세로·높이 m)를 기본 입력 정보에 넣고
  // 표준 42개 공정 물량·견적을 그 치수로 다시 계산합니다.
  // (AI가 준 임의 품목·단가를 그대로 쓰면 금액이 수천억 단위로 튀어서 쓰지 않습니다)
  const applyDimensionsToEstimator = (width: number, length: number, height: number) => {
    const area = Math.max(1, Math.round(width * length));
    const floorHeight = 3.5;
    const floors = Math.max(1, Math.round(height / floorHeight));
    setMasterBuildingArea(area);
    setMasterPyungArea(Math.round((area / 3.30578) * 10) / 10);
    setMasterRoofArea(Math.round(area * 1.1));
    setMasterFloorsAbove(floors);
    setMasterBuildingHeight(Math.round(height * 10) / 10);
    setEstimateItems(prev => {
      const isStandard42 = prev.length >= 40 && prev.some(i => i.id === 'c1') && prev.some(i => i.id === 'c28');
      return isStandard42 ? prev : QUOTE_TEMPLATES[1].items.map(i => ({ ...i }));
    });
    setIsAutoSync(true);
    return { area, floors };
  };

  const generateQuoteFromDimensions = async (
    base64Image: string,
    floorPlan: string,
    elevation: string,
    schematic: string,
    width: number,
    length: number,
    height: number
  ) => {
    // 맞춤 계산 잠금: 무료 체험 1회 소진 후에는 승인된 calc/excel 주문이 있어야 다시 계산할 수 있다.
    if (!calcUnlocked && freeCalcUsed) {
      setPaywallProduct('calc');
      return;
    }
    setIsGeneratingQuote(true);
    setErrorHeader(null);
    try {
      // 서버 호출은 분석 기록(통계)·권한 확인용이며, 실패해도 치수 기반 견적은 그대로 진행합니다.
      try {
        const quoteRes = await fetch("/api/generate-quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ base64Image, floorPlan, elevation, schematic, width, length, height, orderId: calcOrderIdForRequest() }),
        });
        if (quoteRes.status === 402) {
          markFreeCalcUsedLocal();
          setPaywallProduct('calc');
          return;
        }
        if (quoteRes.ok && !calcUnlocked) markFreeCalcUsedLocal();
      } catch (e) {
        console.warn("Dimension quote API unavailable, using local calculation:", e);
      }

      const { area } = applyDimensionsToEstimator(width, length, height);
      setEstimateTitle(`AI 전경 매핑 정밀 견적서 (가로 ${width}m × 세로 ${length}m × 높이 ${height}m · 건축면적 ${area}㎡)`);
      setSyncNotice({
        visible: true,
        message: `✅ 전경에서 읽은 치수(가로 ${width}m × 세로 ${length}m × 높이 ${height}m)로 건축면적 ${area}㎡와 42개 공정 물량·견적을 바로 다시 계산했습니다.`,
      });
      setTimeout(() => setSyncNotice(prev => ({ ...prev, visible: false })), 6000);
    } catch (err) {
      console.error("Quotation generation failed:", err);
      setErrorHeader("견적 항목 산출 중 오류가 발생했습니다.");
    } finally {
      setIsGeneratingQuote(false);
    }
  };

  const generateDetailedQuoteFromText = async (promptText: string) => {
    // 맞춤 계산 잠금: 무료 체험 1회 소진 후에는 승인된 calc/excel 주문이 있어야 다시 계산할 수 있다.
    if (!calcUnlocked && freeCalcUsed) {
      setPaywallProduct('calc');
      return;
    }
    setIsGeneratingTextQuote(true);
    setErrorHeader(null);
    try {
      const res = await fetch("/api/generate-text-quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: promptText, orderId: calcOrderIdForRequest() }),
      });
      if (res.status === 402) {
        markFreeCalcUsedLocal();
        setPaywallProduct('calc');
        return;
      }
      if (!res.ok) {
        throw new Error("Failed to generate detailed quote from text");
      }
      if (!calcUnlocked) markFreeCalcUsedLocal();
      const responseData = await res.json();

      // 1) 문장에서 읽은 건축물 정보를 '건축물 기본 입력 정보'에 반영하고 42개 공정표를 다시 계산합니다.
      const applied = applyBuildingInfoToEstimator(responseData?.buildingInfo);

      if (applied) {
        const info = responseData?.buildingInfo || {};
        const pyungText = typeof info.buildingAreaPyeong === 'number'
          ? `${Math.round(info.buildingAreaPyeong * 10) / 10}평`
          : (typeof info.buildingArea === 'number' ? `${Math.round((info.buildingArea / 3.30578) * 10) / 10}평` : '바닥면적');
        const belowText = typeof info.floorsBelow === 'number' && info.floorsBelow > 0 ? ` · 지하 ${info.floorsBelow}층` : '';
        const aboveText = typeof info.floorsAbove === 'number' ? `지상 ${info.floorsAbove}층` : '';
        setEstimateTitle(`AI 자연어 견적서 (${info.buildingUsage || '건축물'} · 바닥 ${pyungText} · ${aboveText}${belowText})`);
        setSyncNotice({
          visible: true,
          message: `✅ 입력하신 문장에서 ${info.buildingUsage || '건축물'} · 바닥 ${pyungText} · ${aboveText}${belowText}${info.landArea ? ` · 대지 ${Math.round(info.landArea)}㎡` : ''}를 읽어 기본 입력 정보와 42개 공정 견적을 바로 다시 계산했습니다.`,
        });
        setTimeout(() => setSyncNotice(prev => ({ ...prev, visible: false })), 6000);
      } else if (Array.isArray(responseData) || (responseData?.items?.length > 0)) {
        setErrorHeader("문장에서 건축물 용도·면적·층수를 읽지 못했습니다. 예: '바닥면적 70평에 지하 1층, 지상 3층 상가 빌딩'처럼 면적과 층수를 함께 적어 주세요.");
      } else {
        setErrorHeader("상세 견적 산출 중 오류가 발생했습니다. (Gemini API 일시적 오류)");
      }
    } catch (err) {
      console.error("Text quotation generation failed:", err);
      setErrorHeader("상세 견적 산출 중 오류가 발생했습니다. (Gemini API 일시적 오류)");
    } finally {
      setIsGeneratingTextQuote(false);
    }
  };

  const onImageDrop = (acceptedFiles: File[]) => {
    if (!acceptedFiles || acceptedFiles.length === 0) return;
    const file = acceptedFiles[0];
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      if (result) {
        setImage(result);
        detectMouth(result);
      }
    };
    reader.readAsDataURL(file);
  };

  const { getRootProps: getImageRoot, getInputProps: getImageInput, open: openImage } = useDropzone({
    onDrop: onImageDrop,
    accept: { 'image/*': [] } as any,
    multiple: false,
    noClick: true,
    noKeyboard: true
  } as any);

  const onAudioDrop = (acceptedFiles: File[]) => {
    if (!acceptedFiles || acceptedFiles.length === 0) return;
    const file = acceptedFiles[0];
    decodedAudioBufferRef.current = null;
    const ctx = ensureAudioContextUnlocked();
    if (ctx) {
      file.arrayBuffer().then((buf) => ctx.decodeAudioData(buf.slice(0))).then((decoded) => {
        decodedAudioBufferRef.current = decoded;
      }).catch(() => {});
    }
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    const url = URL.createObjectURL(file);
    setAudioUrl(url);
  };

  const { getRootProps: getAudioRoot, getInputProps: getAudioInput, open: openAudio } = useDropzone({
    onDrop: onAudioDrop,
    accept: { 'audio/*': [] } as any,
    multiple: false,
    noClick: true,
    noKeyboard: true
  } as any);

  const detectMouth = async (base64Image: string) => {
    setIsProcessing(true);
    try {
      const res = await fetch("/api/detect-mouth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base64Image }),
      });
      if (!res.ok) {
        throw new Error("Failed to detect mouth via server");
      }
      const result = await res.json();
      setMouthPosition({ x: result.x, y: result.y });
      if (result.width_percent) setMouthWidth(result.width_percent);
      if (result.height_percent) setMouthHeight(result.height_percent);
    } catch (err) {
      console.error("AI Detection failed:", err);
    } finally {
      setIsProcessing(false);
    }
  };

  const downloadImage = () => {
    if (!image) return;
    const link = document.createElement('a');
    link.href = image;
    link.download = `whatsagent-avatar-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const downloadAudio = () => {
    if (!audioUrl) return;
    const link = document.createElement('a');
    link.href = audioUrl;
    link.download = `whatsagent-audio-${Date.now()}.wav`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const recordVideo = async () => {
    if (!audioUrl) return;

    // Ensure no overlapping playback before starting dedicated recording pipeline
    stopSpeechSynthesis();
    stopBufferPlayback();
    pendingPlayRef.current = false;
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlaying(false);
    setIsRecording(true);

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setIsRecording(false);
      return;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = image || DEFAULT_AVATAR_IMAGE;
    await new Promise((resolve) => {
      img.onload = resolve;
      img.onerror = resolve;
    });

    // Keep the recorded video in the same aspect ratio as the avatar photo so the
    // tuned mouth coordinates still line up when the clip is played back.
    const naturalW = img.naturalWidth || 1600;
    const naturalH = img.naturalHeight || 900;
    const recordWidth = Math.min(1600, naturalW);
    canvas.width = recordWidth;
    canvas.height = Math.round((recordWidth * naturalH) / naturalW);

    const stream = canvas.captureStream(30);

    // Use a dedicated temporary Audio element so we never double-bind audioRef.current to createMediaElementSource
    const recAudio = new Audio(audioUrl);
    recAudio.crossOrigin = "anonymous";

    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => {});
    }
    const source = audioCtx.createMediaElementSource(recAudio);
    const recAnalyser = audioCtx.createAnalyser();
    recAnalyser.fftSize = 256;
    const destination = audioCtx.createMediaStreamDestination();

    source.connect(recAnalyser);
    recAnalyser.connect(destination);
    recAnalyser.connect(audioCtx.destination);

    const combinedStream = new MediaStream([
      ...stream.getVideoTracks(),
      ...destination.stream.getAudioTracks()
    ]);

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(combinedStream, {
        mimeType: 'video/webm;codecs=vp9'
      });
    } catch {
      recorder = new MediaRecorder(combinedStream);
    }

    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `whatsagent-render-${Date.now()}.webm`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setIsRecording(false);

      try {
        recAudio.pause();
        recAudio.src = '';
        source.disconnect();
        recAnalyser.disconnect();
        destination.disconnect();
        audioCtx.close();
      } catch {}
    };

    const freqData = new Uint8Array(recAnalyser.frequencyBinCount);
    let startTime = 0;
    let smoothedVol = 0;

    const renderFrame = (now: number) => {
      if (!startTime) startTime = now;
      const elapsedMs = now - startTime;
      const tSec = elapsedMs / 1000;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      {
        recAnalyser.getByteFrequencyData(freqData);
        let sum = 0;
        for (let i = 0; i < freqData.length; i++) {
          sum += freqData[i];
        }
        const rawAvg = sum / freqData.length;
        const targetVol = rawAvg > 4 ? Math.min(100, rawAvg) : 0;
        const alpha = targetVol > smoothedVol ? 0.3 : 0.18;
        smoothedVol = smoothedVol + (targetVol - smoothedVol) * alpha;
        if (smoothedVol < 0.8 && targetVol === 0) smoothedVol = 0;

        const openAmt = smoothedVol > 2 ? smoothedVol : 0;

        const breatheScale = 1 + 0.006 * (1 - Math.cos((2 * Math.PI * tSec) / 3.2));
        const nodAmp = 1.2 + Math.min(0.8, (openAmt / 100) * 0.8);
        const nodDeg = -nodAmp * Math.cos((2 * Math.PI * tSec) / 4.5);
        const swayPhase = -Math.cos((2 * Math.PI * tSec) / 6.0);
        const swayX = 2 * (canvas.width / 640) * swayPhase;
        const swayDeg = 0.6 * swayPhase;

        ctx.save();
        ctx.translate(canvas.width / 2 + swayX, canvas.height / 2);
        ctx.rotate(((nodDeg + swayDeg) * Math.PI) / 180);
        ctx.scale(breatheScale, breatheScale);
        ctx.translate(-canvas.width / 2, -canvas.height / 2);

        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const offsetY = openAmt > 10 ? openAmt * 0.03 * (canvas.height / 600) : 0;
        const mScaleX = 1 + openAmt * 0.0022;
        const mX = (mouthPosition.x / 100) * canvas.width;
        const mY = (mouthPosition.y / 100) * canvas.height + offsetY;
        const mW = (mouthWidth / 100) * canvas.width * mScaleX;
        const mH = (mouthHeight / 100) * canvas.height;

        const toPxX = (vx: number) => mX + ((vx - 50) / 100) * mW;
        const toPxY = (vy: number) => mY + ((vy - 30) / 60) * mH;

        if (openAmt > 4) {
          ctx.fillStyle = `rgba(45, 10, 10, ${Math.min(0.92, 0.35 + openAmt * 0.015)})`;
          ctx.beginPath();
          ctx.moveTo(toPxX(10), toPxY(30));
          ctx.quadraticCurveTo(toPxX(50), toPxY(30 + openAmt * 0.55), toPxX(90), toPxY(30));
          ctx.quadraticCurveTo(toPxX(50), toPxY(30 - openAmt * 0.12), toPxX(10), toPxY(30));
          ctx.fill();
        }

        if (openAmt > 20) {
          const ty = openAmt * 0.05;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
          ctx.beginPath();
          ctx.moveTo(toPxX(25), toPxY(30 + ty));
          ctx.quadraticCurveTo(toPxX(50), toPxY(32 + ty), toPxX(75), toPxY(30 + ty));
          ctx.lineTo(toPxX(75), toPxY(28 + ty));
          ctx.quadraticCurveTo(toPxX(50), toPxY(26 + ty), toPxX(25), toPxY(28 + ty));
          ctx.closePath();
          ctx.fill();
        }

        ctx.fillStyle = '#ff3d71';
        ctx.strokeStyle = '#b21f44';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(toPxX(10), toPxY(30));
        ctx.quadraticCurveTo(toPxX(50), toPxY(30 + openAmt * 0.65), toPxX(90), toPxY(30));
        ctx.quadraticCurveTo(toPxX(50), toPxY(30 + openAmt * 0.5), toPxX(10), toPxY(30));
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ff5e8c';
        ctx.beginPath();
        ctx.moveTo(toPxX(10), toPxY(30));
        ctx.quadraticCurveTo(toPxX(50), toPxY(30 - openAmt * 0.2), toPxX(90), toPxY(30));
        ctx.quadraticCurveTo(toPxX(50), toPxY(30 - openAmt * 0.1), toPxX(10), toPxY(30));
        ctx.fill();
        ctx.stroke();

        ctx.restore();
      }

      if (showCaptions && narrationText) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        const padding = 40;
        const fontSize = 36;
        ctx.font = `${fontSize}px sans-serif`;

        const words = narrationText.split(' ');
        let line = '';
        const lines: string[] = [];
        for (const word of words) {
          const testLine = line + word + ' ';
          if (ctx.measureText(testLine).width > canvas.width - padding * 2) {
            lines.push(line);
            line = word + ' ';
          } else {
            line = testLine;
          }
        }
        lines.push(line);

        const boxHeight = lines.length * (fontSize + 10) + 40;
        ctx.fillRect(0, canvas.height - boxHeight, canvas.width, boxHeight);

        ctx.fillStyle = 'white';
        ctx.textAlign = 'center';
        lines.forEach((l, i) => {
          ctx.fillText(l, canvas.width / 2, canvas.height - boxHeight + 50 + i * (fontSize + 10));
        });
      }

      if (recorder.state === 'recording') {
        requestAnimationFrame(renderFrame);
      }
    };

    recAudio.currentTime = 0;
    recorder.start();
    recAudio.play().catch((err) => {
      console.error("Recording playback failed:", err);
      if (recorder.state === 'recording') recorder.stop();
    });
    requestAnimationFrame(renderFrame);

    recAudio.onended = () => {
      if (recorder.state === 'recording') {
        recorder.stop();
      }
    };
  };

  const recordYouTubeVideo = async () => {
    if (!ytProject || !ytProject.scenes || ytProject.scenes.length === 0) return;
    
    setIsRecordingYT(true);
    setYtRecordProgress(0);
    
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setIsRecordingYT(false);
      return;
    }
    
    // Standard 9:16 Shorts Resolution (Portrait HD)
    canvas.width = 1080;
    canvas.height = 1920;
    
    // Set up Audio Context for merging the scenes' audio
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const destination = audioCtx.createMediaStreamDestination();
    
    const canvasStream = canvas.captureStream(30);
    const combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...destination.stream.getAudioTracks()
    ]);
    
    // Use standard vp9 or vp8 for compatibility
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(combinedStream, {
        mimeType: 'video/webm;codecs=vp9'
      });
    } catch (e) {
      recorder = new MediaRecorder(combinedStream);
    }
    
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        chunks.push(e.data);
      }
    };
    
    let currentRecordSceneIdx = 0;
    let isSceneAudioPlaying = false;
    let sceneStartTime = 0;
    
    // Pre-load all scene images to ensure smooth recording
    const loadedImages: HTMLImageElement[] = [];
    for (let i = 0; i < ytProject.scenes.length; i++) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = ytProject.scenes[i].imageUrl;
      await new Promise((resolve) => {
        img.onload = resolve;
        img.onerror = resolve;
      });
      loadedImages.push(img);
    }
    
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `youtube-shorts-${Date.now()}.webm`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      setIsRecordingYT(false);
      setYtRecordProgress(100);
      audioCtx.close();
    };
    
    recorder.start();
    
    const renderRecordFrame = (now: number) => {
      if (!sceneStartTime) sceneStartTime = now;
      
      const scene = ytProject.scenes[currentRecordSceneIdx];
      const img = loadedImages[currentRecordSceneIdx];
      
      // 1. Draw scene image (with Cover fit)
      if (img && img.complete) {
        const scale = Math.max(canvas.width / img.width, canvas.height / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        const x = (canvas.width - w) / 2;
        const y = (canvas.height - h) / 2;
        ctx.drawImage(img, x, y, w, h);
        
        // Add subtle cinematic vignette gradient for premium look
        const gradient = ctx.createRadialGradient(
          canvas.width / 2, canvas.height / 2, 200,
          canvas.width / 2, canvas.height / 2, canvas.height / 1.5
        );
        gradient.addColorStop(0, 'rgba(0, 0, 0, 0.1)');
        gradient.addColorStop(1, 'rgba(0, 0, 0, 0.6)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      } else {
        ctx.fillStyle = '#1C1917';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      
      // 2. Draw Premium YouTube Shorts Overlay
      // Top row tags
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.roundRect(50, 80, 240, 64, 16);
      ctx.fill();
      
      ctx.fillStyle = 'white';
      ctx.font = '900 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SHORTS AI', 170, 112);
      
      // Right side likes & comments mock details for real Shorts aesthetic
      const buttonsY = [1100, 1260, 1420];
      const buttonLabels = ['145K', '2.4K', '공유'];
      buttonsY.forEach((bY, bIdx) => {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
        ctx.beginPath();
        ctx.arc(980, bY, 50, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
        ctx.lineWidth = 3;
        ctx.stroke();
        
        ctx.fillStyle = 'white';
        ctx.font = '900 24px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(buttonLabels[bIdx], 980, bY + 10);
      });
      
      // Bottom branding
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(100, canvas.height - 300, 50, 0, Math.PI * 2);
      ctx.fill();
      
      ctx.fillStyle = 'white';
      ctx.font = '900 40px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('견', 100, canvas.height - 285);
      
      ctx.fillStyle = 'white';
      ctx.textAlign = 'left';
      ctx.font = '900 38px sans-serif';
      ctx.fillText('@건축도면_자동설계', 170, canvas.height - 290);
      
      // Caption title
      ctx.fillStyle = 'white';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(ytProject.title, 50, canvas.height - 180);
      
      // 3. Subtitle (Styled inside a solid glowing capsule box)
      if (scene) {
        ctx.font = '900 46px sans-serif';
        const subtitleText = scene.subtitles;
        const textMetrics = ctx.measureText(subtitleText);
        const textWidth = textMetrics.width;
        const boxWidth = Math.min(canvas.width - 100, textWidth + 80);
        const boxHeight = 110;
        const boxX = (canvas.width - boxWidth) / 2;
        const boxY = canvas.height / 2 + 150;
        
        ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxWidth, boxHeight, 28);
        ctx.fill();
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 6;
        ctx.stroke();
        
        ctx.fillStyle = '#facc15';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(subtitleText, canvas.width / 2, boxY + boxHeight / 2);
      }
      
      // 4. Progress bar at the absolute bottom
      const totalScenes = ytProject.scenes.length;
      const progressRatio = (currentRecordSceneIdx + 1) / totalScenes;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.fillRect(0, canvas.height - 16, canvas.width, 16);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(0, canvas.height - 16, canvas.width * progressRatio, 16);
      
      // Audio stitching control
      if (!isSceneAudioPlaying) {
        isSceneAudioPlaying = true;
        setYtRecordProgress(Math.round((currentRecordSceneIdx / totalScenes) * 100));
        
        if (scene.voiceBase64) {
          const rawBytes = b64ToUint8Array(scene.voiceBase64);
          const blob = buildAudioBlobFromTtsResponse(rawBytes, '', '', null);
          const url = URL.createObjectURL(blob);
          
          const audio = new Audio(url);
          const sourceNode = audioCtx.createMediaElementSource(audio);
          sourceNode.connect(destination);
          sourceNode.connect(audioCtx.destination);
          
          audio.play().catch(console.error);
          
          audio.onended = () => {
            sourceNode.disconnect();
            audio.remove();
            URL.revokeObjectURL(url);
            
            if (currentRecordSceneIdx < totalScenes - 1) {
              currentRecordSceneIdx++;
              isSceneAudioPlaying = false;
              sceneStartTime = 0;
            } else {
              recorder.stop();
            }
          };
        } else {
          // Scene audio fallback
          setTimeout(() => {
            if (currentRecordSceneIdx < totalScenes - 1) {
              currentRecordSceneIdx++;
              isSceneAudioPlaying = false;
              sceneStartTime = 0;
            } else {
              recorder.stop();
            }
          }, (scene.duration || 5) * 1000);
        }
      }
      
      if (recorder.state === 'recording') {
        requestAnimationFrame(renderRecordFrame);
      }
    };
    
    requestAnimationFrame(renderRecordFrame);
  };

  const convertBlueprint = async () => {
    if (blueprintMode === 'blueprint-to-building' && !blueprintFloorPlan) {
      setBlueprintError("평면도 이미지를 먼저 업로드해주세요. (위의 '평면도 업로드' 영역을 탭하여 이미지 선택)");
      return;
    }
    if (blueprintMode === 'building-to-blueprint' && !blueprintBuilding) {
      setBlueprintError("건물 전경 사진을 먼저 업로드해주세요. (위의 '건물 사진 업로드' 영역을 탭하여 이미지 선택)");
      return;
    }

    setIsConvertingBlueprint(true);
    setBlueprintError(null);
    setBlueprintResultBuilding(null);
    setBlueprintResultFloorPlan(null);
    setBlueprintResultElevation(null);
    setBlueprintPrompt(null);
    setBlueprintPromptKorean(null);
    setBlueprintDescription(null);
    
    try {
      const response = await fetch('/api/convert-blueprint', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: blueprintMode,
          floorPlanImage: blueprintFloorPlan,
          elevationImage: blueprintElevation,
          buildingImage: blueprintBuilding,
          style: blueprintStyle,
          materials: blueprintMaterials
        }),
      });
      
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "변환 작업 중 오류가 발생했습니다.");
      }
      
      if (blueprintMode === 'blueprint-to-building') {
        setBlueprintResultBuilding(data.buildingImage);
        setBlueprintPrompt(data.renderPrompt);
        setBlueprintPromptKorean(data.renderPromptKorean);
      } else {
        setBlueprintResultFloorPlan(data.floorPlanImage);
        setBlueprintResultElevation(data.elevationImage);
        setBlueprintDescription(data.buildingDescription);
      }
    } catch (err: any) {
      console.error("Blueprint conversion error:", err);
      setBlueprintError(err.message || "서버 통신 실패 또는 타임아웃이 발생했습니다.");
    } finally {
      setIsConvertingBlueprint(false);
    }
  };

  const handleOrbitReRender = async () => {
    setErrorHeader('3D 재렌더링 · 동영상 제작은 아직 준비 중인 기능입니다. (현재 동작하지 않습니다)');
  };

  const handleCreatorSheetCommand = async () => {
    if (!creatorCommand.trim()) return;
    setIsProcessingCreatorSheet(true);
    try {
      const res = await fetch("/api/youtube/creator-optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sheetData: creatorSheetData,
          userCommand: creatorCommand
        })
      });
      if (!res.ok) throw new Error("API 연동 중 오류 발생");
      const data = await res.json();
      if (data.updatedSheetData) {
        setCreatorSheetData(data.updatedSheetData);
      }
      if (data.koreanExplanation) {
        setCreatorSheetSummary(data.koreanExplanation);
      }
      setCreatorCommand("");
    } catch (error: any) {
      console.error(error);
      setErrorHeader("시트 AI 연동 오류: " + (error.message || error));
    } finally {
      setIsProcessingCreatorSheet(false);
    }
  };

  const handleDownloadCreatorSheet = () => {
    const headers = ["No.", "비디오 제목", "조회수", "좋아요", "댓글 수", "참여율", "예상 수익($)", "광고 집행비($)", "수익률(ROI)"];
    const rows = creatorSheetData.map((row, idx) => [
      row.id || idx + 1,
      row.title,
      row.views,
      row.likes,
      row.comments,
      row.engagement,
      row.earnings,
      row.adSpend !== undefined ? row.adSpend : "",
      row.roi !== undefined ? row.roi : ""
    ]);
    
    let csvContent = "\uFEFF"; // BOM for UTF-8 Excel support
    csvContent += headers.join(",") + "\n";
    rows.forEach(r => {
      csvContent += r.map(val => `"${String(val).replace(/"/g, '""')}"`).join(",") + "\n";
    });

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `youtube-creator-sheet-${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleTranslatePrompt = async (promptText: string) => {
    if (!promptText) return;
    setIsTranslatingPrompt(true);
    try {
      const res = await fetch("/api/youtube/creator-optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sheetData: [],
          userCommand: `Translate the following English architectural rendering prompt into a clear, elegant Korean architectural instruction and manual/explanation under 900 characters: "${promptText}"`
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.koreanExplanation) {
          setKoreanPromptManual(data.koreanExplanation);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsTranslatingPrompt(false);
    }
  };

  const generateAIBuildingPlan = async () => {
    setIsGeneratingBuildPlan(true);
    setBlueprintError(null);
    setBuildGenSpecs(null);
    setBuildGenBuildingImg(null);
    setBuildGenFloorPlanImg(null);
    setBuildGenElevationImg(null);

    try {
      const response = await fetch('/api/ai-build-generator', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt: buildGenPrompt,
          refImage: buildGenRefImage
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "AI 건축 일괄 생성 중 오류가 발생했습니다.");
      }

      setBuildGenSpecs(data.parsedSpecs);
      setBuildGenBuildingImg(data.buildingImage);
      setBuildGenFloorPlanImg(data.floorPlanImage);
      setBuildGenElevationImg(data.elevationImage);
      if (data.imageError) {
        setBlueprintError(data.imageError);
      }

      // Automatically sync calculated dimensions to estimating inputs
      if (data.parsedSpecs) {
        if (isAutoSync) {
          syncSpecsToEstimator(data.parsedSpecs, false);
        } else {
          const { footprintAreaSqm, floors } = data.parsedSpecs;
          if (footprintAreaSqm && floors) {
            const l = Math.round(Math.sqrt(footprintAreaSqm / 1.2) * 10) / 10;
            const w = Math.round(l * 1.2 * 10) / 10;
            const h = floors * 3.5;
            setBuildingWidth(w);
            setBuildingLength(l);
            setBuildingHeight(h);
          }
        }
      }
    } catch (err: any) {
      console.error("AI Building plan generator error:", err);
      setBuildGenSpecs(null);
      setBuildGenBuildingImg(null);
      setBuildGenFloorPlanImg(null);
      setBuildGenElevationImg(null);
      setBlueprintError("AI 이미지 생성 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      if (isAutoSync) {
        // AI 이미지 서비스에 연결하지 못해도 견적 입력값은 기본 규격으로 유지한다.
        syncSpecsToEstimator({ siteAreaPyeong: 200, footprintAreaPyeong: 120, floors: 2, siteAreaSqm: 661.2, footprintAreaSqm: 396.7, totalFloorAreaSqm: 793.4, buildingType: "", architecturalStyle: "modern" }, false, true);
      } else {
        setBuildingWidth(20);
        setBuildingLength(20);
        setBuildingHeight(7);
      }
    } finally {
      setIsGeneratingBuildPlan(false);
    }
  };

  const addEstimateItem = () => {
    if (!checkCalcAllowed({ defer: true })) return;
    const newItem: EstimateItem = {
      id: Date.now().toString(),
      category: "기초공사",
      name: "새 품목",
      spec: "규격 또는 사양",
      quantity: 1,
      price: 0,
      laborCost: 0
    };
    setEstimateItems([...estimateItems, newItem]);
  };

  const deleteEstimateItem = (id: string) => {
    if (!checkCalcAllowed({ defer: true })) return;
    if (estimateItems.length <= 1) {
      setErrorHeader("최소 한 개의 품목은 유지해야 합니다.");
      return;
    }
    setEstimateItems(estimateItems.filter(item => item.id !== id));
  };

  const updateEstimateItem = (id: string, field: keyof EstimateItem, value: any) => {
    if (!checkCalcAllowed({ defer: true })) return;
    setEstimateItems(estimateItems.map(item => {
      if (item.id === id) {
        return { ...item, [field]: value };
      }
      return item;
    }));
  };

  const addSoftCostItem = () => {
    if (!checkCalcAllowed({ defer: true })) return;
    const newItem: EstimateItem = {
      id: Date.now().toString(),
      category: "부대비용",
      name: "새 부대비용 품목",
      spec: "규격 및 비고",
      quantity: 1,
      price: 0,
      laborCost: 0,
      equipmentCost: 0
    };
    setSoftCostItems([...softCostItems, newItem]);
  };

  const deleteSoftCostItem = (id: string) => {
    if (!checkCalcAllowed({ defer: true })) return;
    if (softCostItems.length <= 1) {
      setErrorHeader("최소 한 개의 부대비용 품목은 유지해야 합니다.");
      return;
    }
    setSoftCostItems(softCostItems.filter(item => item.id !== id));
  };

  const updateSoftCostItem = (id: string, field: keyof EstimateItem, value: any) => {
    if (!checkCalcAllowed({ defer: true })) return;
    setSoftCostItems(softCostItems.map(item => {
      if (item.id === id) {
        return { ...item, [field]: value };
      }
      return item;
    }));
  };

  const loadQuoteTemplate = (index: number) => {
    if (!checkCalcAllowed({ defer: true })) return;
    const template = QUOTE_TEMPLATES[index];
    setEstimateTitle(template.title);
    // 표준 공정 id(c1…)를 유지해야 현재 입력한 면적·층수로 수량이 다시 계산된다.
    const freshItems = template.items.map(item => ({ ...item })) as EstimateItem[];
    setEstimateItems(buildRecalculatedItems(
      freshItems,
      masterBuildingArea,
      masterFloorsAbove,
      masterFloorsBelow,
      masterBuildingHeight,
      masterExcavationDepth,
      masterFoundationThickness,
      masterRoofArea,
      costTier
    ));
  };

  const buildExcelPayload = () => ({
    estimateItems,
    softCostItems,
    estimateTitle,
    clientName,
    buildingWidth,
    buildingLength,
    buildingHeight,
    selectedScope,
    includeVAT,
    // Master inputs
    buildingName: masterBuildingName,
    buildingUsage: masterBuildingUsage,
    buildingStructure: masterBuildingStructure,
    landArea: masterLandArea,
    buildingArea: masterBuildingArea,
    floorsAbove: masterFloorsAbove,
    floorsBelow: masterFloorsBelow,
    buildingHeightMaster: masterBuildingHeight,
    floorHeight: masterFloorHeight,
    waterLevel: masterWaterLevel,
    excavationDepth: masterExcavationDepth,
    foundationThickness: masterFoundationThickness,
    roofType: masterRoofType,
    roofArea: masterRoofArea,
  });

  // 승인된 주문번호로 14시트 엑셀(.xlsx)을 내려받는다. 서버가 402/403이면 'blocked'(미승인·미입력).
  const downloadExcelWithOrder = async (orderId: string): Promise<'ok' | 'blocked' | 'failed'> => {
    try {
      const response = await fetch('/api/download-excel', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...buildExcelPayload(), orderId }),
      });

      if (response.status === 402 || response.status === 403) {
        return 'blocked';
      }
      if (!response.ok) {
        throw new Error(`Excel API HTTP ${response.status}`);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;

      const safeClientName = (clientName || "견적서").replace(/[\s\/\\?*:[\]]/g, "_");
      link.download = `건축자동프로그램_${safeClientName}_${Date.now()}.xlsx`;

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      return 'ok';
    } catch (e) {
      console.error("Excel download failed:", e);
      setErrorHeader("엑셀 다운로드에 실패했습니다. 잠시 후 다시 시도해 주세요.");
      return 'failed';
    }
  };

  // 엑셀(.xlsx · 14시트) 원본은 50,000원 유료 상품(productType: 'excel').
  // 승인된 엑셀 주문번호가 없으면 50,000원 무통장 입금 안내 모달을 띄우고, 있으면 바로 내려받는다.
  const exportToExcel = async () => {
    const savedOrderId = getSavedExcelOrderId();
    if (!savedOrderId) {
      setPaywallProduct('excel');
      return;
    }
    const result = await downloadExcelWithOrder(savedOrderId);
    if (result === 'blocked') {
      // 미승인·취소·없는 주문이거나 10,000원 맞춤 계산 주문 → 모달에서 엑셀 주문을 안내한다.
      setPaywallProduct('excel');
    }
  };

  // 엑셀 50,000원 주문이 승인되면 그 주문번호로 엑셀을 내려받고 모달을 닫는다.
  // (엑셀 승인 주문이 있으면 화면 맞춤 계산도 함께 이용 가능)
  const handleExcelOrderApproved = async (orderId: string) => {
    saveExcelOrderId(orderId);
    setExcelUnlocked(true);
    setCalcUnlocked(true);
    const result = await downloadExcelWithOrder(orderId);
    if (result === 'ok') {
      setPaywallProduct(null);
    }
  };

  // 맞춤 계산 이용권 10,000원 주문이 승인되면 잠금을 풀고 모달을 닫는다.
  const handleCalcOrderApproved = (orderId: string) => {
    saveCalcOrderId(orderId);
    setCalcUnlocked(true);
    setPaywallProduct(null);
  };

  const sendToVoiceBriefing = () => {
    const subTotal = estimateItems.reduce((sum, item) => sum + (item.quantity * item.price), 0);
    const vat = includeVAT ? Math.round(subTotal * 0.1) : 0;
    const grandTotal = subTotal + vat;
    const firstItem = estimateItems[0]?.name || "요청하신 품목";
    const moreCountText = estimateItems.length > 1 ? ` 외 ${estimateItems.length - 1}건` : '';

    const script = `안녕하세요, ${clientName} 고객님. 요청해주신 "${estimateTitle}"에 대한 실시간 브리핑을 안내해 드립니다. 이번 프로젝트의 총 합계 금액은 부가세를 ${includeVAT ? '포함하여 ' : '제외하고 '}총 ${grandTotal.toLocaleString()}원입니다. 주요 품목으로는 ${firstItem}${moreCountText}이 포함되어 있으며, 정밀한 항목들과 사양 및 상세 단가는 다운로드 받으실 수 있는 엑셀 파일에 빈틈없이 정리해 두었습니다. 꼼꼼히 확인해 주시고 의견 주시면 감사하겠습니다.`;

    setNarrationText(script);
    setActiveTab('avatar');
  };

  const detectAudioMimeByBytes = (bytes: Uint8Array): string | null => {
    if (bytes.length < 4) return null;
    // RIFF....WAVE -> WAV
    if (
      bytes.length >= 12 &&
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45
    ) {
      return 'audio/wav';
    }
    // ID3 tag or MP3 frame sync (0xFF 0xFB / 0xFF 0xF3 / 0xFF 0xF2)
    if (
      (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
      (bytes[0] === 0xff && (bytes[1] === 0xfb || bytes[1] === 0xf3 || bytes[1] === 0xf2))
    ) {
      return 'audio/mpeg';
    }
    // MP4 / M4A / AAC (ftyp at offset 4) or ADTS AAC sync
    if (
      (bytes.length >= 8 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) ||
      (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0)
    ) {
      return bytes[4] === 0x66 ? 'audio/mp4' : 'audio/aac';
    }
    // OggS -> Ogg
    if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
      return 'audio/ogg';
    }
    return null;
  };

  const buildAudioBlobFromTtsResponse = (
    bytes: Uint8Array,
    mimeFromData: string,
    headerContentType: string,
    headerSampleRate: string | null,
    sampleRateFromData?: number
  ): Blob => {
    const magicMime = detectAudioMimeByBytes(bytes);
    const candidateMime = (mimeFromData || headerContentType || '').toLowerCase();
    const baseMime = candidateMime.split(';')[0].trim();

    const isContainerMime =
      baseMime.startsWith('audio/') &&
      baseMime !== 'audio/l16' &&
      baseMime !== 'audio/pcm' &&
      baseMime !== 'audio/raw' &&
      baseMime !== 'audio/x-raw';

    if (magicMime || (isContainerMime && baseMime !== 'application/octet-stream')) {
      return new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
        type: magicMime || baseMime,
      });
    }

    // Raw PCM path (no audio container header and missing/octet-stream/PCM MIME)
    const parsedHeaderRate = headerSampleRate ? parseInt(headerSampleRate, 10) : NaN;
    const rateMatch = candidateMime.match(/rate=(\d+)/i);
    const parsedMimeRate = rateMatch ? parseInt(rateMatch[1], 10) : NaN;
    const sampleRate =
      Number.isFinite(parsedHeaderRate) && parsedHeaderRate > 0
        ? parsedHeaderRate
        : typeof sampleRateFromData === 'number' && sampleRateFromData > 0
          ? sampleRateFromData
          : Number.isFinite(parsedMimeRate) && parsedMimeRate > 0
            ? parsedMimeRate
            : 24000;

    const evenBytes = bytes.length % 2 === 0 ? bytes : bytes.subarray(0, bytes.length - 1);
    const wavData = encodeWav(evenBytes, sampleRate);
    return new Blob([wavData], { type: 'audio/wav' });
  };

  const pickCleanKoreanVoice = (preferGender: 'male' | 'female') => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const koVoices = voices.filter((v) => v.lang?.toLowerCase().startsWith('ko'));
    if (koVoices.length === 0) return null;
    const scoreVoice = (v: SpeechSynthesisVoice) => {
      const n = (v.name || '').toLowerCase();
      let score = 0;
      if (n.includes('natural') || n.includes('neural') || n.includes('online')) score += 45;
      if (n.includes('google') || n.includes('sunhi') || n.includes('yuna') || n.includes('heami') || n.includes('injoon')) score += 25;
      if (v.localService === false) score += 10;
      if (preferGender === 'female' && (n.includes('female') || n.includes('yuna') || n.includes('sunhi') || n.includes('heami') || n.includes('sora'))) score += 15;
      if (preferGender === 'male' && (n.includes('male') || n.includes('injoon') || n.includes('bongjin') || n.includes('hyunsuk'))) score += 15;
      return score;
    };
    return [...koVoices].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0];
  };

  const splitKoreanNarrationChunks = (text: string): string[] => {
    const cleaned = text.replace(/\s+/g, ' ').trim();
    if (!cleaned) return [];
    const rawParts = cleaned.split(/(?<=[.!?])\s+/).filter(Boolean);
    const chunks: string[] = [];
    for (const part of rawParts) {
      if (part.length <= 130) {
        chunks.push(part);
      } else {
        const subParts = part.split(/(?<=,)\s+/).filter(Boolean);
        let acc = '';
        for (const sub of subParts) {
          if ((acc + ' ' + sub).trim().length > 130 && acc) {
            chunks.push(acc.trim());
            acc = sub;
          } else {
            acc = acc ? `${acc} ${sub}` : sub;
          }
        }
        if (acc.trim()) chunks.push(acc.trim());
      }
    }
    return chunks.length > 0 ? chunks : [cleaned];
  };

  const startSpeechFallback = () => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    cleanupAudioGraph();
    decodedAudioBufferRef.current = null;
    pendingPlayRef.current = false;
    setAudioUrl(null);
    stopSpeechSynthesis();

    if ('speechSynthesis' in window && narrationText) {
      const sessionId = ++speechSessionIdRef.current;
      const chunks = splitKoreanNarrationChunks(narrationText);
      const selectedVoice = pickCleanKoreanVoice(gender);
      let idx = 0;

      const speakNextChunk = () => {
        if (speechSessionIdRef.current !== sessionId || idx >= chunks.length) {
          isSpeechFallbackRef.current = false;
          setIsPlaying(false);
          return;
        }
        const utterance = new SpeechSynthesisUtterance(chunks[idx]);
        utterance.lang = 'ko-KR';
        if (selectedVoice) {
          utterance.voice = selectedVoice;
        }
        // Keep pitch at 1.0 to avoid hoarse/raspy formant distortion in mobile OS speech engines
        utterance.rate = 0.98;
        utterance.pitch = 1.0;
        utterance.volume = 1.0;
        utterance.onstart = () => {
          if (speechSessionIdRef.current !== sessionId) return;
          isSpeechFallbackRef.current = true;
          setIsPlaying(true);
        };
        utterance.onend = () => {
          if (speechSessionIdRef.current !== sessionId) return;
          idx += 1;
          if (idx < chunks.length) {
            speakNextChunk();
          } else {
            isSpeechFallbackRef.current = false;
            setIsPlaying(false);
          }
        };
        utterance.onerror = () => {
          if (speechSessionIdRef.current !== sessionId) return;
          isSpeechFallbackRef.current = false;
          setIsPlaying(false);
        };
        window.speechSynthesis.speak(utterance);
      };

      speakNextChunk();
    }
  };

  const playDecodedAudioBuffer = async (audioBuffer: AudioBuffer): Promise<boolean> => {
    const ctx = ensureAudioContextUnlocked();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      stopSpeechSynthesis();
      stopBufferPlayback();

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;

      // Studio speech clarity chain: sub-bass rumble removal + soft limiter + clean gain
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 75;
      highpass.Q.value = 0.707;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 12;
      compressor.ratio.value = 3;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.15;

      const masterGain = ctx.createGain();
      masterGain.gain.value = 0.95;

      if (!analyzerRef.current) {
        const analyzer = ctx.createAnalyser();
        analyzer.fftSize = 256;
        analyzerRef.current = analyzer;
      }

      source.connect(highpass);
      highpass.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(analyzerRef.current);
      analyzerRef.current.connect(ctx.destination);

      const token = ++playbackTokenRef.current;
      bufferSourceRef.current = source;

      source.onended = () => {
        try {
          source.disconnect();
          highpass.disconnect();
          compressor.disconnect();
          masterGain.disconnect();
        } catch {}
        if (playbackTokenRef.current === token) {
          bufferSourceRef.current = null;
          setIsPlaying(false);
        }
      };

      source.start(0);
      setIsPlaying(true);
      return true;
    } catch {
      return false;
    }
  };

  const generateVoice = async () => {
    if (!narrationText) return;

    // Unlock Web Audio synchronously inside user gesture so mobile playback never fails after fetch
    const unlockedCtx = ensureAudioContextUnlocked();
    pendingPlayRef.current = true;

    // Completely stop any previous playback while generating new voice
    stopSpeechSynthesis();
    if (audioRef.current) {
      audioRef.current.pause();
    }
    cleanupAudioGraph();
    decodedAudioBufferRef.current = null;
    setIsPlaying(false);
    setIsProcessing(true);
    setErrorHeader(null);

    const estimatedSecs = Math.max(3, Math.ceil(narrationText.length / 15) + 2);
    setTimeLeft(estimatedSecs);

    const timer = setInterval(() => {
      setTimeLeft((prev) => (prev > 1 ? prev - 1 : 1));
    }, 1000);

    try {
      const res = await fetch("/api/generate-voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gender, voiceAge, narrationText }),
      });
      if (!res.ok) {
        throw new Error("Failed to generate voice via server");
      }
      const headerContentType = res.headers.get("X-Audio-Mime-Type") || res.headers.get("Content-Type") || "";
      const headerSampleRate = res.headers.get("X-Audio-Sample-Rate");
      const data = await res.json();
      const base64Audio = data.base64Audio;

      if (base64Audio) {
        const rawBytes = b64ToUint8Array(base64Audio);
        const blob = buildAudioBlobFromTtsResponse(
          rawBytes,
          data.mimeType || "",
          headerContentType,
          headerSampleRate,
          data.sampleRate
        );
        const url = URL.createObjectURL(blob);

        if (unlockedCtx) {
          try {
            const ab = await blob.arrayBuffer();
            decodedAudioBufferRef.current = await unlockedCtx.decodeAudioData(ab.slice(0));
          } catch {
            decodedAudioBufferRef.current = null;
          }
        }

        // useEffect([audioUrl]) or <audio onCanPlay> handles pendingPlayRef cleanly
        setAudioUrl(url);
      } else {
        pendingPlayRef.current = false;
        startSpeechFallback();
      }
    } catch (err: any) {
      console.warn("Voice Generation notice:", err);
      pendingPlayRef.current = false;
      startSpeechFallback();
    } finally {
      clearInterval(timer);
      setIsProcessing(false);
      setTimeLeft(0);
    }
  };

  const b64ToUint8Array = (b64Data: string) => {
    const byteCharacters = atob(b64Data);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    return new Uint8Array(byteNumbers);
  };

  const encodeWav = (samples: Uint8Array, sampleRate: number) => {
    const buffer = new ArrayBuffer(44 + samples.length);
    const view = new DataView(buffer);

    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + samples.length, true);
    writeString(view, 8, 'WAVE');

    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);

    writeString(view, 36, 'data');
    view.setUint32(40, samples.length, true);

    const samplesUint8 = new Uint8Array(buffer, 44);
    samplesUint8.set(samples);

    return buffer;
  };

  const writeString = (view: DataView, offset: number, string: string) => {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  };

  const playCurrentAudioElement = async () => {
    if (decodedAudioBufferRef.current) {
      const ok = await playDecodedAudioBuffer(decodedAudioBufferRef.current);
      if (ok) return;
    }

    const el = audioRef.current;
    if (!el) return;
    stopSpeechSynthesis();
    try {
      // Fallback direct <audio> playback without createMediaElementSource to avoid mobile crackling
      await el.play();
      setIsPlaying(true);
    } catch {
      // Graceful fallback to clean browser speech if autoplay policy blocked delayed <audio>
      startSpeechFallback();
    }
  };

  const handleAudioCanPlay = () => {
    if (pendingPlayRef.current && !decodedAudioBufferRef.current) {
      pendingPlayRef.current = false;
      void playCurrentAudioElement();
    }
  };

  const togglePlay = () => {
    ensureAudioContextUnlocked();
    if (isPlaying) {
      pendingPlayRef.current = false;
      stopSpeechSynthesis();
      stopBufferPlayback();
      if (audioRef.current) {
        audioRef.current.pause();
      }
      setIsPlaying(false);
      return;
    }

    stopSpeechSynthesis();
    if (decodedAudioBufferRef.current) {
      void playDecodedAudioBuffer(decodedAudioBufferRef.current);
      return;
    }
    if (audioRef.current && audioRef.current.readyState >= 2) {
      void playCurrentAudioElement();
    } else if (audioUrl) {
      pendingPlayRef.current = true;
    }
  };

  const handleMainPlayToggle = async () => {
    if (!image) return;
    ensureAudioContextUnlocked();

    if (isPlaying) {
      pendingPlayRef.current = false;
      stopSpeechSynthesis();
      stopBufferPlayback();
      if (audioRef.current) {
        audioRef.current.pause();
      }
      setIsPlaying(false);
      return;
    }

    stopSpeechSynthesis();
    if (!audioUrl && narrationText) {
      pendingPlayRef.current = true;
      await generateVoice();
      return;
    }

    togglePlay();
  };

  const calculateLaborCost = (item: EstimateItem) => {
    if (typeof item.laborCost === 'number') return item.laborCost;
    const laborKeywords = ["인부", "목공", "철근공", "작업", "인원", "품", "노무비", "공수", "공", "기능공", "인력", "타설", "시공", "마감", "방수공", "배관공"];
    const isLabor = laborKeywords.some(keyword => (item.name || "").includes(keyword) || (item.spec || "").includes(keyword));
    return isLabor ? item.price : 0;
  };

  const calculateEquipmentCost = (item: EstimateItem) => {
    if (typeof item.equipmentCost === 'number') return item.equipmentCost;
    const machineKeywords = ["덤프", "굴착", "장비", "포크레인", "크레인", "트럭", "중장비", "믹서", "펌프카", "항타기"];
    const isMachine = machineKeywords.some(keyword => (item.name || "").includes(keyword) || (item.spec || "").includes(keyword));
    return isMachine ? Math.max(0, item.price - (item.laborCost || 0)) : 0;
  };

  const subTotal = estimateItems.reduce((sum, item) => sum + (item.quantity * item.price), 0);
  const totalLaborCost = estimateItems.reduce((sum, item) => sum + (item.quantity * calculateLaborCost(item)), 0);
  const totalEquipmentCost = estimateItems.reduce((sum, item) => sum + (item.quantity * calculateEquipmentCost(item)), 0);
  const toolLossCost = Math.round(totalLaborCost * 0.03);
  const fourInsurances = Math.round(totalLaborCost * 0.085);
  const vat = includeVAT ? Math.round((subTotal + toolLossCost + fourInsurances) * 0.1) : 0;
  const grandTotal = subTotal + toolLossCost + fourInsurances + vat;

  const softCostSubTotal = softCostItems.reduce((sum, item) => sum + (item.quantity * item.price), 0);
  const totalCombinedCost = grandTotal + softCostSubTotal;

  useEffect(() => {
    try {
      if (!LS_STORE) return;
      const rawSupplier = LS_STORE.getItem('arch.supplier.v1');
      if (rawSupplier) {
        const o = JSON.parse(rawSupplier);
        if (o.name) setSupplierName(o.name);
        if (o.phone) setSupplierPhone(o.phone);
        if (o.address) setSupplierAddress(o.address);
        if (o.bizNo) setSupplierBizNo(o.bizNo);
      }
      const rawQuotes = LS_STORE.getItem('arch.quotes.v1');
      if (rawQuotes) { const list = JSON.parse(rawQuotes); if (Array.isArray(list)) setSavedQuotes(list); }
    } catch (e) { console.warn('저장된 정보를 읽지 못했습니다.', e); }
  }, []);

  useEffect(() => {
    try {
      if (!LS_STORE) return;
      LS_STORE.setItem('arch.supplier.v1', JSON.stringify({ name: supplierName, phone: supplierPhone, address: supplierAddress, bizNo: supplierBizNo }));
    } catch (e) { /* 저장 실패는 무시 */ }
  }, [supplierName, supplierPhone, supplierAddress, supplierBizNo]);

  const saveCurrentQuote = () => {
    const name = (quoteSaveName || estimateTitle || '이름 없는 견적').trim();
    const entry = {
      id: Date.now().toString(),
      name,
      savedAt: new Date().toISOString().slice(0, 10),
      estimateTitle, clientName, estimateDate, costTier,
      masterPyungArea, masterFloorsAbove, masterFloorsBelow,
      total: totalCombinedCost,
      items: estimateItems,
    };
    const next = [entry, ...savedQuotes].slice(0, 10);
    setSavedQuotes(next);
    try { if (LS_STORE) LS_STORE.setItem('arch.quotes.v1', JSON.stringify(next)); } catch (e) { /* 무시 */ }
    setQuoteSaveName('');
  };

  const loadQuote = (q: any) => {
    if (!q) return;
    if (q.estimateTitle) setEstimateTitle(q.estimateTitle);
    if (q.clientName) setClientName(q.clientName);
    if (q.estimateDate) setEstimateDate(q.estimateDate);
    if (q.costTier) setCostTier(q.costTier);
    if (typeof q.masterPyungArea === 'number') setMasterPyungArea(q.masterPyungArea);
    if (typeof q.masterFloorsAbove === 'number') setMasterFloorsAbove(q.masterFloorsAbove);
    if (typeof q.masterFloorsBelow === 'number') setMasterFloorsBelow(q.masterFloorsBelow);
    if (Array.isArray(q.items) && q.items.length > 0) setEstimateItems(q.items);
  };

  const deleteQuote = (id: string) => {
    const next = savedQuotes.filter((x: any) => x.id !== id);
    setSavedQuotes(next);
    try { if (LS_STORE) LS_STORE.setItem('arch.quotes.v1', JSON.stringify(next)); } catch (e) { /* 무시 */ }
  };

  /* 첫 화면 바로가기 — 입찰공고 탭으로 전환 후 해당 구역으로 이동 */
  const goToBidding = () => {
    setActiveTab('estimate');
    setEstimateView('bidding');
    window.setTimeout(() => {
      document.getElementById('bidding-tools')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 140);
  };

  /* 첫 화면 원터치 프리셋 — 「예시 30평으로 바로 해보기」
   * 바닥 30평·지상 2층 단독주택 조건을 세팅하고 42개 표준 공정표를 바로 다시 계산한다.
   * 무료 체험 1회 정책 그대로: 무료 1회를 아직 안 썼으면 이 클릭으로 1회 소진, 이미 썼으면 맞춤 계산 이용권 안내를 띄운다. */
  const applyPreset30Pyeong = () => {
    if (!checkCalcAllowed()) return;
    const p = PRESET_30PYEONG;
    const tier = p.tier;

    // 표준 42개 공정표(근린생활·상가 템플릿, 모든 공정 id가 수량 공식과 1:1)를 30평 조건으로 재계산
    const baseItems = QUOTE_TEMPLATES[1].items.map(item => ({ ...item })) as EstimateItem[];
    const recalculatedItems = buildRecalculatedItems(
      baseItems,
      p.buildingArea,
      p.floorsAbove,
      p.floorsBelow,
      p.buildingHeight,
      p.excavationDepth,
      p.foundationThickness,
      p.roofArea,
      tier
    );
    setEstimateItems(recalculatedItems);
    recalculateSoftCosts(p.pyungArea, p.floorsAbove, p.floorsBelow, tier);
    setCostTier(tier);

    setMasterBuildingName(p.buildingName);
    setMasterBuildingUsage(p.buildingUsage);
    setMasterBuildingStructure(p.buildingStructure);
    setMasterLandArea(p.landArea);
    setMasterPyungArea(p.pyungArea);
    setMasterBuildingArea(p.buildingArea);
    setMasterRoofArea(p.roofArea);
    setMasterFloorsAbove(p.floorsAbove);
    setMasterFloorsBelow(p.floorsBelow);
    setMasterFloorHeight(p.floorHeight);
    setMasterBuildingHeight(p.buildingHeight);
    setMasterWaterLevel(p.waterLevel);
    setMasterExcavationDepth(p.excavationDepth);
    setMasterFoundationThickness(p.foundationThickness);
    setMasterRoofType(p.roofType);
    setEstimateTitle(p.title);
    setNaturalLanguagePrompt(p.prompt);
    setIsInputAutoMode(false);
    setIsAutoSync(true);

    setActiveTab('estimate');
    setEstimateView('estimate');
    setPresetPreviewOpen(true);
    setSyncNotice({
      visible: true,
      message: "✅ 예시 30평(단독주택 · 지상 2층 · 바닥 30평) 조건으로 기본 입력과 42개 공정 견적을 바로 다시 계산했습니다.",
    });
    window.setTimeout(() => setSyncNotice(prev => ({ ...prev, visible: false })), 6000);

    // 첫 화면 예시 버튼 클릭 수를 #admin 기능 통계에 남긴다
    void fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'preset_30pyeong' }),
    }).catch(() => {});

    // 미리보기 카드로 이동
    window.setTimeout(() => {
      document.getElementById('preset-30pyeong-preview')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 160);
  };

  /* 첫 화면 미리보기에서 상세 견적 결과(총 사업비 분석 리포트)로 이동 */
  const goToEstimateReport = () => {
    setActiveTab('estimate');
    setEstimateView('estimate');
    window.setTimeout(() => {
      document.getElementById('estimate-result-report')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 140);
  };

  /* 첫 화면 바로가기 — 견적 탭의 바닥평수 입력칸으로 이동 */
  const goToEstimateInput = () => {
    setActiveTab('estimate');
    setEstimateView('estimate');
    window.setTimeout(() => {
      const el = document.getElementById('master-pyung-area') as HTMLInputElement | null;
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus({ preventScroll: true });
    }, 140);
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row overflow-x-hidden pt-[max(3.25rem,calc(env(safe-area-inset-top)+2rem))] sm:pt-14 lg:pt-16 px-3.5 sm:px-6 lg:px-8 pb-40 lg:pb-32 bg-[#F7F4EC] text-[#1C1917] selection:bg-[#D1FAE5] selection:text-[#064E3B] relative gap-6">
      {/* Subtle Architectural Grid */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(5,150,105,0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(5,150,105,0.06)_1px,transparent_1px)] bg-[size:3.5rem_3.5rem] [mask-image:radial-gradient(ellipse_75%_55%_at_50%_0%,#000_75%,transparent_100%)] opacity-70 pointer-events-none z-0" />

      {/* Top Banner Alert / Error notifications */}
      {errorHeader && (
        <motion.div 
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-rose-600 text-white px-5 py-2.5 rounded-full text-xs font-bold shadow-xl border border-rose-500 flex items-center gap-2"
        >
          <span>⚠️ {errorHeader}</span>
          <button type="button" onClick={() => setErrorHeader(null)} className="ml-1 hover:opacity-80 cursor-pointer">×</button>
        </motion.div>
      )}

      {/* ======================================================== */}
      {/* 📁 LEFT SIDEBAR: Vertical Category Navigation */}
      {/* ======================================================== */}
      <aside className="w-full lg:w-72 xl:w-80 shrink-0 flex flex-col gap-3.5 relative z-20 max-w-4xl mx-auto lg:mx-0">
        {/* Brand Header Card (Dark Gray Surface) */}
        <div className="w-full bg-[#5F574F] rounded-2xl p-4 border border-[#6E655D] shadow-[0_6px_24px_rgba(15,23,42,0.16)] flex items-center justify-between text-[#FAF8F5]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl overflow-hidden shrink-0 bg-[#302B26] border border-[#A3988B] shadow-[0_3px_12px_rgba(0,0,0,0.28)]">
              <img 
                src="/app_store_icon_512.png?v=3" 
                className="w-full h-full object-cover block rounded-xl" 
                alt="건축도면 자동설계 앱 아이콘" 
                width={56}
                height={56}
                loading="eager"
                decoding="async"
              />
            </div>
            <div className="flex flex-col text-left min-w-0">
              <span className="text-[10px] font-bold tracking-wider text-[#6EE7B7] leading-none uppercase truncate">SMART BLUEPRINT ESTIMATE</span>
              <span className="text-base font-extrabold text-[#FAF8F5] tracking-tight font-display leading-none mt-1.5 truncate">건축도면 자동설계</span>
            </div>
          </div>

          {/* Mobile Category Toggle Button */}
          <button
            type="button"
            onClick={() => setIsMobileNavOpen(!isMobileNavOpen)}
            className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#FAF6EE] text-[#2A2421] hover:bg-[#F1E8D9] hover:text-[#1C1917] border border-[#D8CFC0] cursor-pointer shrink-0 shadow-sm"
            aria-label="서비스 메뉴 열기/닫기"
          >
            {isMobileNavOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        {/* Single Unified Mobile App Install Card */}
        {!isAppInstalled && (
          <div className="bg-[#5F574F] rounded-2xl p-3.5 border border-[#6E655D] shadow-[0_6px_24px_rgba(15,23,42,0.16)] flex items-center justify-between gap-3 text-left text-[#FAF8F5]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#6E655D] border border-[#10B981]/50 text-[#6EE7B7] flex items-center justify-center shrink-0">
                <Smartphone size={17} />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-bold text-[#FAF8F5] truncate">내 휴대폰에 앱 설치</span>
                <span className="text-[10px] text-[#E7E2D8] font-medium truncate">홈 화면 바로가기 · 전체화면 지원</span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleInstallClick}
              className="min-h-[38px] px-3.5 py-1.5 bg-[#059669] hover:bg-[#047857] text-white text-[11px] font-bold rounded-xl border-none transition-colors cursor-pointer shrink-0 flex items-center gap-1.5 shadow-sm"
            >
              <span>홈 화면에 앱 설치</span>
              <DownloadCloud size={13} className="text-white" />
            </button>
          </div>
        )}

        {/* Category List Card */}
        <div className={cn(
          "bg-[#5F574F] rounded-2xl p-3.5 border border-[#6E655D] shadow-[0_6px_24px_rgba(15,23,42,0.16)] flex flex-col gap-2.5 transition-all duration-300 text-[#FAF8F5]",
          isMobileNavOpen ? "flex" : "hidden lg:flex"
        )}>
          {/* Category Section Header */}
          <div className="px-2 pt-0.5 pb-2 flex items-center justify-between border-b border-[#6E655D]">
            <span className="text-[11px] font-bold text-[#E7E2D8] uppercase tracking-wider flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" /> 서비스 메뉴
            </span>
            <span className="text-[10px] font-semibold text-[#E7E2D8]">4개 모듈</span>
          </div>

          {/* Vertically Listed Categories (Emerald active highlight + Fixed Amber HOT badge on blueprint only) */}
          <div className="flex flex-col gap-2">
            {APP_CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const isActive = activeTab === cat.id;
              const isHot = cat.id === 'blueprint';

              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(cat.id);
                    setIsMobileNavOpen(false);
                    scrollPageToTop();
                  }}
                  className={cn(
                    "w-full min-h-[54px] text-left p-3 rounded-xl transition-all duration-200 cursor-pointer border flex items-center justify-between gap-2.5 group relative overflow-hidden",
                    isActive 
                      ? "bg-[#302B26] text-[#FAF8F5] border-[#10B981] shadow-sm" 
                      : "bg-[#FAF6EE] hover:bg-[#F1E8D9] text-[#2A2421] border-[#D8CFC0] hover:border-[#B9AB97] shadow-sm"
                  )}
                >
                  {isActive && (
                    <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-[#10B981]" />
                  )}
                  <div className="flex items-center gap-3 pl-1 min-w-0">
                    <div className={cn(
                      "w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors",
                      isActive
                        ? "bg-[#059669] text-white border border-[#10B981]"
                        : "bg-[#F1E8D9] text-[#5F574F] border border-[#D8CFC0] group-hover:text-[#047857]"
                    )}>
                      <Icon size={17} />
                    </div>

                    <div className="flex flex-col text-left min-w-0 flex-1">
                      <span className={cn(
                        "text-xs font-bold tracking-tight leading-tight break-keep",
                        isActive ? "text-[#FAF8F5]" : "text-[#2A2421]"
                      )}>
                        {cat.name}
                      </span>
                      <span className={cn(
                        "text-[10px] font-medium mt-0.5 line-clamp-1",
                        isActive ? "text-[#6EE7B7]" : "text-[#6E655D]"
                      )}>
                        {cat.sub}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={cn(
                      "text-[10px] font-bold px-2 py-0.5 rounded-md border",
                      isHot
                        ? "bg-[#F59E0B] text-[#1C1917] border-[#FBBF24]"
                        : isActive
                          ? "bg-[#059669] text-white border-[#10B981]"
                          : "bg-[#F1E8D9] text-[#5F574F] border-[#D8CFC0]"
                    )}>
                      {cat.badge}
                    </span>
                    <ChevronRight 
                      size={14} 
                      className={cn(
                        "transition-transform",
                        isActive ? "text-[#6EE7B7] translate-x-0.5" : "text-[#8C8378] group-hover:text-[#2A2421] group-hover:translate-x-0.5"
                      )} 
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Quick Info & Action Footer in Sidebar */}
          <div className="mt-1 pt-3 border-t border-[#6E655D] flex flex-col gap-2.5">
            <button
              type="button"
              onClick={goToBidding}
              className="min-h-[44px] w-full rounded-xl border border-[#10B981] bg-[#059669] hover:bg-[#047857] px-3 py-2 text-[11px] font-bold text-white transition-colors cursor-pointer flex items-center justify-center gap-1.5 shadow-sm select-none"
            >
              <span>🏛️</span>
              <span>실시간 나라장터 입찰공고 바로 보기</span>
              <ChevronRight size={13} className="shrink-0" />
            </button>

            {/* 🎬 숏폼 기획안 생성기 — 사장님 0원 마케팅 도구 (별도 페이지 /shorts) */}
            <a
              href="/shorts.html"
              className="min-h-[44px] w-full rounded-xl border border-[#D8CFC0] bg-[#FAF6EE] hover:bg-[#F1E8D9] px-3 py-2 text-[11px] font-bold text-[#2A2421] transition-colors cursor-pointer flex items-center justify-center gap-1.5 select-none no-underline shadow-sm"
            >
              <span>🎬</span>
              <span>숏폼 기획안 생성기 (무료)</span>
              <ChevronRight size={13} className="shrink-0 text-[#047857]" />
            </a>
            <div className="bg-[#F1E8D9] border border-[#D8CFC0] rounded-xl p-2.5 flex items-center gap-2.5 text-left">
              <span className="text-base shrink-0">🏛️</span>
              <div className="flex flex-col">
                <span className="text-[11px] font-bold text-[#047857]">2026 정부고시 표준품셈</span>
                <span className="text-[10px] font-medium text-[#5F574F]">공시단가 및 노임단가 자동 연동</span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.href).catch(() => {});
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="flex-1 min-h-[40px] py-2 px-3 bg-[#FAF6EE] hover:bg-[#F1E8D9] text-[#2A2421] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-[#D8CFC0] shadow-sm"
              >
                {copiedLink ? <Check size={13} className="text-[#047857]" /> : <Share2 size={13} className="text-[#047857]" />}
                <span>{copiedLink ? "링크 복사됨" : "공유하기"}</span>
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* ======================================================== */}
      {/* 🖥️ MAIN CONTENT AREA: Top status & Category Views */}
      {/* ======================================================== */}
      <main className="flex-1 min-w-0 flex flex-col items-center relative z-10 w-full max-w-4xl mx-auto lg:max-w-none">
        {/* 🤝 제휴 전용 링크(?ref=pyeonhan24 · ?ref=pinda24) 20% 할인 배너 */}
        {affiliateKey && (
          <div
            id={AFFILIATE_PARTNERS[affiliateKey].bannerId}
            className="w-full max-w-4xl mx-auto mb-3 rounded-2xl border border-[#FBBF24] bg-[#FEF3C7] px-3.5 py-2.5 text-left text-[#1C1917] shadow-sm flex items-start gap-2.5"
          >
            <span className="mt-0.5 shrink-0 rounded-md bg-[#F59E0B] px-2 py-0.5 text-[10px] font-extrabold text-[#1C1917]">
              {AFFILIATE_PARTNERS[affiliateKey].label}
            </span>
            <div className="min-w-0">
              <p className="text-[11.5px] sm:text-xs font-extrabold leading-snug text-[#1C1917]">
                {AFFILIATE_PARTNERS[affiliateKey].banner}
              </p>
              <p className="mt-0.5 text-[10.5px] sm:text-[11px] font-bold leading-snug text-[#6B4E00]">
                맞춤 계산 10,000원 → 8,000원 · 엑셀 50,000원 → 40,000원 · 결제 화면에서 할인코드 {AFFILIATE_PARTNERS[affiliateKey].code} 자동 입력됨
              </p>
            </div>
          </div>
        )}
        {/* Mobile Fast Category Switcher (< lg) */}
        <div className="w-full lg:hidden mb-4">
          <div className="w-full bg-[#5F574F] p-2 rounded-2xl border border-[#6E655D] shadow-md grid grid-cols-2 sm:grid-cols-4 gap-2">
            {APP_CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const isActive = activeTab === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(cat.id);
                    scrollPageToTop();
                  }}
                  className={cn(
                    "min-h-[44px] py-2.5 px-2 sm:px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all border select-none w-full",
                    isActive
                      ? "bg-[#059669] text-white border-[#10B981] shadow-sm"
                      : "bg-[#FAF6EE] text-[#2A2421] hover:bg-[#F1E8D9] hover:text-[#1C1917] border-[#D8CFC0] shadow-sm"
                  )}
                >
                  <Icon size={14} className={isActive ? "text-white shrink-0" : "shrink-0 text-[#047857]"} />
                  <span className="leading-tight break-keep">{cat.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <AnimatePresence mode="wait">
        {activeTab === 'avatar' && (
          <AvatarBriefingSection
            briefingMode={briefingMode}
            setBriefingMode={setBriefingMode}
            briefingVideoUrl={briefingVideoUrl}
            setBriefingVideoUrl={setBriefingVideoUrl}
            briefingUploadedVideo={briefingUploadedVideo}
            setBriefingUploadedVideo={setBriefingUploadedVideo}
            getYouTubeId={getYouTubeId}
            image={image}
            onResetDefaultAvatar={() => {
              setImage(DEFAULT_AVATAR_IMAGE);
              setMouthPosition({ ...DEFAULT_AVATAR_MOUTH.position });
              setMouthWidth(DEFAULT_AVATAR_MOUTH.width);
              setMouthHeight(DEFAULT_AVATAR_MOUTH.height);
            }}
            audioUrl={audioUrl}
            isProcessing={isProcessing}
            isPlaying={isPlaying}
            timeLeft={timeLeft}
            gender={gender}
            setGender={setGender}
            voiceAge={voiceAge}
            setVoiceAge={setVoiceAge}
            narrationText={narrationText}
            setNarrationText={setNarrationText}
            mouthPosition={mouthPosition}
            setMouthPosition={setMouthPosition}
            mouthWidth={mouthWidth}
            setMouthWidth={setMouthWidth}
            mouthHeight={mouthHeight}
            setMouthHeight={setMouthHeight}
            analyzerRef={analyzerRef}
            isSpeechFallbackRef={isSpeechFallbackRef}
            handleMainPlayToggle={handleMainPlayToggle}
            generateVoice={generateVoice}
            downloadImage={downloadImage}
            recordVideo={recordVideo}
            getAudioRoot={getAudioRoot}
            getAudioInput={getAudioInput}
            openAudio={openAudio}
            getImageRoot={getImageRoot}
            getImageInput={getImageInput}
            openImage={openImage}
          />
        )}

        {activeTab === 'estimate' && (
          <motion.div
            key="estimate-tab"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.25 }}
            className="w-full flex-1 flex flex-col max-w-4xl mx-auto gap-5 text-left"
          >
            {/* 🏛️ 첫 화면 핵심 동선 — 무료 견적 + 실시간 나라장터 건축 입찰공고 */}
            <div className="relative overflow-hidden rounded-2xl border border-[#6E655D] bg-[#5F574F] p-4 sm:p-5 shadow-[0_6px_24px_rgba(15,23,42,0.16)]">
              <div className="absolute -right-8 -top-10 h-32 w-32 rounded-full bg-[#059669]/25 blur-2xl pointer-events-none" />
              <div className="relative flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-[#10B981]/60 bg-[#059669] px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-white">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#6EE7B7] animate-pulse" />
                    LIVE
                  </span>
                  <span className="rounded-md border border-[#A3988B] bg-[#6E655D] px-2 py-0.5 text-[10px] font-bold text-[#6EE7B7]">무료 견적</span>
                  <h2 className="w-full sm:w-auto text-sm sm:text-base font-extrabold leading-snug text-[#FAF8F5]">
                    건축 공사비 견적 + 나라장터 건축 입찰공고 한곳에서
                  </h2>
                </div>
                <p className="text-[11px] sm:text-xs font-medium leading-relaxed text-[#E7E2D8]">
                  바닥면적만 넣으면 42개 공정 공사비가 바로 계산되고, 나라장터에 올라온 건축·설계 입찰공고는 앱 안에서 바로 확인합니다. 첫 화면 기본 샘플 견적표와 무료 체험 1회 맞춤 계산(AI 자연어·평수/층수), 나라장터 입찰공고 조회는 회원가입 없이 무료입니다. (추가 맞춤 계산·조건 변경 재계산·A4 인쇄/PDF 이용권 10,000원 · 엑셀 원본 .xlsx·14시트 다운로드 50,000원)
                </p>
                {/* ⚡ 원터치 프리셋 — 숫자 입력 없이 예시 30평으로 바로 견적 미리보기 */}
                <button
                  type="button"
                  id="preset-30pyeong-btn"
                  onClick={applyPreset30Pyeong}
                  className="min-h-[58px] w-full rounded-xl border border-[#FBBF24] bg-[#F59E0B] hover:bg-[#FBBF24] px-3.5 py-2.5 text-[#1C1917] transition-colors cursor-pointer flex items-center gap-2.5 shadow-[0_4px_16px_rgba(245,158,11,0.35)] select-none"
                >
                  <span className="text-xl shrink-0">🏠</span>
                  <span className="flex flex-col text-left min-w-0">
                    <span className="text-[13px] sm:text-sm font-extrabold leading-snug">예시 30평으로 바로 해보기</span>
                    <span className="text-[10px] sm:text-[11px] font-bold text-[#3B2F0B] leading-snug">숫자 입력 없이 한 번에 · 30평 단독주택(지상 2층) 견적 미리보기 · 무료 1회</span>
                  </span>
                  <ChevronRight size={18} className="ml-auto shrink-0" />
                </button>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={goToBidding}
                    className="min-h-[56px] w-full rounded-xl border border-[#10B981] bg-[#059669] hover:bg-[#047857] px-3.5 py-2.5 text-white transition-colors cursor-pointer flex items-center gap-2.5 shadow-sm select-none"
                  >
                    <span className="text-lg shrink-0">🏛️</span>
                    <span className="flex flex-col text-left min-w-0">
                      <span className="text-xs sm:text-[13px] font-extrabold leading-snug">실시간 나라장터 건축 입찰공고 바로 보기</span>
                      <span className="text-[10px] font-semibold text-[#D1FAE5] leading-snug">최근 7일 공고 · 투찰가 계산기</span>
                    </span>
                    <ChevronRight size={16} className="ml-auto shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={goToEstimateInput}
                    className="min-h-[56px] w-full rounded-xl border border-[#D8CFC0] bg-[#F3ECE0] hover:bg-[#FAF6EE] px-3.5 py-2.5 text-[#2A2421] transition-colors cursor-pointer flex items-center gap-2.5 select-none shadow-sm"
                  >
                    <span className="text-lg shrink-0">📊</span>
                    <span className="flex flex-col text-left min-w-0">
                      <span className="text-xs sm:text-[13px] font-extrabold leading-snug">무료 견적 지금 계산하기</span>
                      <span className="text-[10px] font-semibold text-[#6E655D] leading-snug">평수만 입력 · 2026 표준품셈</span>
                    </span>
                    <ChevronRight size={16} className="ml-auto shrink-0" />
                  </button>
                </div>
                {/* 예시 30평 견적 미리보기 결과 (버튼을 누르면 이 자리에 바로 표시) */}
                {presetPreviewOpen && (() => {
                  const previewTotalPyung = Math.max(1, Math.round(masterPyungArea * Math.max(1, masterFloorsAbove + masterFloorsBelow)));
                  const previewPerPyungMan = Math.round(totalCombinedCost / previewTotalPyung / 10000);
                  return (
                    <div
                      id="preset-30pyeong-preview"
                      className="scroll-mt-24 rounded-xl border border-[#FBBF24] bg-[#F7F4EC] p-3.5 text-left text-[#1C1917] shadow-sm"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-[#F59E0B] px-2 py-0.5 text-[10px] font-extrabold text-[#1C1917]">예시 30평 결과</span>
                        <span className="text-[11px] font-bold text-[#302B26]">
                          {masterBuildingUsage || "단독주택"} · 바닥 {masterPyungArea}평(약 {masterBuildingArea}㎡) · 지상 {masterFloorsAbove}층{masterFloorsBelow > 0 ? ` · 지하 ${masterFloorsBelow}층` : ""} · 연면적 {previewTotalPyung.toLocaleString()}평
                        </span>
                      </div>
                      <div className="mt-2">
                        <div className="text-[10px] font-bold text-[#5F574F]">🏢 예상 총 사업비 (부가세·부대비용 포함)</div>
                        <div className="text-lg sm:text-xl font-black text-[#064E3B] tabular-nums leading-tight">
                          {totalCombinedCost.toLocaleString()}원
                          <span className="ml-1.5 text-xs font-bold text-[#302B26]">(약 {(totalCombinedCost / 100000000).toFixed(1)}억 원)</span>
                        </div>
                        <div className="mt-1 text-[11px] font-semibold text-[#302B26] leading-relaxed tabular-nums">
                          순수 공사비 {grandTotal.toLocaleString()}원 · 부대비용 {softCostSubTotal.toLocaleString()}원 · 연면적 평당 약 {previewPerPyungMan.toLocaleString()}만 원
                        </div>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={goToEstimateReport}
                          className="min-h-[40px] rounded-lg bg-[#059669] hover:bg-[#047857] px-3.5 py-1.5 text-[11px] font-extrabold text-white border-none cursor-pointer"
                        >
                          📊 상세 견적 내역 보기
                        </button>
                        <button
                          type="button"
                          onClick={goToEstimateInput}
                          className="min-h-[40px] rounded-lg bg-[#F3ECE0] hover:bg-[#FAF6EE] px-3.5 py-1.5 text-[11px] font-bold text-[#2A2421] border border-[#D8CFC0] cursor-pointer"
                        >
                          ✍️ 내 건물 조건으로 바꾸기
                        </button>
                      </div>
                      <p className="mt-2 text-[10px] font-medium text-[#5F574F] leading-relaxed">
                        ※ 2026 표준품셈 기준 참고용 개략 견적입니다. 이 예시는 {calcUnlocked ? "이용권으로" : "무료 체험 1회로"} 계산되었습니다.
                      </p>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Intro Video Card (첫 화면 고정) */}
            <IntroVideoSection />

            {/* 📖 1분 사용 가이드 (소개 영상 바로 아래) */}
            <details className="bg-[#E8E0D2] rounded-2xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 text-left" open>
              <summary className="cursor-pointer text-sm font-black text-[#1C1917] flex items-center justify-between gap-2">
                <span>📖 1분 사용 가이드 (처음이신가요?)</span>
                <span className="text-[11px] text-[#5F574F] font-bold">접기 / 펼치기</span>
              </summary>
              <ol className="mt-3 space-y-2 text-xs text-[#302B26] font-medium leading-relaxed list-decimal pl-4">
                <li><strong className="text-[#1C1917]">견적 확인</strong> — 처음이면 맨 위 <strong>[예시 30평으로 바로 해보기]</strong>를 한 번 누르면 30평 단독주택(지상 2층) 예시 견적이 바로 계산됩니다. 1번 [스마트 견적 &amp; 엑셀]에서 바닥면적·층수를 직접 넣어도 42개 공정 금액이 바로 계산됩니다. 등급별 평당 단가도 함께 비교해 보세요.</li>
                <li><strong className="text-[#1C1917]">도면 올리기</strong> — 아래 [뒷장]으로 2번 [도면 3D 변환기]에 가서 평면도 사진을 올리고 '3D 완공 실물 가상 렌더링하기'를 누릅니다. AI 이미지 서비스에 연결되지 않으면 가짜 그림 대신 안내가 표시됩니다.</li>
                <li><strong className="text-[#1C1917]">출력·상담</strong> — 첫 화면 기본 샘플과 무료 체험 1회 맞춤 계산은 무료입니다. 무료 1회를 사용한 뒤 추가 맞춤 계산·조건 변경 재계산·A4 인쇄/PDF는 맞춤 계산 이용권 10,000원, 엑셀 원본(.xlsx·14시트)은 엑셀 다운로드 50,000원을 무통장 입금하고 입금 확인을 받으면 이용할 수 있습니다.</li>
              </ol>
              <p className="mt-3 text-[11px] text-[#5F574F] font-bold">화면 순서: 1번 스마트 견적 &amp; 엑셀 · 2번 도면 3D 변환기 · 3번 유튜브 동영상 · 4번 아바타 브리핑</p>
            </details>

            {/* 🏛️ 견적 / 입찰 서브탭 */}
            <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#D8CFC0] bg-[#E8E0D2] p-1.5">
              <button
                type="button"
                onClick={() => setEstimateView('estimate')}
                className={cn(
                  "min-h-[40px] flex-1 rounded-xl px-3 py-2 text-xs font-bold border transition-colors select-none",
                  estimateView === 'estimate'
                    ? "bg-[#059669] text-white border-[#10B981] shadow-sm"
                    : "bg-[#EFE9DC] text-[#302B26] border-[#D8CFC0] hover:border-[#059669]"
                )}
              >
                📊 견적 산출
              </button>
              <button
                type="button"
                onClick={() => setEstimateView('bidding')}
                className={cn(
                  "min-h-[40px] flex-1 rounded-xl px-3 py-2 text-xs font-bold border transition-colors select-none",
                  estimateView === 'bidding'
                    ? "bg-[#059669] text-white border-[#10B981] shadow-sm"
                    : "bg-[#EFE9DC] text-[#302B26] border-[#D8CFC0] hover:border-[#059669]"
                )}
              >
                🏛️ 입찰공고 · 투찰가
              </button>
            </div>

            {estimateView === 'bidding' && (
              <BiddingToolsSection quoteTotal={totalCombinedCost} quoteDirectCost={grandTotal} />
            )}
            <div className={estimateView === 'bidding' ? 'hidden' : 'contents'}>
            {/* Real-time Global Sync Notice Alert */}
            {syncNotice.visible && (
              <motion.div
                initial={{ opacity: 0, y: -10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10 }}
                className="bg-[#5F574F] border border-[#10B981]/60 text-[#FAF8F5] px-4 py-3 rounded-2xl text-xs font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-md"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 size={18} className="text-[#6EE7B7] shrink-0" />
                  <span>{syncNotice.message}</span>
                </div>
                <span className="text-[10px] text-white bg-[#059669] border border-[#10B981] px-2.5 py-1 rounded-md font-bold uppercase shrink-0 self-start sm:self-auto">
                  실시간 연동 완료
                </span>
              </motion.div>
            )}

            {/* AI 3D 도면 ↔ 공사비 견적 실시간 자동동기화 컨트롤 센터 바 */}
            <div className="bg-[#E8E0D2] rounded-3xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 text-[#1C1917]">
              <div className="flex items-start sm:items-center gap-3.5">
                <div className={cn(
                  "w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 transition-colors",
                  isAutoSync ? "bg-[#D1FAE5] text-[#064E3B] border border-[#059669]/40" : "bg-[#EFE9DC] text-[#302B26] border border-[#D8CFC0]"
                )}>
                  <RefreshCw size={20} className={isAutoSync ? "text-[#064E3B]" : "text-[#302B26]"} />
                </div>
                <div className="flex flex-col text-left">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs md:text-sm font-bold text-[#1C1917]">AI 3D 도면 ↔ 공사비 견적 실시간 자동동기화</span>
                    <span className={cn(
                      "text-[10px] px-2.5 py-0.5 rounded-md font-bold border",
                      isAutoSync 
                        ? "bg-[#D1FAE5] text-[#064E3B] border-[#059669]/40" 
                        : "bg-[#EFE9DC] text-[#302B26] border-[#D8CFC0]"
                    )}>
                      {isAutoSync ? "실시간 연동 ON" : "수동 모드"}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#302B26] font-medium mt-1 leading-relaxed">
                    현재 동기화 사양: <strong className="text-[#92400E]">{masterBuildingUsage || "건축물"}</strong> · 대지 <strong className="text-[#064E3B] tabular-nums">{Math.round(masterLandArea)}㎡</strong> (바닥 <span className="tabular-nums">{masterPyungArea}</span>평) · 지상 <strong className="text-[#8A5A2B] tabular-nums">{masterFloorsAbove}층</strong> · {masterBuildingStructure || "표준구조"}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const next = !isAutoSync;
                    setIsAutoSync(next);
                    if (next) {
                      syncSpecsToEstimator(buildGenSpecs, false);
                    } else {
                      setSyncNotice({
                        visible: true,
                        message: "ℹ️ 자동 동기화가 일시 해제되었습니다. 수동으로 숫자를 직접 입력하실 수 있습니다."
                      });
                      setTimeout(() => setSyncNotice(prev => ({ ...prev, visible: false })), 3000);
                    }
                  }}
                  className={cn(
                    "min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer border flex items-center justify-center gap-1.5",
                    isAutoSync
                      ? "bg-[#059669] hover:bg-[#047857] text-white border-[#059669]"
                      : "bg-[#EFE9DC] hover:bg-[#F7F4EC] text-[#1C1917] border-[#D8CFC0]"
                  )}
                >
                  <span>{isAutoSync ? "동기화 ON (활성)" : "동기화 켜기 (OFF)"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => syncSpecsToEstimator(buildGenSpecs, false)}
                  className="min-h-[44px] px-4 py-2 bg-[#D1FAE5] hover:bg-[#A7F3D0] text-[#064E3B] rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 border border-[#059669]/40"
                  title="현재 AI 설계 결과 수치를 견적서에 즉각 반영합니다"
                >
                  <Sparkles size={13} className="text-[#064E3B]" />
                  <span>최신 AI 설계 즉시 동기화</span>
                </button>
              </div>
            </div>

            {/* AI Smart Text Prompt Estimator Card */}
            <div className="bg-[#E8E0D2] rounded-3xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 md:p-6 w-full flex flex-col gap-4 text-[#1C1917]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8CFC0] pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="text-[#064E3B]" size={18} />
                  <h3 className="text-sm font-bold text-[#1C1917]">💬 자연어 도면 및 견적 산출기</h3>
                </div>
                {new Date().getFullYear() >= 2027 ? (
                  <span className="text-[10px] bg-[#D1FAE5] text-[#064E3B] border border-[#059669]/40 px-2.5 py-1 font-bold rounded-md">
                    2027년 품셈 변동 반영 (+8.5%)
                  </span>
                ) : (
                  <span className="text-[10px] bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B]/50 px-2.5 py-1 font-bold rounded-md">
                    2026년 정부고시 기준 연동
                  </span>
                )}
              </div>

              <p className="text-xs text-[#302B26] font-medium leading-relaxed">
                설계하고자 하는 건물의 용도, 면적, 층수 등을 자유롭게 입력해 보세요. 2026-2027 정부고시 표준품셈을 기준으로 철근·콘크리트 물량, 인력 품셈, 장비 투입량을 정밀 산출합니다.
              </p>

              <div className="flex flex-col gap-3">
                <textarea
                  rows={3}
                  value={naturalLanguagePrompt}
                  onChange={(e) => setNaturalLanguagePrompt(e.target.value)}
                  placeholder="예: 바닥면적 100평에 지하 1층, 지상 4층 근린생활시설을 지으려고 합니다. 철근, 콘크리트, 인건비, 중장비 투입량까지 상세 견적을 뽑아줘."
                  className="w-full bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl px-4 py-3 text-xs text-[#1C1917] placeholder-[#5F574F] outline-none focus:border-[#059669] focus:bg-[#F7F4EC] transition-colors font-medium resize-none"
                />

                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                  <div className="flex flex-col text-left gap-0.5">
                    <span className="text-[10px] text-[#302B26] font-semibold">📅 현재 적용 기준 : {new Date().getFullYear()}년 {new Date().getMonth() + 1}월</span>
                    <span className="text-[11px] font-bold flex items-center gap-1">
                      {new Date().getFullYear() >= 2027 ? (
                        <span className="text-[#064E3B]">● 2027년 자동 물가 단가 보정 적용됨 (+8.5%)</span>
                      ) : (
                        <span className="text-[#92400E]">● 2026년 기준 공시 단가 적용 중</span>
                      )}
                    </span>
                    <span className="text-[11px] font-bold flex items-center gap-1">
                      {isInputAutoMode ? (
                        <span className="text-[#064E3B]">● 기본입력정보: 자동 (AI 산출값 연동)</span>
                      ) : (
                        <span className="text-[#8A5A2B]">● 기본입력정보: 수동 (직접 입력값 유지)</span>
                      )}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={isGeneratingTextQuote || !naturalLanguagePrompt.trim()}
                    onClick={() => generateDetailedQuoteFromText(naturalLanguagePrompt)}
                    className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 bg-[#059669] hover:bg-[#047857] text-white text-xs font-extrabold rounded-xl shadow-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer border border-[#059669] disabled:opacity-100 disabled:bg-[#E7E2D8] disabled:text-[#44403C] disabled:border-[#D8CFC0] disabled:shadow-none disabled:cursor-not-allowed"
                  >
                    {isGeneratingTextQuote ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>정부 품셈 산출 중...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={14} />
                        <span>즉시 상세 견적 산출</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Template Selector Card */}
            <div className="bg-[#E8E0D2] rounded-2xl p-5 flex flex-col gap-3 border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] text-[#1C1917]">
              <span className="text-xs font-bold text-[#1C1917] flex items-center gap-1.5">
                <Sparkles size={14} className="text-[#064E3B]" /> 건축 현장별 추천 견적서 양식 선택:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {QUOTE_TEMPLATES.map((tpl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => loadQuoteTemplate(idx)}
                    className="min-h-[44px] px-3.5 py-2.5 bg-[#EFE9DC] hover:bg-[#D1FAE5] text-xs font-bold rounded-xl border border-[#D8CFC0] hover:border-[#059669] transition-colors text-[#1C1917] hover:text-[#064E3B] flex items-center justify-center sm:justify-start gap-1.5 cursor-pointer"
                  >
                    {tpl.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Building blueprint scannable & Quotation card */}
            <div className="bg-[#E8E0D2] rounded-3xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 md:p-6 w-full flex flex-col gap-6 text-[#1C1917]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8CFC0] pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="text-[#064E3B]" size={18} />
                  <h3 className="text-sm font-bold text-[#1C1917]">🏠 건물 전경 분석 및 AI 스마트 견적 산출</h3>
                </div>
                <span className="text-[10px] bg-[#D1FAE5] text-[#064E3B] border border-[#059669]/40 px-2.5 py-1 font-bold rounded-md">
                  스마트 도면 자동 도출
                </span>
              </div>

              <p className="text-xs text-[#302B26] font-medium leading-relaxed">
                건물 전경 사진을 올리면 AI가 외경을 해독해 평면도, 입면도, 배관 계통도를 추출하고, 치수 조절에 따라 견적 물량을 자동 산출합니다.
              </p>

              {/* Grid: Image Dropzone & Blueprint tabs */}
              <div className="grid grid-cols-1 gap-5">
                {/* Image Uploader */}
                <div className="flex flex-col gap-2">
                  <span className="text-[10px] font-bold text-[#302B26] uppercase">건물 전경 사진 등록</span>
                  <div 
                    onClick={() => document.getElementById('building-photo-upload-redesigned')?.click()}
                    className={cn(
                      "relative border-2 border-dashed border-[#A3988B] hover:border-[#059669] rounded-2xl h-52 overflow-hidden cursor-pointer bg-[#EFE9DC] hover:bg-[#D1FAE5]/50 transition-all flex flex-col items-center justify-center p-4 text-center group",
                      isAnalyzingPhoto && "pointer-events-none opacity-80"
                    )}
                  >
                    <input 
                      id="building-photo-upload-redesigned"
                      type="file"
                      accept="image/*"
                      onChange={handleBuildingPhotoUpload}
                      className="hidden"
                    />
                    {buildingPhoto ? (
                      <>
                        <img 
                          src={buildingPhoto} 
                          alt="Building" 
                          className="absolute inset-0 w-full h-full object-cover rounded-xl transition-transform duration-500 group-hover:scale-105"
                          referrerPolicy="no-referrer"
                        />
                        {isAnalyzingPhoto && (
                          <div className="absolute inset-0 bg-[#5F574F]/90 backdrop-blur-sm flex flex-col items-center justify-center text-[#FAF8F5] p-4">
                            <Loader2 className="animate-spin text-[#6EE7B7] mb-2" size={24} />
                            <p className="text-xs font-bold">구조 해독 및 기하학 분석 중...</p>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-2.5">
                        <div className="w-11 h-11 bg-[#D1FAE5] border border-[#059669]/40 rounded-full flex items-center justify-center text-[#064E3B] group-hover:scale-105 transition-transform">
                          <Camera size={20} />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-[#1C1917]">이곳을 클릭하여 완성된 건물 사진을 첨부하세요</p>
                          <p className="text-[11px] text-[#302B26] mt-1">예: 단독주택, 근린생활시설, 상가 건물 등</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Blueprints Display */}
                <div className="flex flex-col gap-2">
                  <span className="text-[10px] font-bold text-[#302B26] uppercase">AI 가상 도면 해독 결과</span>
                  <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-4 flex flex-col min-h-[220px] shadow-inner relative overflow-hidden text-left">
                    <div className="absolute inset-0 opacity-25 pointer-events-none" style={{
                      backgroundImage: `radial-gradient(#059669 0.75px, transparent 0.75px)`,
                      backgroundSize: '12px 12px'
                    }} />

                    {buildingPhoto ? (
                      <>
                        <div className="flex bg-[#E8E0D2] p-1 rounded-xl gap-1 mb-3 relative z-10 border border-[#D8CFC0]">
                          <button
                            type="button"
                            onClick={() => setActiveBlueprintTab('floor')}
                            className={cn(
                              "flex-1 text-center py-1.5 text-[10px] font-bold rounded-lg transition-all cursor-pointer",
                              activeBlueprintTab === 'floor' ? "bg-[#059669] text-white shadow-xs" : "text-[#302B26] hover:text-[#1C1917]"
                            )}
                          >
                            평면도 (Floor)
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveBlueprintTab('elevation')}
                            className={cn(
                              "flex-1 text-center py-1.5 text-[10px] font-bold rounded-lg transition-all cursor-pointer",
                              activeBlueprintTab === 'elevation' ? "bg-[#059669] text-white shadow-xs" : "text-[#302B26] hover:text-[#1C1917]"
                            )}
                          >
                            입면도 (Elevation)
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveBlueprintTab('schematic')}
                            className={cn(
                              "flex-1 text-center py-1.5 text-[10px] font-bold rounded-lg transition-all cursor-pointer",
                              activeBlueprintTab === 'schematic' ? "bg-[#059669] text-white shadow-xs" : "text-[#302B26] hover:text-[#1C1917]"
                            )}
                          >
                            계통도 (Schematic)
                          </button>
                        </div>

                        <div className="flex-1 overflow-y-auto text-[11px] text-[#1C1917] leading-relaxed font-mono relative z-10 bg-[#F7F4EC] p-3 rounded-xl border border-[#D8CFC0] max-h-[140px]">
                          {isAnalyzingPhoto ? (
                            <div className="h-full flex flex-col items-center justify-center text-[#302B26] gap-1">
                              <Loader2 className="animate-spin text-[#064E3B]" size={18} />
                              <span className="animate-pulse font-bold text-[10px]">설계 문서를 제작하고 있습니다...</span>
                            </div>
                          ) : (
                            <div className="whitespace-pre-line text-[#064E3B]">
                              {activeBlueprintTab === 'floor' && (imaginedFloorPlan || "평면 분석 결과가 아직 확보되지 않았습니다.")}
                              {activeBlueprintTab === 'elevation' && (imaginedElevation || "입면 분석 결과가 아직 확보되지 않았습니다.")}
                              {activeBlueprintTab === 'schematic' && (imaginedSchematic || "계통 분석 결과가 아직 확보되지 않았습니다.")}
                            </div>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="h-full flex-1 flex flex-col items-center justify-center text-[#302B26] text-center gap-2 p-4 relative z-10">
                        <span className="text-2xl">📐</span>
                        <p className="text-xs font-bold text-[#1C1917]">건물 전경 사진을 먼저 등록해 주세요.</p>
                        <p className="text-[10px] text-[#302B26]">등록 완료 즉시, 외관 데이터를 토대로 설계 가상 사양이 자동 산출됩니다.</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {buildingPhoto && (
                <div className="pt-4 border-t border-[#D8CFC0] flex flex-col gap-4">
                  <span className="text-[11px] font-bold text-[#1C1917] flex items-center gap-1.5">
                    <Settings2 size={13} className="text-[#064E3B]" /> 실시간 가로×세로×높이 치수 제어
                  </span>

                  {/* 작업자 직접 수치 입력 카드 (치수 단위: mm) */}
                  <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#064E3B] flex items-center gap-1.5">
                        <Pencil size={12} className="text-[#064E3B]" /> 정밀 수치 직접 입력 (치수 단위: mm)
                      </span>
                      <span className="text-[10px] bg-[#D1FAE5] text-[#064E3B] border border-[#059669]/40 px-2 py-0.5 rounded-md font-bold">
                        mm 규격 제어
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {/* 가로 폭 Input */}
                      <div className="flex flex-col gap-1 bg-[#F7F4EC] p-3 rounded-xl border border-[#D8CFC0]">
                        <label className="text-[10px] font-semibold text-[#302B26]">가로 (Width)</label>
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            value={inputWidthMM}
                            onChange={(e) => {
                              const val = e.target.value.replace(/[^0-9]/g, '');
                              setInputWidthMM(val);
                              const parsed = parseFloat(val);
                              if (!isNaN(parsed) && parsed > 0) {
                                setBuildingWidth(parsed / 1000);
                              }
                            }}
                            className="w-full bg-transparent text-xs font-bold text-[#1C1917] border-none outline-none focus:ring-0 p-0 font-mono tabular-nums"
                            placeholder="20000"
                          />
                          <span className="text-[10px] font-semibold text-[#302B26] font-mono">mm</span>
                        </div>
                      </div>

                      {/* 세로 깊이 Input */}
                      <div className="flex flex-col gap-1 bg-[#F7F4EC] p-3 rounded-xl border border-[#D8CFC0]">
                        <label className="text-[10px] font-semibold text-[#302B26]">세로 (Length)</label>
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            value={inputLengthMM}
                            onChange={(e) => {
                              const val = e.target.value.replace(/[^0-9]/g, '');
                              setInputLengthMM(val);
                              const parsed = parseFloat(val);
                              if (!isNaN(parsed) && parsed > 0) {
                                setBuildingLength(parsed / 1000);
                              }
                            }}
                            className="w-full bg-transparent text-xs font-bold text-[#1C1917] border-none outline-none focus:ring-0 p-0 font-mono tabular-nums"
                            placeholder="15000"
                          />
                          <span className="text-[10px] font-semibold text-[#302B26] font-mono">mm</span>
                        </div>
                      </div>

                      {/* 건물 높이 Input */}
                      <div className="flex flex-col gap-1 bg-[#F7F4EC] p-3 rounded-xl border border-[#D8CFC0]">
                        <label className="text-[10px] font-semibold text-[#302B26]">높이 (Height)</label>
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            value={inputHeightMM}
                            onChange={(e) => {
                              const val = e.target.value.replace(/[^0-9]/g, '');
                              setInputHeightMM(val);
                              const parsed = parseFloat(val);
                              if (!isNaN(parsed) && parsed > 0) {
                                setBuildingHeight(parsed / 1000);
                              }
                            }}
                            className="w-full bg-transparent text-xs font-bold text-[#1C1917] border-none outline-none focus:ring-0 p-0 font-mono tabular-nums"
                            placeholder="8000"
                          />
                          <span className="text-[10px] font-semibold text-[#302B26] font-mono">mm</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    <div className="bg-[#EFE9DC] p-3 rounded-xl border border-[#D8CFC0] flex flex-col gap-2">
                      <div className="flex justify-between items-center text-xs font-bold text-[#1C1917]">
                        <span>가로 폭 (Width)</span>
                        <span className="text-[#064E3B] font-mono text-xs tabular-nums">{buildingWidth}m</span>
                      </div>
                      <input 
                        type="range"
                        min="5"
                        max="100"
                        step="1"
                        value={buildingWidth}
                        onChange={(e) => setBuildingWidth(Number(e.target.value))}
                        className="w-full accent-[#059669] h-1.5 bg-[#D8CFC0] rounded-lg cursor-pointer"
                      />
                    </div>

                    <div className="bg-[#EFE9DC] p-3 rounded-xl border border-[#D8CFC0] flex flex-col gap-2">
                      <div className="flex justify-between items-center text-xs font-bold text-[#1C1917]">
                        <span>세로 깊이 (Length)</span>
                        <span className="text-[#064E3B] font-mono text-xs tabular-nums">{buildingLength}m</span>
                      </div>
                      <input 
                        type="range"
                        min="5"
                        max="100"
                        step="1"
                        value={buildingLength}
                        onChange={(e) => setBuildingLength(Number(e.target.value))}
                        className="w-full accent-[#059669] h-1.5 bg-[#D8CFC0] rounded-lg cursor-pointer"
                      />
                    </div>

                    <div className="bg-[#EFE9DC] p-3 rounded-xl border border-[#D8CFC0] flex flex-col gap-2">
                      <div className="flex justify-between items-center text-xs font-bold text-[#1C1917]">
                        <span>건물 높이 (Height)</span>
                        <span className="text-[#064E3B] font-mono text-xs tabular-nums">{buildingHeight}m</span>
                      </div>
                      <input 
                        type="range"
                        min="3"
                        max="50"
                        step="0.5"
                        value={buildingHeight}
                        onChange={(e) => setBuildingHeight(Number(e.target.value))}
                        className="w-full accent-[#059669] h-1.5 bg-[#D8CFC0] rounded-lg cursor-pointer"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => generateQuoteFromDimensions(buildingPhoto, imaginedFloorPlan, imaginedElevation, imaginedSchematic, buildingWidth, buildingLength, buildingHeight)}
                    disabled={isGeneratingQuote || isAnalyzingPhoto}
                    className="w-full min-h-[46px] py-3 bg-[#059669] hover:bg-[#047857] text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer border border-[#059669] shadow-sm transition-colors text-center disabled:opacity-100 disabled:bg-[#E7E2D8] disabled:text-[#44403C] disabled:border-[#D8CFC0] disabled:shadow-none disabled:cursor-not-allowed"
                  >
                    {isGeneratingQuote ? (
                      <>
                        <Loader2 className="animate-spin inline-block mr-1" size={14} />
                        <span>AI 자동 단가 산출 매핑 중...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={14} className="inline-block mr-1" />
                        <span>📐 설정 수치 기반 실시간 자동 견적서 산출</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* 📐 AI 도면 정밀 스캔 및 공정 판별 카드 */}
            <div className="bg-[#E8E0D2] rounded-3xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 md:p-6 w-full flex flex-col gap-5 text-[#1C1917]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8CFC0] pb-3">
                <div className="flex items-center gap-2">
                  <ScanLine className="text-[#064E3B]" size={18} />
                  <h3 className="text-sm font-bold text-[#1C1917]">📐 AI 도면 스캔 및 공종 판별 시스템</h3>
                </div>
                <span className="text-[10px] bg-[#D1FAE5] text-[#064E3B] border border-[#059669]/40 px-2.5 py-1 font-bold rounded-md">
                  스마트 도면 자동 도출
                </span>
              </div>

              <p className="text-xs text-[#302B26] font-medium leading-relaxed">
                도면을 스캔하면 도면 내용에 맞는 공정내역이 자동 산출됩니다. <strong className="text-[#1C1917]">전체공사</strong>는 전 공정 시트를, <strong className="text-[#1C1917]">배관·지붕·인테리어</strong> 등 단일 도면은 해당 공정 시트만 정확히 채우며 부가세·4대보험(8.5%)·공구손료(3.0%)가 수식으로 연동됩니다.
              </p>

              {/* Scope selectors grid */}
              <div className="space-y-2.5">
                <label className="text-[11px] font-bold text-[#1C1917] flex items-center gap-1.5">
                  <SlidersHorizontal size={12} className="text-[#064E3B]" /> 활성 공정 필터 범위 (도면 스캔 시 자동 판별)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {[
                    { id: "all", name: "전체 공사 (종합 공정)", desc: "전체 시트에 물량 및 수식 모두 채우기" },
                    { id: "earthwork", name: "토목 공사", desc: "터파기, 흙막이 등 토목 시트만 채우기" },
                    { id: "foundation", name: "기초 공사", desc: "철골, 시멘트, 기둥, 바닥공사 시트만 채우기" },
                    { id: "roof", name: "지붕 공사", desc: "지붕 패널, 마감 공사 시트만 채우기" },
                    { id: "interior", name: "인테리어 공사", desc: "실내 마감, 벽체, 바닥공사 시트만 채우기" },
                    { id: "mechanical", name: "기계 설비 공사", desc: "기계실, 공조실, 냉각탑 시트만 채우기" },
                    { id: "plumbing", name: "배관 공사", desc: "배관, 위생기구, 밸브 공사 시트만 채우기" },
                    { id: "exterior", name: "외벽 공사", desc: "세라믹 사이딩, 패널, 비계 시트만 채우기" },
                    { id: "windows", name: "창호 공사", desc: "단열 유리창, 방화문, 창틀 공사 시트만 채우기" },
                  ].map((cat) => {
                    const isSelected = selectedScope === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedScope(cat.id)}
                        className={cn(
                          "min-h-[54px] p-3 rounded-xl border text-left transition-colors flex flex-col gap-0.5 cursor-pointer",
                          isSelected
                            ? "bg-[#D1FAE5] text-[#064E3B] border-[#059669] shadow-xs"
                            : "bg-[#EFE9DC] hover:bg-[#F7F4EC] text-[#1C1917] border-[#D8CFC0]"
                        )}
                      >
                        <span className={cn("text-xs font-bold", isSelected ? "text-[#064E3B]" : "text-[#1C1917]")}>{cat.name}</span>
                        <span className={cn("text-[10px] font-medium", isSelected ? "text-[#064E3B]" : "text-[#302B26]")}>
                          {cat.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* File Uploader */}
              <div className="space-y-2">
                <label className="text-[11px] font-bold text-[#1C1917] block">도면 스캔본 파일 업로드</label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="border-2 border-dashed border-[#A3988B] rounded-2xl p-4 text-center bg-[#EFE9DC] hover:border-[#059669] hover:bg-[#D1FAE5]/50 transition-colors flex flex-col items-center justify-center gap-2 min-h-[140px] relative cursor-pointer">
                    <input
                      id="blueprint-scan-file"
                      type="file"
                      accept="image/*"
                      onChange={handleBlueprintScanUpload}
                      className="absolute inset-0 opacity-0 cursor-pointer"
                      disabled={isScanningBlueprint}
                    />
                    <div className="w-10 h-10 bg-[#D1FAE5] rounded-full flex items-center justify-center text-[#064E3B] border border-[#059669]/40">
                      <Upload size={18} />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-[#1C1917] block">스캔할 도면 파일 선택</span>
                      <span className="text-[10px] font-medium text-[#302B26] block mt-0.5">드래그하거나 클릭하여 파일 로드</span>
                    </div>
                  </div>

                  {blueprintScanImage ? (
                    <div className="border border-[#D8CFC0] bg-[#EFE9DC] rounded-2xl p-3 flex flex-col gap-2 justify-center items-center">
                      <span className="text-[10px] font-bold text-[#302B26] self-start">로딩된 도면 스캔 이미지</span>
                      <img
                        src={blueprintScanImage}
                        alt="Scanned blueprint preview"
                        referrerPolicy="no-referrer"
                        className="max-h-[100px] max-w-full rounded-lg object-contain shadow-xs border border-[#D8CFC0]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setBlueprintScanImage(null);
                          setScanReport("");
                        }}
                        className="text-[11px] font-bold text-rose-800 hover:underline border-none bg-transparent cursor-pointer"
                      >
                        스캔 삭제
                      </button>
                    </div>
                  ) : (
                    <div className="border border-[#D8CFC0] bg-[#EFE9DC] rounded-2xl p-4 flex items-center justify-center text-center min-h-[140px]">
                      <span className="text-xs font-medium text-[#302B26]">도면 이미지를 업로드하시면 AI 분석이 시작됩니다.</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Scanning status & Report */}
              {isScanningBlueprint && (
                <div className="bg-[#D1FAE5] border border-[#059669]/40 rounded-2xl p-4 flex flex-col items-center justify-center text-center gap-2">
                  <Loader2 className="animate-spin text-[#064E3B]" size={24} />
                  <div>
                    <span className="text-xs font-bold text-[#064E3B] block">AI 도면 해독 및 공종 감지 중...</span>
                    <span className="text-[10px] font-medium text-[#064E3B] block mt-0.5">배관, 지붕, 자재 수량을 분석하고 있습니다.</span>
                  </div>
                </div>
              )}

              {scanReport && (
                <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-4 flex flex-col gap-2 text-left">
                  <div className="flex items-center gap-1.5 border-b border-[#D8CFC0] pb-2">
                    <Sparkles className="text-[#064E3B]" size={14} />
                    <span className="text-xs font-bold text-[#064E3B]">AI 도면 스캔 해독 분석 리포트</span>
                  </div>
                  <div className="max-h-[220px] overflow-y-auto pr-1 whitespace-pre-line text-xs text-[#1C1917] leading-relaxed font-mono font-medium">
                    {scanReport}
                  </div>
                </div>
              )}
            </div>

            {/* Smart Estimate Sheet Details */}
            <div className="bg-[#E8E0D2] rounded-3xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 md:p-6 w-full flex flex-col gap-5 text-[#1C1917]">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-[#5F574F] border border-[#6E655D] p-4 rounded-2xl text-[#FAF8F5]">
                <div className="flex items-center gap-2.5">
                  <span className="text-lg">📊</span>
                  <div className="flex flex-col text-left">
                    <span className="text-xs font-bold text-[#FAF8F5]">2026-2027 정부고시 품셈 자동 단가 연동기</span>
                    <span className="text-[11px] text-[#E7E2D8] font-medium leading-normal">설계 연도에 맞춰 자재, 인건비, 경비 공시단가가 자동으로 연동됩니다.</span>
                  </div>
                </div>
                {new Date().getFullYear() >= 2027 ? (
                  <span className="text-[10px] bg-[#059669] text-white border border-[#10B981] px-3 py-1 font-bold rounded-md flex items-center gap-1 shrink-0">
                    2027년 고시품셈 적용 (+8.5%)
                  </span>
                ) : (
                  <span className="text-[10px] bg-[#059669] text-white border border-[#10B981] px-3 py-1 font-bold rounded-md flex items-center gap-1 shrink-0">
                    2026년 기준 공시단가 가동 중
                  </span>
                )}
              </div>

              {/* 📋 건축물 설계 기본 정보 */}
              <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-4 sm:p-5 flex flex-col gap-4 text-left">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between border-b border-[#D8CFC0] pb-3 gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-base">📋</span>
                    <div className="flex flex-col text-left">
                      <span className="text-xs font-bold text-[#1C1917]">건축물 기본 입력 정보 (Excel '입력정보' 연동)</span>
                      <span className="text-[10px] text-[#302B26] font-medium">기입한 설계 조건이 물량 계산 및 엑셀 '입력정보' 시트에 자동 반영됩니다.</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
                    {/* Auto/Manual Mode Selector */}
                    <div className="flex items-center gap-1 bg-[#E8E0D2] border border-[#D8CFC0] p-1 rounded-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setIsInputAutoMode(true);
                          setIsAutoSync(true);
                          syncSpecsToEstimator(buildGenSpecs, false);
                        }}
                        className={cn(
                          "min-h-[36px] px-3 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap border-none",
                          isInputAutoMode 
                            ? "bg-[#059669] text-white" 
                            : "bg-transparent text-[#302B26] hover:text-[#1C1917]"
                        )}
                      >
                        🤖 자동 (AI 연동)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsInputAutoMode(false);
                          setSyncNotice({
                            visible: true,
                            message: "✍️ 수동 직접 입력 모드입니다. 입력한 수치가 보존되고 연면적·견적표는 그 수치로 다시 계산됩니다."
                          });
                          setTimeout(() => setSyncNotice(prev => ({ ...prev, visible: false })), 3000);
                        }}
                        className={cn(
                          "min-h-[36px] px-3 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap border-none",
                          !isInputAutoMode 
                            ? "bg-[#059669] text-white" 
                            : "bg-transparent text-[#302B26] hover:text-[#1C1917]"
                        )}
                      >
                        ✍️ 수동 (직접 입력)
                      </button>
                    </div>

                    {/* Auto Sync Toggle Button */}
                    <button
                      type="button"
                      id="is-auto-sync-toggle-btn"
                      onClick={() => {
                        const next = !isAutoSync;
                        setIsAutoSync(next);
                        if (next) {
                          syncSpecsToEstimator(buildGenSpecs, false);
                        } else {
                          setSyncNotice({
                            visible: true,
                            message: "ℹ️ 자동 동기화가 꺼졌습니다. 수동으로 값을 자유롭게 변경하실 수 있습니다."
                          });
                          setTimeout(() => setSyncNotice(prev => ({ ...prev, visible: false })), 3000);
                        }
                      }}
                      className={cn(
                        "min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1.5 border",
                        isAutoSync
                          ? "bg-[#D1FAE5] text-[#064E3B] border-[#059669]/40 hover:bg-[#A7F3D0]"
                          : "bg-[#F7F4EC] text-[#302B26] border-[#D8CFC0] hover:text-[#1C1917]"
                      )}
                    >
                      <span className={cn("w-2 h-2 rounded-full", isAutoSync ? "bg-[#059669]" : "bg-[#44403C]")} />
                      <span>{isAutoSync ? "수량 자동동기화 ON" : "자동동기화 OFF"}</span>
                    </button>

                    {/* Quick Trigger Sync Button */}
                    <button
                      type="button"
                      onClick={() => syncSpecsToEstimator(buildGenSpecs, false)}
                      className="min-h-[38px] px-3 py-1.5 bg-[#F7F4EC] hover:bg-[#D1FAE5] text-[#064E3B] rounded-xl text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1 border border-[#D8CFC0] hover:border-[#059669]"
                      title="AI 도면 설계 규격을 현재 입력정보에 즉시 적용합니다"
                    >
                      <RefreshCw size={11} className="text-[#064E3B]" />
                      <span>즉시 동기화</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                  {/* Row 1 */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#302B26] block">건물명</label>
                    <input
                      type="text"
                      id="master-building-name"
                      value={masterBuildingName}
                      onChange={(e) => setMasterBuildingName(e.target.value)}
                      className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#302B26] block">건물 용도</label>
                    <input
                      type="text"
                      id="master-building-usage"
                      value={masterBuildingUsage}
                      onChange={(e) => setMasterBuildingUsage(e.target.value)}
                      className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#302B26] block">건축 구조</label>
                    <input
                      type="text"
                      id="master-building-structure"
                      value={masterBuildingStructure}
                      onChange={(e) => setMasterBuildingStructure(e.target.value)}
                      className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] outline-none"
                    />
                  </div>

                  {/* Row 2 */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#302B26] block">대지면적 (㎡)</label>
                    <input
                      type="number"
                      id="master-land-area"
                      value={masterLandArea}
                      onChange={(e) => { if (!checkCalcAllowed({ defer: true })) return; markManualInput(); setMasterLandArea(parseFloat(e.target.value) || 0); }}
                      className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] outline-none tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#302B26] block">바닥평수 (평)</label>
                    <div className="relative">
                      <input
                        type="number"
                        id="master-pyung-area"
                        value={masterPyungArea}
                        onChange={(e) => {
                          if (!checkCalcAllowed({ defer: true })) return;
                          markManualInput();
                          const pyung = parseFloat(e.target.value) || 0;
                          setMasterPyungArea(pyung);
                          setMasterBuildingArea(Math.round(pyung * 3.30578));
                          setMasterRoofArea(Math.round(pyung * 3.30578 * 1.1));
                        }}
                        className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] outline-none pr-8 tabular-nums"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-[#302B26]">평</span>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#302B26] block">건축면적 (㎡)</label>
                    <div className="relative">
                      <input
                        type="number"
                        id="master-building-area"
                        value={masterBuildingArea}
                        onChange={(e) => {
                          if (!checkCalcAllowed({ defer: true })) return;
                          markManualInput();
                          const area = parseFloat(e.target.value) || 0;
                          setMasterBuildingArea(area);
                          setMasterPyungArea(Math.round((area / 3.30578) * 10) / 10);
                          setMasterRoofArea(Math.round(area * 1.1));
                        }}
                        className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] outline-none pr-8 tabular-nums"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-[#302B26]">㎡</span>
                    </div>
                  </div>

                  {/* Row 3 */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#302B26] block">지상 층수 (층)</label>
                    <input
                      type="number"
                      id="master-floors-above"
                      value={masterFloorsAbove}
                      onChange={(e) => { if (!checkCalcAllowed({ defer: true })) return; markManualInput(); setMasterFloorsAbove(parseInt(e.target.value) || 0); }}
                      className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] outline-none tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#302B26] block">지하 층수 (층)</label>
                    <input
                      type="number"
                      id="master-floors-below"
                      value={masterFloorsBelow}
                      onChange={(e) => { if (!checkCalcAllowed({ defer: true })) return; markManualInput(); setMasterFloorsBelow(parseInt(e.target.value) || 0); }}
                      className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] outline-none tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#302B26] block">건물 높이 (m)</label>
                    <input
                      type="number"
                      id="master-building-height"
                      value={masterBuildingHeight}
                      onChange={(e) => { if (!checkCalcAllowed({ defer: true })) return; markManualInput(); setMasterBuildingHeight(parseFloat(e.target.value) || 0); }}
                      className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] outline-none tabular-nums"
                    />
                  </div>

                  {/* Row 4 */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#302B26] block">기준층 높이 (m)</label>
                    <input
                      type="number"
                      step="0.1"
                      id="master-floor-height"
                      value={masterFloorHeight}
                      onChange={(e) => { if (!checkCalcAllowed({ defer: true })) return; setMasterFloorHeight(parseFloat(e.target.value) || 0); }}
                      className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] outline-none tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#302B26] block">지하수위 (GL - m)</label>
                    <input
                      type="number"
                      step="0.1"
                      id="master-water-level"
                      value={masterWaterLevel}
                      onChange={(e) => { if (!checkCalcAllowed({ defer: true })) return; setMasterWaterLevel(parseFloat(e.target.value) || 0); }}
                      className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] outline-none tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#302B26] block">굴착 깊이 (m)</label>
                    <input
                      type="number"
                      step="0.1"
                      id="master-excavation-depth"
                      value={masterExcavationDepth}
                      onChange={(e) => { if (!checkCalcAllowed({ defer: true })) return; setMasterExcavationDepth(parseFloat(e.target.value) || 0); }}
                      className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] outline-none tabular-nums"
                    />
                  </div>

                  {/* Row 5 */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#302B26] block">기초 판두께 (mm)</label>
                    <input
                      type="number"
                      id="master-foundation-thickness"
                      value={masterFoundationThickness}
                      onChange={(e) => { if (!checkCalcAllowed({ defer: true })) return; setMasterFoundationThickness(parseInt(e.target.value) || 0); }}
                      className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] outline-none tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#302B26] block">지붕 형태</label>
                    <input
                      type="text"
                      id="master-roof-type"
                      value={masterRoofType}
                      onChange={(e) => setMasterRoofType(e.target.value)}
                      className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-[#302B26] block">지붕 면적 (㎡)</label>
                    <input
                      type="number"
                      id="master-roof-area"
                      value={masterRoofArea}
                      onChange={(e) => { if (!checkCalcAllowed({ defer: true })) return; setMasterRoofArea(parseFloat(e.target.value) || 0); }}
                      className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] outline-none tabular-nums"
                    />
                  </div>
                </div>

                <div className="bg-[#5F574F] border border-[#6E655D] rounded-xl p-3.5 flex flex-col md:flex-row justify-between items-start md:items-center gap-2 text-[#FAF8F5]">
                  <div className="text-left">
                    <span className="text-[11px] font-bold text-[#6EE7B7] block">📊 총 설계 면적 요약 (연면적):</span>
                    <span className="text-xs font-medium text-[#E7E2D8] block mt-0.5 tabular-nums">
                      건축면적 {masterBuildingArea}㎡ ({masterPyungArea}평) × (지상 {masterFloorsAbove}층 + 지하 {masterFloorsBelow}층) = <strong className="text-[#6EE7B7]">연면적 {(masterBuildingArea * (masterFloorsAbove + masterFloorsBelow)).toLocaleString()}㎡</strong>
                    </span>
                  </div>
                  <span className="text-[10px] bg-[#059669] text-white border border-[#10B981] px-2.5 py-1 rounded-md font-bold self-start md:self-auto shrink-0">
                    수량 자동 산출 공식 적용 중
                  </span>
                </div>
              </div>

              <span className="text-xs font-bold text-[#1C1917]">
                견적 명세서 기본 정보 기입
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-[#302B26] block">견적서 명칭</label>
                  <input
                    type="text"
                    value={estimateTitle}
                    onChange={(e) => setEstimateTitle(e.target.value)}
                    className="w-full min-h-[42px] bg-[#EFE9DC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] focus:bg-[#F7F4EC] outline-none"
                    placeholder="견적서 제목"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-[#302B26] block">수신인 귀하</label>
                  <input
                    type="text"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full min-h-[42px] bg-[#EFE9DC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] focus:bg-[#F7F4EC] outline-none"
                    placeholder="수신인 성명 또는 발주처"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-[#302B26] block">발급 일자</label>
                  <input
                    type="date"
                    value={estimateDate}
                    onChange={(e) => setEstimateDate(e.target.value)}
                    className="w-full min-h-[42px] bg-[#EFE9DC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] focus:border-[#059669] focus:bg-[#F7F4EC] outline-none"
                  />
                </div>
              </div>

              {/* 공사 품질 단가 등급 설정 */}
              <div className="bg-[#EFE9DC] text-[#1C1917] rounded-2xl p-5 border border-[#D8CFC0] mt-2">
                <div className="flex items-center gap-2 mb-2.5">
                  <SlidersHorizontal className="text-[#064E3B]" size={16} />
                  <h4 className="text-xs font-bold text-[#1C1917]">💼 실시간 공사 품질 등급 및 실행 단가 등급 설정</h4>
                </div>
                <p className="text-xs text-[#302B26] leading-relaxed font-medium mb-4">
                  건축 설계 자재 사양과 마감 수준을 선택하면 모든 공정 단가가 선택 등급에 맞춰 실시간 비례 재계산됩니다.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    onClick={() => { if (!checkCalcAllowed({ defer: true })) return; setCostTier('economy'); }}
                    className={`min-h-[84px] p-3.5 rounded-xl border flex flex-col text-left transition-colors relative cursor-pointer ${
                      costTier === 'economy'
                        ? 'bg-stone-200 border-stone-600 shadow-xs'
                        : 'bg-[#F7F4EC] border-[#D8CFC0] hover:border-[#A3988B]'
                    }`}
                  >
                    <span className="text-[11px] font-bold text-[#8A5A2B]">실속 보급형</span>
                    <span className="text-xs font-bold text-[#1C1917] mt-1">기준 평당 700만원대</span>
                    <span className="text-[10px] text-[#302B26] font-medium mt-1 leading-tight">가성비 보급형 자재 · 실속 구조</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { if (!checkCalcAllowed({ defer: true })) return; setCostTier('standard'); }}
                    className={`min-h-[84px] p-3.5 rounded-xl border flex flex-col text-left transition-colors relative cursor-pointer ${
                      costTier === 'standard'
                        ? 'bg-[#D1FAE5] border-[#059669] shadow-xs'
                        : 'bg-[#F7F4EC] border-[#D8CFC0] hover:border-[#A3988B]'
                    }`}
                  >
                    <span className="text-[11px] font-bold text-[#064E3B]">일반 표준형</span>
                    <span className="text-xs font-bold text-[#1C1917] mt-1">기준 평당 950만원대</span>
                    <span className="text-[10px] text-[#302B26] font-medium mt-1 leading-tight">표준품셈 기준 단가표 · 표준 도급</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { if (!checkCalcAllowed({ defer: true })) return; setCostTier('premium'); }}
                    className={`min-h-[84px] p-3.5 rounded-xl border flex flex-col text-left transition-colors relative cursor-pointer ${
                      costTier === 'premium'
                        ? 'bg-violet-100 border-violet-700 shadow-xs'
                        : 'bg-[#F7F4EC] border-[#D8CFC0] hover:border-[#A3988B]'
                    }`}
                  >
                    <span className="text-[11px] font-bold text-violet-900">고급 특화형</span>
                    <span className="text-xs font-bold text-[#1C1917] mt-1">기준 평당 1,250만원대</span>
                    <span className="text-[10px] text-[#302B26] font-medium mt-1 leading-tight">고성능 단열 · 디자인 외장 특화</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { if (!checkCalcAllowed({ defer: true })) return; setCostTier('luxury'); }}
                    className={`min-h-[84px] p-3.5 rounded-xl border flex flex-col text-left transition-colors relative cursor-pointer ${
                      costTier === 'luxury'
                        ? 'bg-rose-100 border-rose-700 shadow-xs'
                        : 'bg-[#F7F4EC] border-[#D8CFC0] hover:border-[#A3988B]'
                    }`}
                  >
                    <span className="text-[11px] font-bold text-rose-900">럭셔리 하이엔드</span>
                    <span className="text-xs font-bold text-[#1C1917] mt-1">기준 평당 1,550만원대</span>
                    <span className="text-[10px] text-[#302B26] font-medium mt-1 leading-tight">최고급 마감재 · 스마트 빌딩 제어</span>
                  </button>
                </div>
              </div>

              {/* 정밀 공사비 평당단가 분석 리포트 (실시간 입력/등급과 100% 일치) */}
              {(() => {
                const totalFloors = Math.max(1, masterFloorsAbove + masterFloorsBelow);
                const totalPyung = Math.max(1, Math.round(masterPyungArea * totalFloors));
                const aboveDirectCost = Math.round(subTotal * (masterFloorsAbove / totalFloors));
                const belowDirectCost = Math.round(subTotal * (masterFloorsBelow / totalFloors));
                const abovePerPyungMan = masterFloorsAbove > 0
                  ? Math.round(aboveDirectCost / Math.max(1, masterPyungArea * masterFloorsAbove) / 10000)
                  : 0;
                const belowPerPyungMan = masterFloorsBelow > 0
                  ? Math.round(belowDirectCost / Math.max(1, masterPyungArea * masterFloorsBelow) / 10000)
                  : 0;
                const totalAvgPerPyungMan = Math.round(totalCombinedCost / totalPyung / 10000);
                const totalEok = (totalCombinedCost / 100000000).toFixed(1);
                const tierLabel =
                  costTier === 'economy'
                    ? '실속 보급형 (기준 평당 700만 원대)'
                    : costTier === 'standard'
                      ? '일반 표준형 (기준 평당 950만 원대)'
                      : costTier === 'premium'
                        ? '고급 특화형 (기준 평당 1,250만 원대)'
                        : '럭셔리 하이엔드 (기준 평당 1,550만 원대)';

                return (
                  <div id="estimate-result-report" className="scroll-mt-24 bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-5 mt-2 text-left">
                    <div className="flex items-start gap-3">
                      <span className="text-xl mt-0.5 shrink-0">🔍</span>
                      <div className="flex-1 min-w-0">
                        <h4 className="text-xs sm:text-sm font-bold text-[#064E3B] mb-1.5">
                          정밀 공사비 평당단가 분석 리포트 (바닥 {masterPyungArea}평 / 지상 {masterFloorsAbove}층 · 지하 {masterFloorsBelow}층 기준)
                        </h4>
                        <p className="text-xs text-[#302B26] leading-relaxed font-medium mb-3.5">
                          선택하신 <strong className="text-[#1C1917]">{tierLabel}</strong> 기준, 연면적 <strong className="text-[#92400E] tabular-nums">{totalPyung.toLocaleString()}평</strong>의 총 사업비 <strong className="text-[#064E3B] tabular-nums">{totalCombinedCost.toLocaleString()}원(약 {totalEok}억 원)</strong>이 각 항목별로 어떻게 산출되었는지 확인하는 투명한 내역 분석입니다.
                        </p>

                        <div className="space-y-2.5 bg-[#F7F4EC] rounded-xl p-4 border border-[#D8CFC0]">
                          <div className="flex flex-col sm:flex-row sm:justify-between gap-1 text-xs pb-2.5 border-b border-dashed border-[#D8CFC0]">
                            <span className="font-semibold text-[#302B26]">1) 지상층 순수 직접 공사 원가</span>
                            <div className="sm:text-right tabular-nums">
                              <span className="font-bold text-[#064E3B] block">{aboveDirectCost.toLocaleString()}원</span>
                              <span className="text-[11px] text-[#302B26] font-medium block mt-0.5">
                                지상 {(masterPyungArea * masterFloorsAbove).toLocaleString()}평 기준 평당 <strong className="text-[#1C1917]">{abovePerPyungMan.toLocaleString()}만 원</strong>
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-col sm:flex-row sm:justify-between gap-1 text-xs pb-2.5 border-b border-dashed border-[#D8CFC0]">
                            <span className="font-semibold text-[#302B26]">2) 지하층 및 기초 공사 원가</span>
                            <div className="sm:text-right tabular-nums">
                              <span className="font-bold text-rose-800 block">
                                {masterFloorsBelow > 0 ? `${belowDirectCost.toLocaleString()}원` : "지하층 없음 (0원)"}
                              </span>
                              {masterFloorsBelow > 0 && (
                                <span className="text-[11px] text-[#302B26] font-medium block mt-0.5">
                                  지하 {(masterPyungArea * masterFloorsBelow).toLocaleString()}평 기준 평당 <strong className="text-[#1C1917]">{belowPerPyungMan.toLocaleString()}만 원</strong>
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-col sm:flex-row sm:justify-between gap-1 text-xs pb-2.5 border-b border-dashed border-[#D8CFC0]">
                            <span className="font-semibold text-[#302B26]">3) 부대비용 및 설계·인허가 비용</span>
                            <span className="font-bold text-[#1C1917] tabular-nums">{softCostSubTotal.toLocaleString()}원</span>
                          </div>

                          <div className="flex flex-col sm:flex-row sm:justify-between gap-1 text-xs pb-2.5 border-b border-dashed border-[#D8CFC0]">
                            <span className="font-semibold text-[#302B26]">4) 부가가치세 및 공구손료·4대보험</span>
                            <span className="font-bold text-[#1C1917] tabular-nums">{(vat + toolLossCost + fourInsurances).toLocaleString()}원</span>
                          </div>

                          <div className="flex flex-col sm:flex-row sm:justify-between gap-1 text-xs font-bold text-[#FAF8F5] bg-[#5F574F] p-3 rounded-lg border border-[#6E655D] tabular-nums">
                            <span>🏢 총 사업비 연면적 평균 단가:</span>
                            <span className="text-[#6EE7B7]">{totalAvgPerPyungMan.toLocaleString()}만 원 / 평 (합계 약 {totalEok}억 원)</span>
                          </div>
                        </div>

                        <p className="text-[11px] text-[#302B26] leading-relaxed mt-3 font-medium">
                          💡 <strong className="text-[#1C1917]">검증 요약:</strong> 시중에서 말하는 평당 단가는 주로 지상층 순수 직접 공사비(<strong className="text-[#064E3B]">{abovePerPyungMan.toLocaleString()}만 원/평</strong>)만을 뜻하는 경우가 많습니다. 본 견적서는 여기에 {masterFloorsBelow > 0 ? `지하·기초 공사(${belowDirectCost.toLocaleString()}원), ` : ''}법정 경비·부가세({(vat + toolLossCost + fourInsurances).toLocaleString()}원), 부대비용({softCostSubTotal.toLocaleString()}원)까지 모두 합산해 총 연면적 평균 <strong className="text-[#92400E]">{totalAvgPerPyungMan.toLocaleString()}만 원/평</strong>으로 산출합니다.
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Sheet Navigation Tab Switcher (Mobile vertical / Desktop horizontal) */}
              <div className="grid grid-cols-1 sm:inline-flex bg-[#EFE9DC] p-1.5 rounded-xl mt-2 border border-[#D8CFC0] gap-1.5 w-full sm:w-fit text-left">
                <button
                  type="button"
                  onClick={() => setSubSheetTab('construction')}
                  className={`min-h-[44px] px-4 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer border text-left sm:text-center ${
                    subSheetTab === 'construction'
                      ? "bg-[#059669] text-white border-[#059669] shadow-xs"
                      : "text-[#302B26] hover:text-[#1C1917] hover:bg-[#F7F4EC] bg-transparent border-transparent"
                  }`}
                >
                  🛠️ 순수 공사비 내역 (8대 공정)
                </button>
                <button
                  type="button"
                  onClick={() => setSubSheetTab('soft_cost')}
                  className={`min-h-[44px] px-4 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer border text-left sm:text-center ${
                    subSheetTab === 'soft_cost'
                      ? "bg-[#059669] text-white border-[#059669] shadow-xs"
                      : "text-[#302B26] hover:text-[#1C1917] hover:bg-[#F7F4EC] bg-transparent border-transparent"
                  }`}
                >
                  📑 부대비용 및 제세공과금 시트
                </button>
                <button
                  type="button"
                  onClick={() => setSubSheetTab('quantity_takeoff')}
                  className={`min-h-[44px] px-4 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer border text-left sm:text-center ${
                    subSheetTab === 'quantity_takeoff'
                      ? "bg-[#059669] text-white border-[#059669] shadow-xs"
                      : "text-[#302B26] hover:text-[#1C1917] hover:bg-[#F7F4EC] bg-transparent border-transparent"
                  }`}
                >
                  📋 정밀 자재·장비 물량산출서 (BOQ)
                </button>
              </div>

              {/* SpreadSheet table items list */}
              {subSheetTab === 'construction' ? (
                <>
                  {/* Desktop 10-column table (md and up) */}
                  <div className="hidden md:block overflow-x-auto rounded-xl border border-[#D8CFC0] bg-[#E8E0D2] mt-2 text-left">
                    <table className="w-full text-left border-collapse min-w-[780px] tabular-nums">
                      <thead>
                        <tr className="bg-[#6E655D] border-b border-[#A3988B] text-[10px] font-bold text-[#FAF8F5] uppercase tracking-wider">
                          <th className="py-3 px-3 text-center w-9">#</th>
                          <th className="py-3 px-3 w-32">공정 분류</th>
                          <th className="py-3 px-3">품명 (Item)</th>
                          <th className="py-3 px-3">규격 / 비고</th>
                          <th className="py-3 px-3 text-center w-16">수량</th>
                          <th className="py-3 px-3 text-right w-24">단가 (원)</th>
                          <th className="py-3 px-3 text-right w-24">인건비 단가</th>
                          <th className="py-3 px-3 text-right w-24">장비비 단가</th>
                          <th className="py-3 px-3 text-right w-28">소계 (원)</th>
                          <th className="py-3 px-3 text-center w-10">제거</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D8CFC0] text-xs">
                        {estimateItems.map((item, index) => (
                          <tr key={item.id} className="hover:bg-[#EFE9DC] transition-colors">
                            <td className="py-2.5 px-3 text-center font-semibold text-[#302B26]">{index + 1}</td>
                            <td className="py-2.5 px-3">
                              <select
                                value={item.category || "기초공사"}
                                onChange={(e) => updateEstimateItem(item.id, 'category', e.target.value)}
                                className="w-full bg-[#F7F4EC] border border-[#D8CFC0] rounded-md py-1 px-1.5 outline-none text-[11px] font-semibold text-[#1C1917] focus:border-[#059669]"
                              >
                                <option value="토목공사">1. 토목공사</option>
                                <option value="기초공사">2. 기초공사</option>
                                <option value="방수공사">3. 방수공사</option>
                                <option value="칸막이공사">4. 칸막이공사</option>
                                <option value="창호공사">5. 창호공사</option>
                                <option value="기계및배관공사">6. 기계및배관공사</option>
                                <option value="전기및소방공사">7. 전기및소방공사</option>
                                <option value="인테리어공사">8. 인테리어공사</option>
                              </select>
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="text"
                                value={item.name}
                                onChange={(e) => updateEstimateItem(item.id, 'name', e.target.value)}
                                className="w-full bg-transparent font-semibold text-[#1C1917] placeholder-[#5F574F] outline-none border-b border-transparent focus:border-[#059669] py-0.5"
                                placeholder="품명"
                              />
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="text"
                                value={item.spec}
                                onChange={(e) => updateEstimateItem(item.id, 'spec', e.target.value)}
                                className="w-full bg-transparent text-[#302B26] placeholder-[#5F574F] font-medium outline-none border-b border-transparent focus:border-[#059669] py-0.5"
                                placeholder="사양"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <input
                                type="number"
                                min="1"
                                value={item.quantity}
                                onChange={(e) => updateEstimateItem(item.id, 'quantity', parseInt(e.target.value) || 1)}
                                className="w-14 bg-[#F7F4EC] text-center font-bold text-[#1C1917] rounded-md py-1 border border-[#D8CFC0] outline-none text-xs focus:border-[#059669]"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <input
                                type="number"
                                step="1000"
                                min="0"
                                value={item.price}
                                onChange={(e) => updateEstimateItem(item.id, 'price', parseInt(e.target.value) || 0)}
                                className="w-22 bg-[#F7F4EC] text-right font-bold text-[#1C1917] rounded-md py-1 px-1.5 border border-[#D8CFC0] outline-none text-xs focus:border-[#059669]"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <input
                                type="number"
                                step="1000"
                                min="0"
                                value={item.laborCost !== undefined ? item.laborCost : calculateLaborCost(item)}
                                onChange={(e) => updateEstimateItem(item.id, 'laborCost', parseInt(e.target.value) || 0)}
                                className="w-20 bg-[#F7F4EC] text-right font-medium text-[#1C1917] rounded-md py-1 px-1.5 border border-[#D8CFC0] outline-none text-xs focus:border-[#059669]"
                                placeholder="노무비"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <input
                                type="number"
                                step="1000"
                                min="0"
                                value={item.equipmentCost !== undefined ? item.equipmentCost : calculateEquipmentCost(item)}
                                onChange={(e) => updateEstimateItem(item.id, 'equipmentCost', parseInt(e.target.value) || 0)}
                                className="w-20 bg-[#F7F4EC] text-right font-medium text-[#1C1917] rounded-md py-1 px-1.5 border border-[#D8CFC0] outline-none text-xs focus:border-[#059669]"
                                placeholder="장비비"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-[#064E3B]">
                              {(item.quantity * item.price).toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <button
                                type="button"
                                onClick={() => deleteEstimateItem(item.id)}
                                className="text-[#302B26] hover:text-rose-800 transition-colors p-1.5 bg-transparent border-none cursor-pointer"
                                aria-label="품목 삭제"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card List (below md): core fields (공정, 품명, 수량, 소계) prominent + expandable detail fields */}
                  <div className="md:hidden flex flex-col gap-3 mt-2 text-left">
                    {estimateItems.map((item, index) => (
                      <div key={item.id} className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-4 flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="text-[11px] font-bold text-[#302B26] tabular-nums shrink-0">#{index + 1}</span>
                            <select
                              value={item.category || "기초공사"}
                              onChange={(e) => updateEstimateItem(item.id, 'category', e.target.value)}
                              className="min-h-[38px] bg-[#D1FAE5] border border-[#059669]/40 rounded-lg py-1 px-2 text-xs font-bold text-[#064E3B] outline-none max-w-[180px]"
                            >
                              <option value="토목공사">1. 토목공사</option>
                              <option value="기초공사">2. 기초공사</option>
                              <option value="방수공사">3. 방수공사</option>
                              <option value="칸막이공사">4. 칸막이공사</option>
                              <option value="창호공사">5. 창호공사</option>
                              <option value="기계및배관공사">6. 기계및배관공사</option>
                              <option value="전기및소방공사">7. 전기및소방공사</option>
                              <option value="인테리어공사">8. 인테리어공사</option>
                            </select>
                          </div>
                          <button
                            type="button"
                            onClick={() => deleteEstimateItem(item.id)}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-[#F7F4EC] text-[#302B26] hover:text-rose-800 border border-[#D8CFC0] cursor-pointer shrink-0"
                            aria-label="품목 삭제"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold text-[#302B26] block">품명</label>
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) => updateEstimateItem(item.id, 'name', e.target.value)}
                            className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-bold text-[#1C1917] outline-none focus:border-[#059669]"
                            placeholder="품명"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 items-stretch">
                          <div className="bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl p-2.5 flex flex-col justify-between">
                            <label className="text-[10px] font-semibold text-[#302B26] block mb-1">수량</label>
                            <input
                              type="number"
                              min="1"
                              value={item.quantity}
                              onChange={(e) => updateEstimateItem(item.id, 'quantity', parseInt(e.target.value) || 1)}
                              className="w-full min-h-[36px] bg-[#EFE9DC] text-center font-bold text-[#1C1917] rounded-lg py-1 border border-[#D8CFC0] outline-none text-xs tabular-nums focus:border-[#059669]"
                            />
                          </div>
                          <div className="bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl p-2.5 flex flex-col justify-between text-right">
                            <span className="text-[10px] font-semibold text-[#302B26] block">소계 (원)</span>
                            <span className="text-sm font-extrabold text-[#064E3B] tabular-nums mt-1">
                              {(item.quantity * item.price).toLocaleString()}원
                            </span>
                          </div>
                        </div>

                        <details className="pt-2 border-t border-[#D8CFC0] text-xs">
                          <summary className="text-[11px] font-semibold text-[#302B26] cursor-pointer select-none py-1">
                            규격 및 단가 상세 보기/수정 ({item.price.toLocaleString()}원)
                          </summary>
                          <div className="grid grid-cols-1 gap-2.5 pt-2.5">
                            <div>
                              <label className="text-[10px] font-semibold text-[#302B26] block mb-1">규격 / 비고</label>
                              <input
                                type="text"
                                value={item.spec}
                                onChange={(e) => updateEstimateItem(item.id, 'spec', e.target.value)}
                                className="w-full min-h-[40px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-lg px-2.5 py-1.5 text-xs text-[#1C1917] outline-none focus:border-[#059669]"
                                placeholder="사양"
                              />
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              <div>
                                <label className="text-[10px] font-semibold text-[#302B26] block mb-1">단가</label>
                                <input
                                  type="number"
                                  step="1000"
                                  min="0"
                                  value={item.price}
                                  onChange={(e) => updateEstimateItem(item.id, 'price', parseInt(e.target.value) || 0)}
                                  className="w-full min-h-[40px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-lg px-2 py-1 text-right text-xs font-bold text-[#1C1917] tabular-nums outline-none focus:border-[#059669]"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] font-semibold text-[#302B26] block mb-1">인건비</label>
                                <input
                                  type="number"
                                  step="1000"
                                  min="0"
                                  value={item.laborCost !== undefined ? item.laborCost : calculateLaborCost(item)}
                                  onChange={(e) => updateEstimateItem(item.id, 'laborCost', parseInt(e.target.value) || 0)}
                                  className="w-full min-h-[40px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-lg px-2 py-1 text-right text-xs text-[#1C1917] tabular-nums outline-none focus:border-[#059669]"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] font-semibold text-[#302B26] block mb-1">장비비</label>
                                <input
                                  type="number"
                                  step="1000"
                                  min="0"
                                  value={item.equipmentCost !== undefined ? item.equipmentCost : calculateEquipmentCost(item)}
                                  onChange={(e) => updateEstimateItem(item.id, 'equipmentCost', parseInt(e.target.value) || 0)}
                                  className="w-full min-h-[40px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-lg px-2 py-1 text-right text-xs text-[#1C1917] tabular-nums outline-none focus:border-[#059669]"
                                />
                              </div>
                            </div>
                          </div>
                        </details>
                      </div>
                    ))}
                  </div>
                </>
              ) : subSheetTab === 'soft_cost' ? (
                <>
                  {/* Desktop 8-column Soft Cost table */}
                  <div className="hidden md:block overflow-x-auto rounded-xl border border-[#D8CFC0] bg-[#E8E0D2] mt-2 text-left">
                    <table className="w-full text-left border-collapse min-w-[700px] tabular-nums">
                      <thead>
                        <tr className="bg-[#6E655D] border-b border-[#A3988B] text-[10px] font-bold text-[#FAF8F5] uppercase tracking-wider">
                          <th className="py-3 px-3 text-center w-9">#</th>
                          <th className="py-3 px-3 w-28">구분</th>
                          <th className="py-3 px-3">부대비용 항목명</th>
                          <th className="py-3 px-3">상세 사양 및 산출근거</th>
                          <th className="py-3 px-3 text-center w-16">수량</th>
                          <th className="py-3 px-3 text-right w-36">예상 비용 단가 (원)</th>
                          <th className="py-3 px-3 text-right w-36">소계 (원)</th>
                          <th className="py-3 px-3 text-center w-10">제거</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D8CFC0] text-xs">
                        {softCostItems.map((item, index) => (
                          <tr key={item.id} className="hover:bg-[#EFE9DC] transition-colors">
                            <td className="py-2.5 px-3 text-center font-semibold text-[#302B26]">{index + 1}</td>
                            <td className="py-2.5 px-3">
                              <span className="text-[11px] font-bold text-[#064E3B] bg-[#D1FAE5] border border-[#059669]/40 px-2 py-1 rounded">
                                부대비용
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="text"
                                value={item.name}
                                onChange={(e) => updateSoftCostItem(item.id, 'name', e.target.value)}
                                className="w-full bg-transparent font-semibold text-[#1C1917] placeholder-[#5F574F] outline-none border-b border-transparent focus:border-[#059669] py-0.5"
                                placeholder="부대비용 항목명"
                              />
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="text"
                                value={item.spec}
                                onChange={(e) => updateSoftCostItem(item.id, 'spec', e.target.value)}
                                className="w-full bg-transparent text-[#302B26] placeholder-[#5F574F] font-medium outline-none border-b border-transparent focus:border-[#059669] py-0.5"
                                placeholder="사양 및 설명"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <input
                                type="number"
                                min="1"
                                value={item.quantity}
                                onChange={(e) => updateSoftCostItem(item.id, 'quantity', parseInt(e.target.value) || 1)}
                                className="w-14 bg-[#F7F4EC] text-center font-bold text-[#1C1917] rounded-md py-1 border border-[#D8CFC0] outline-none text-xs focus:border-[#059669]"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <input
                                type="number"
                                step="10000"
                                min="0"
                                value={item.price}
                                onChange={(e) => updateSoftCostItem(item.id, 'price', parseInt(e.target.value) || 0)}
                                className="w-32 bg-[#F7F4EC] text-right font-bold text-[#1C1917] rounded-md py-1 px-1.5 border border-[#D8CFC0] outline-none text-xs focus:border-[#059669]"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-[#064E3B]">
                              {(item.quantity * item.price).toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <button
                                type="button"
                                onClick={() => deleteSoftCostItem(item.id)}
                                className="text-[#302B26] hover:text-rose-800 transition-colors p-1.5 bg-transparent border-none cursor-pointer"
                                aria-label="부대비용 삭제"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Soft Cost Card List */}
                  <div className="md:hidden flex flex-col gap-3 mt-2 text-left">
                    {softCostItems.map((item, index) => (
                      <div key={item.id} className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-4 flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-[#302B26] tabular-nums">#{index + 1}</span>
                            <span className="text-[11px] font-bold text-[#064E3B] bg-[#D1FAE5] border border-[#059669]/40 px-2.5 py-1 rounded-md">
                              부대비용
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => deleteSoftCostItem(item.id)}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-[#F7F4EC] text-[#302B26] hover:text-rose-800 border border-[#D8CFC0] cursor-pointer"
                            aria-label="부대비용 삭제"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => updateSoftCostItem(item.id, 'name', e.target.value)}
                          className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-bold text-[#1C1917] outline-none focus:border-[#059669]"
                          placeholder="부대비용 항목명"
                        />
                        <input
                          type="text"
                          value={item.spec}
                          onChange={(e) => updateSoftCostItem(item.id, 'spec', e.target.value)}
                          className="w-full min-h-[38px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-1.5 text-xs text-[#302B26] outline-none focus:border-[#059669]"
                          placeholder="상세 사양 및 산출근거"
                        />
                        <div className="grid grid-cols-3 gap-2 items-stretch">
                          <div className="bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl p-2">
                            <label className="text-[10px] font-semibold text-[#302B26] block mb-1">수량</label>
                            <input
                              type="number"
                              min="1"
                              value={item.quantity}
                              onChange={(e) => updateSoftCostItem(item.id, 'quantity', parseInt(e.target.value) || 1)}
                              className="w-full min-h-[34px] bg-[#EFE9DC] text-center font-bold text-[#1C1917] rounded-lg border border-[#D8CFC0] text-xs tabular-nums outline-none"
                            />
                          </div>
                          <div className="bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl p-2">
                            <label className="text-[10px] font-semibold text-[#302B26] block mb-1">단가(원)</label>
                            <input
                              type="number"
                              step="10000"
                              min="0"
                              value={item.price}
                              onChange={(e) => updateSoftCostItem(item.id, 'price', parseInt(e.target.value) || 0)}
                              className="w-full min-h-[34px] bg-[#EFE9DC] text-right px-1.5 font-bold text-[#1C1917] rounded-lg border border-[#D8CFC0] text-xs tabular-nums outline-none"
                            />
                          </div>
                          <div className="bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl p-2 text-right flex flex-col justify-between">
                            <span className="text-[10px] font-semibold text-[#302B26] block">소계</span>
                            <span className="text-xs font-extrabold text-[#064E3B] tabular-nums">
                              {(item.quantity * item.price).toLocaleString()}원
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="flex flex-col gap-6 mt-2 text-left">
                  {/* Quantity Takeoff Summary Dashboard */}
                  <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-5">
                    <div className="flex items-center gap-2 mb-2.5">
                      <span className="text-lg">📋</span>
                      <h3 className="text-sm font-bold text-[#1C1917]">
                        주요 자재·장비 정밀 물량산출 집계표 (QTO)
                      </h3>
                    </div>
                    <p className="text-xs text-[#302B26] font-medium mb-4 leading-relaxed">
                      기입하신 건축 조건(바닥면적, 층수, 기초판 두께, 지붕면적 등)을 2026-2027 표준품셈 및 건축 구조 공식에 대입해 실시간 산출한 물량입니다.
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Concrete (레미콘) Card */}
                      <div className="bg-[#F7F4EC] rounded-xl border border-[#D8CFC0] p-4">
                        <div className="flex items-center gap-1.5 border-b border-[#D8CFC0] pb-2 mb-3">
                          <span className="text-sm">🧱</span>
                          <span className="text-xs font-bold text-[#1C1917]">1. 콘크리트 (레미콘 규격별 소요량)</span>
                        </div>
                        <div className="space-y-3 text-xs tabular-nums">
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">버림 콘크리트 (규격 25-18-120)</span>
                              <span className="text-[10px] text-[#302B26]">공식: 바닥면적({masterBuildingArea}㎡) × 두께(0.1m)</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {Math.round(masterBuildingArea * 0.1)} ㎥
                            </span>
                          </div>
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">기초 매트용 콘크리트 (규격 25-24-150)</span>
                              <span className="text-[10px] text-[#302B26]">공식: 바닥면적({masterBuildingArea}㎡) × 매트두께({masterFoundationThickness / 1000}m) × 할증(5%)</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {Math.round(masterBuildingArea * (masterFoundationThickness / 1000) * 1.05)} ㎥
                            </span>
                          </div>
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">지상층 슬래브 및 옹벽용 (규격 25-27-150)</span>
                              <span className="text-[10px] text-[#302B26]">공식: 바닥면적 × 평균두께(0.25m) × 총층수({masterFloorsAbove + masterFloorsBelow}층) × 할증(5%)</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {Math.round(masterBuildingArea * 0.25 * (masterFloorsAbove + masterFloorsBelow) * 1.05)} ㎥
                            </span>
                          </div>
                          <div className="h-px bg-[#D8CFC0] my-1" />
                          <div className="flex justify-between font-bold text-[#92400E] bg-[#FEF3C7] border border-[#F59E0B]/60 p-2.5 rounded-lg text-xs">
                            <span>레미콘 합계 소요량</span>
                            <span>
                              {Math.round(masterBuildingArea * 0.1) +
                                Math.round(masterBuildingArea * (masterFoundationThickness / 1000) * 1.05) +
                                Math.round(masterBuildingArea * 0.25 * (masterFloorsAbove + masterFloorsBelow) * 1.05)}{" "}
                              ㎥
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Rebar (철근 규격별 중량) Card */}
                      <div className="bg-[#F7F4EC] rounded-xl border border-[#D8CFC0] p-4">
                        <div className="flex items-center gap-1.5 border-b border-[#D8CFC0] pb-2 mb-3">
                          <span className="text-sm">🔩</span>
                          <span className="text-xs font-bold text-[#1C1917]">2. 고강도 이형 철근 (SD400 규격별 중량)</span>
                        </div>
                        <div className="space-y-3 text-xs tabular-nums">
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">D10 철근 (mm) - 슬래브/배근용</span>
                              <span className="text-[10px] text-[#302B26]">공식: 연면적({masterBuildingArea * (masterFloorsAbove + masterFloorsBelow)}㎡) × 단위중량(0.015톤)</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {Math.round(masterBuildingArea * (masterFloorsAbove + masterFloorsBelow) * 0.015)} 톤
                            </span>
                          </div>
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">D13 철근 (mm) - 전단/벽체용</span>
                              <span className="text-[10px] text-[#302B26]">공식: 연면적({masterBuildingArea * (masterFloorsAbove + masterFloorsBelow)}㎡) × 단위중량(0.025톤)</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {Math.round(masterBuildingArea * (masterFloorsAbove + masterFloorsBelow) * 0.025)} 톤
                            </span>
                          </div>
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">D16 철근 (mm) - 옹벽/기둥용</span>
                              <span className="text-[10px] text-[#302B26]">공식: 연면적({masterBuildingArea * (masterFloorsAbove + masterFloorsBelow)}㎡) × 단위중량(0.035톤)</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {Math.round(masterBuildingArea * (masterFloorsAbove + masterFloorsBelow) * 0.035)} 톤
                            </span>
                          </div>
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">D19 철근 (mm 이상) - 매트 기초 주철근</span>
                              <span className="text-[10px] text-[#302B26]">공식: 연면적({masterBuildingArea * (masterFloorsAbove + masterFloorsBelow)}㎡) × 단위중량(0.020톤)</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {Math.round(masterBuildingArea * (masterFloorsAbove + masterFloorsBelow) * 0.020)} 톤
                            </span>
                          </div>
                          <div className="h-px bg-[#D8CFC0] my-1" />
                          <div className="flex justify-between font-bold text-[#064E3B] bg-[#D1FAE5] border border-[#059669]/40 p-2.5 rounded-lg text-xs">
                            <span>철근 합계 중량</span>
                            <span>
                              {Math.round(masterBuildingArea * (masterFloorsAbove + masterFloorsBelow) * 0.015) +
                                Math.round(masterBuildingArea * (masterFloorsAbove + masterFloorsBelow) * 0.025) +
                                Math.round(masterBuildingArea * (masterFloorsAbove + masterFloorsBelow) * 0.035) +
                                Math.round(masterBuildingArea * (masterFloorsAbove + masterFloorsBelow) * 0.020)}{" "}
                              톤
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Heavy Equipment Card */}
                      <div className="bg-[#F7F4EC] rounded-xl border border-[#D8CFC0] p-4">
                        <div className="flex items-center gap-1.5 border-b border-[#D8CFC0] pb-2 mb-3">
                          <span className="text-sm">🚜</span>
                          <span className="text-xs font-bold text-[#1C1917]">3. 투입 중장비 규격 및 필요 일수</span>
                        </div>
                        <div className="space-y-3 text-xs tabular-nums">
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">포크레인 0.6m³ (06W) - 타이어식</span>
                              <span className="text-[10px] text-[#302B26]">기초 터파기, 성토, 자재 이동 및 흙막이 정리</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {Math.max(3, Math.round(1.5 * masterExcavationDepth * (masterFloorsAbove + masterFloorsBelow)))} 일
                            </span>
                          </div>
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">포크레인 미니 굴착기 (02) - 궤도식</span>
                              <span className="text-[10px] text-[#302B26]">내부 벽체 잔여 토사 정리, 바닥 자갈 고르기</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {Math.max(2, Math.round(1.0 * masterExcavationDepth * (masterFloorsAbove + masterFloorsBelow)))} 일
                            </span>
                          </div>
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">콘크리트 펌프카 (붐 32m ~ 55m)</span>
                              <span className="text-[10px] text-[#302B26]">각 층 슬래브 및 옹벽 레미콘 압송 타설</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {Math.max(1, Math.round(2 * (masterFloorsAbove + masterFloorsBelow)))} 대/일
                            </span>
                          </div>
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">하이드로 크레인 (25톤 ~ 50톤)</span>
                              <span className="text-[10px] text-[#302B26]">H빔 철골 기둥 기립 및 층간 자재 인양</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {Math.max(1, Math.round(1.5 * (masterFloorsAbove + masterFloorsBelow)))} 대/일
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Electrical wiring / Conduit Card */}
                      <div className="bg-[#F7F4EC] rounded-xl border border-[#D8CFC0] p-4">
                        <div className="flex items-center gap-1.5 border-b border-[#D8CFC0] pb-2 mb-3">
                          <span className="text-sm">⚡</span>
                          <span className="text-xs font-bold text-[#1C1917]">4. 전선 배선 및 가요전선관 (전기공사)</span>
                        </div>
                        <div className="space-y-3 text-xs tabular-nums">
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">난연 절연전선 F-CV 2.5sq 2C</span>
                              <span className="text-[10px] text-[#302B26]">각 실 전등 및 벽체 콘센트 전열용 배선</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {(masterBuildingArea * (masterFloorsAbove + masterFloorsBelow) * 5).toLocaleString()} m
                            </span>
                          </div>
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">난연 절연전선 F-CV 4.0sq 2C</span>
                              <span className="text-[10px] text-[#302B26]">주방 인덕션, 냉난방 에어컨 전용 전선</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {(masterBuildingArea * (masterFloorsAbove + masterFloorsBelow) * 2).toLocaleString()} m
                            </span>
                          </div>
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">메인 동력 케이블 F-CV 6.0sq 3C/4C</span>
                              <span className="text-[10px] text-[#302B26]">층간 간선 메인 배선 및 분전반 동력 인입</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {(masterBuildingArea * (masterFloorsAbove + masterFloorsBelow) * 1).toLocaleString()} m
                            </span>
                          </div>
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">가요성 난연 CD 배관 16mm</span>
                              <span className="text-[10px] text-[#302B26]">벽체 및 천정 매입 배선 보호용 CD관</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {(masterBuildingArea * (masterFloorsAbove + masterFloorsBelow) * 4).toLocaleString()} m
                            </span>
                          </div>
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-[#1C1917]">가요성 난연 CD 배관 22mm</span>
                              <span className="text-[10px] text-[#302B26]">바닥 슬래브 매립 및 메인 인입 보호용 CD관</span>
                            </div>
                            <span className="font-bold text-[#1C1917] text-right shrink-0">
                              {(masterBuildingArea * (masterFloorsAbove + masterFloorsBelow) * 1.5).toLocaleString()} m
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* 거푸집 및 가설재 Card */}
                      <div className="bg-[#F7F4EC] rounded-xl border border-[#D8CFC0] p-4 md:col-span-2">
                        <div className="flex items-center gap-1.5 border-b border-[#D8CFC0] pb-2 mb-3">
                          <span className="text-sm">📐</span>
                          <span className="text-xs font-bold text-[#1C1917]">5. 거푸집 가설재 (유로폼 거푸집 면적)</span>
                        </div>
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 text-xs tabular-nums">
                          <div className="flex flex-col">
                            <span className="font-semibold text-[#1C1917]">거푸집 가설 조립 및 해체 (강재 유로폼 기준)</span>
                            <span className="text-[10px] text-[#302B26] mt-0.5">
                              공식: 연면적({masterBuildingArea * (masterFloorsAbove + masterFloorsBelow)}㎡) × 보정계수(1.8) = {(masterBuildingArea * 1.8 * (masterFloorsAbove + masterFloorsBelow)).toLocaleString()} ㎡
                            </span>
                          </div>
                          <span className="font-bold text-[#6EE7B7] bg-[#5F574F] border border-[#6E655D] px-3 py-1.5 rounded-lg text-sm shrink-0">
                            {(masterBuildingArea * 1.8 * (masterFloorsAbove + masterFloorsBelow)).toLocaleString()} ㎡
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Add row & VAT flag */}
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-stretch gap-4 mt-2">
                <div className="flex flex-col justify-between items-start gap-3 w-full sm:w-auto">
                  <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={subSheetTab === 'construction' ? addEstimateItem : addSoftCostItem}
                      className="min-h-[42px] px-4 py-2 bg-[#EFE9DC] hover:bg-[#D1FAE5] text-[#1C1917] hover:text-[#064E3B] text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 border border-[#D8CFC0] hover:border-[#059669] cursor-pointer"
                    >
                      <Plus size={14} className="text-[#064E3B]" /> {subSheetTab === 'construction' ? "품목 추가" : "부대비용 품목 추가"}
                    </button>
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[#1C1917] min-h-[42px]">
                      <input
                        type="checkbox"
                        checked={includeVAT}
                        onChange={(e) => setIncludeVAT(e.target.checked)}
                        className="w-4 h-4 rounded accent-[#059669] cursor-pointer"
                      />
                      부가세 (10%) 포함
                    </label>
                  </div>
                  
                  <div className="text-[11px] text-[#302B26] font-medium leading-relaxed max-w-sm text-left">
                    * <strong className="text-[#1C1917]">공구손료 (3.0%)</strong> 및 <strong className="text-[#1C1917]">4대보험 (8.5%)</strong>은 노무비(인건비) 가액을 기준으로 한국표준 품셈 요율에 의거 자동 합산됩니다.
                  </div>
                </div>

                <div className="bg-[#EFE9DC] rounded-2xl p-4 border border-[#D8CFC0] flex flex-col gap-1.5 w-full sm:w-88 text-left tabular-nums">
                  <div className="flex justify-between text-xs font-semibold text-[#1C1917]">
                    <span>직접 공사비 소계</span>
                    <span>{subTotal.toLocaleString()}원</span>
                  </div>
                  <div className="flex justify-between text-[11px] font-medium text-[#302B26]">
                    <span>ㄴ 노무비 산출액 (4대보험 기준)</span>
                    <span>{totalLaborCost.toLocaleString()}원</span>
                  </div>
                  <div className="flex justify-between text-[11px] font-medium text-[#302B26]">
                    <span>ㄴ 장비비 산출액</span>
                    <span>{totalEquipmentCost.toLocaleString()}원</span>
                  </div>
                  <div className="h-px bg-[#D8CFC0] my-0.5" />
                  <div className="flex justify-between text-xs font-medium text-[#302B26]">
                    <span>공구손료 (3.0%)</span>
                    <span>{toolLossCost.toLocaleString()}원</span>
                  </div>
                  <div className="flex justify-between text-xs font-medium text-[#302B26]">
                    <span>4대보험료 (8.5%)</span>
                    <span>{fourInsurances.toLocaleString()}원</span>
                  </div>
                  {includeVAT && (
                    <div className="flex justify-between text-xs font-medium text-[#302B26]">
                      <span>부가세 (VAT 10%)</span>
                      <span>{vat.toLocaleString()}원</span>
                    </div>
                  )}
                  <div className="h-px bg-[#D8CFC0] my-1" />
                  <div className="flex justify-between items-center gap-2 text-xs font-bold text-[#1C1917]">
                    <span>① 순수 공사비 최종 합계</span>
                    <span className="whitespace-nowrap shrink-0 tabular-nums">{grandTotal.toLocaleString()}원</span>
                  </div>
                  <div className="flex justify-between items-center gap-2 text-xs font-bold text-[#1C1917] mt-0.5">
                    <span>② 부대비용 및 제세공과금 합계</span>
                    <span className="whitespace-nowrap shrink-0 tabular-nums">{softCostSubTotal.toLocaleString()}원</span>
                  </div>
                  <div className="h-px bg-[#D8CFC0] my-1.5" />
                  <div className="flex justify-between items-center gap-2 text-[11px] sm:text-sm font-extrabold text-[#FAF8F5] bg-[#5F574F] p-3 rounded-xl border border-[#6E655D]">
                    <span className="whitespace-nowrap">🏢 예상 총 사업 비용 (① + ②)</span>
                    <span className="whitespace-nowrap shrink-0 text-[11px] sm:text-sm tabular-nums text-[#6EE7B7]">{totalCombinedCost.toLocaleString()}원</span>
                  </div>
                </div>
              </div>

              {/* Calibrated Contract vs Direct Cost Comparison Card */}
              {(() => {
                const totalFloors = Math.max(1, masterFloorsAbove + masterFloorsBelow);
                const totalPyung = Math.max(1, Math.round(masterPyungArea * totalFloors));
                const indirectMargin = Math.round(grandTotal * 0.18);
                const estimatedContractTotal = grandTotal + indirectMargin + softCostSubTotal;
                const contractPerPyungMan = Math.round(estimatedContractTotal / totalPyung / 10000);
                const contractEok = (estimatedContractTotal / 100000000).toFixed(1);

                return (
                  <div className="mt-2 bg-[#EFE9DC] rounded-2xl p-5 border border-[#D8CFC0] text-left">
                    <div className="flex items-start gap-3">
                      <span className="text-lg mt-0.5 shrink-0">💡</span>
                      <div className="flex-1 min-w-0">
                        <h4 className="text-xs sm:text-sm font-bold text-[#1C1917] leading-snug mb-1.5">
                          순수 직접 공사 원가 vs 예상 도급 총사업비 비교 분석 ({masterBuildingUsage || "건축물"} · 연면적 {totalPyung.toLocaleString()}평)
                        </h4>
                        <p className="text-xs text-[#302B26] leading-relaxed font-medium mb-3.5">
                          위 내역서 합계(<strong className="text-[#1C1917]">{grandTotal.toLocaleString()}원</strong>)는 2026 표준품셈 기준의 <strong className="text-[#1C1917]">순수 직접 공사 원가(재료비+노무비+장비비+법정경비)</strong>입니다. 실제 시공사 도급 계약 시에는 일반관리비·시공 이윤 및 부대비용이 함께 반영됩니다.
                        </p>
                        
                        <div className="space-y-2 text-xs text-[#1C1917] font-medium bg-[#F7F4EC] rounded-xl p-3.5 border border-[#D8CFC0] tabular-nums">
                          <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                            <span>1. 순수 직접 공사비 합계 (공구손료·4대보험·VAT 포함):</span>
                            <span className="font-bold text-[#1C1917]">{grandTotal.toLocaleString()}원</span>
                          </div>
                          <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 text-[#302B26]">
                            <span>2. 예상 시공사 일반관리비·현장경비·이윤 (표준 약 18%):</span>
                            <span className="font-semibold text-[#1C1917]">{indirectMargin.toLocaleString()}원</span>
                          </div>
                          <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 text-[#302B26]">
                            <span>3. 부대비용 시트 합계 (설계·감리·인허가·제세공과금):</span>
                            <span className="font-semibold text-[#1C1917]">{softCostSubTotal.toLocaleString()}원</span>
                          </div>
                          <div className="h-px bg-[#D8CFC0] my-1.5" />
                          <div className="flex flex-col sm:flex-row sm:justify-between gap-1 text-xs font-bold text-[#FAF8F5] bg-[#5F574F] border border-[#6E655D] p-2.5 rounded-lg">
                            <span>예상 도급 실행 총사업비 (평당 약 {contractPerPyungMan.toLocaleString()}만 원):</span>
                            <span className="text-[#6EE7B7]">{estimatedContractTotal.toLocaleString()}원 (약 {contractEok}억 원)</span>
                          </div>
                        </div>
                        
                        <p className="text-[11px] text-[#302B26] leading-relaxed mt-3 font-medium">
                          * <strong className="text-[#1C1917]">안내:</strong> 본 내역서 금액과 시공사 도급 견적을 비교하실 때는 위 간접비(약 18%)와 부대비용을 포함한 <strong className="text-[#064E3B]">약 {contractEok}억 원</strong> 규모를 기준으로 검토하시면 오차를 줄일 수 있습니다.
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Action buttons row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                <button
                  type="button"
                  onClick={exportToExcel}
                  className="w-full min-h-[48px] py-3.5 bg-[#059669] hover:bg-[#047857] text-white font-extrabold rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2 text-xs border-none cursor-pointer"
                >
                  <FileDown size={16} /> 정식 엑셀 파일 다운로드 (.xlsx · 14시트)
                  <span className="rounded-md bg-white/20 px-1.5 py-0.5 text-[10px] font-extrabold">50,000원</span>
                </button>
                <button
                  type="button"
                  onClick={sendToVoiceBriefing}
                  className="w-full min-h-[48px] py-3.5 bg-[#D1FAE5] hover:bg-[#A7F3D0] text-[#064E3B] font-bold rounded-xl border border-[#059669]/40 transition-colors flex items-center justify-center gap-2 text-xs cursor-pointer"
                >
                  <Volume2 size={16} className="text-[#064E3B]" />
                  <span>AI 성우 견적 브리핑</span>
                </button>
              </div>

              {/* ==== 견적서 발급 · 상담 · 저장 · 등급 비교 ==== */}
              <div className="mt-4 rounded-2xl border border-[#D8CFC0] bg-[#E8E0D2] p-5 text-left">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-black text-[#1C1917]">🧾 견적서 발급 · 상담</h4>
                  <button type="button" onClick={() => { if (!checkCalcAllowed()) return; window.print(); }} className="min-h-[46px] px-4 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-extrabold border-none cursor-pointer shadow-sm">
                    🖨️ 견적서 인쇄 / PDF 저장
                  </button>
                </div>
                <p className="text-[11px] text-[#302B26] font-medium mt-2 leading-relaxed">
                  인쇄 대화상자에서 대상을 'PDF로 저장'으로 고르면 A4 견적서 PDF가 만들어집니다. 무료 체험 1회를 사용한 뒤에는 추가 맞춤 계산·조건 변경 재계산·A4 인쇄/PDF에 맞춤 계산 이용권(10,000원)이 필요합니다. 아래 공급자 정보는 이 기기에만 저장됩니다.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
                  <input type="text" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} placeholder="공급자 상호 (예: 스마트블루프린트)" className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] outline-none" />
                  <input type="text" value={supplierPhone} onChange={(e) => setSupplierPhone(e.target.value)} placeholder="공급자 연락처 (선택)" className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] outline-none" />
                  <input type="text" value={supplierAddress} onChange={(e) => setSupplierAddress(e.target.value)} placeholder="주소 (선택)" className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] outline-none" />
                  <input type="text" value={supplierBizNo} onChange={(e) => setSupplierBizNo(e.target.value)} placeholder="사업자등록번호 (선택)" className="w-full min-h-[42px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] outline-none" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
                  <a href="sms:010-2459-9811" className="min-h-[46px] rounded-xl bg-[#F7F4EC] hover:bg-[#EFE9DC] text-[#064E3B] border border-[#059669]/40 text-xs font-extrabold flex items-center justify-center gap-1.5 text-center px-2">
                    💬 오주소프트 문자 상담 · 1811-1992 / 010-2459-9811
                  </a>
                  {supplierPhone ? (
                    <a href={'tel:' + supplierPhone.replace(/[^0-9+]/g, '')} className="min-h-[46px] rounded-xl bg-[#F7F4EC] hover:bg-[#EFE9DC] text-[#064E3B] border border-[#D8CFC0] text-xs font-extrabold flex items-center justify-center gap-1.5">
                      📞 {supplierPhone}
                    </a>
                  ) : (
                    <span className="min-h-[46px] rounded-xl bg-[#F7F4EC] text-[#5F574F] border border-dashed border-[#D8CFC0] text-[11px] font-semibold flex items-center justify-center px-3 text-center">
                      연락처를 입력하면 전화 걸기 버튼이 생깁니다
                    </span>
                  )}
                </div>
              </div>


              {/* 인쇄 전용 A4 견적서 */}
              <style>{'@media print{html,body{height:auto !important;overflow:visible !important;background:#fff !important;margin:0 !important;padding:0 !important}body>*{display:none !important}#print-sheet{display:block !important;position:static !important;width:100% !important;max-width:100% !important;margin:0 !important;padding:0 !important;background:#fff !important;color:#111 !important;font-size:10pt !important;line-height:1.35 !important}#print-sheet *{visibility:visible !important;color:#111 !important;background:transparent !important}#print-sheet h1{font-size:16pt !important;margin:0 0 6px !important}#print-sheet table{width:100% !important;border-collapse:collapse !important;font-size:8.5pt !important;margin-top:6px !important}#print-sheet th{background:#EFEFEF !important;color:#111 !important;border:1px solid #8A8A8A !important;font-weight:700 !important;padding:2px 3px !important;text-align:left}#print-sheet td{border:1px solid #C4C4C4 !important;padding:2px 3px !important}#print-sheet thead{display:table-header-group}#print-sheet tr{page-break-inside:avoid}@page{size:A4 portrait;margin:12mm}}#print-sheet{display:none}'}</style>
              {createPortal(<div id="print-sheet" style={{ fontFamily: 'system-ui, sans-serif', color: '#111' }}>
                <div style={{ borderBottom: '2px solid #111', paddingBottom: 8, marginBottom: 10 }}>
                  <h1 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>{estimateTitle || '공사비 견적서'}</h1>
                  <table style={{ width: '100%', fontSize: 10, marginTop: 8, borderCollapse: 'collapse' }}>
                    <tbody>
                      <tr>
                        <th style={{ textAlign: 'left', width: '12%', padding: 2 }}>수신</th>
                        <td style={{ padding: 2 }}>{clientName || '-'}</td>
                        <th style={{ textAlign: 'left', width: '12%', padding: 2 }}>발급일자</th>
                        <td style={{ padding: 2 }}>{estimateDate}</td>
                      </tr>
                      <tr>
                        <th style={{ textAlign: 'left', padding: 2 }}>공급자</th>
                        <td style={{ padding: 2 }}>{supplierName || '-'}</td>
                        <th style={{ textAlign: 'left', padding: 2 }}>연락처</th>
                        <td style={{ padding: 2 }}>{supplierPhone || '-'}</td>
                      </tr>
                      <tr>
                        <th style={{ textAlign: 'left', padding: 2 }}>사업자번호</th>
                        <td style={{ padding: 2 }}>{supplierBizNo || '-'}</td>
                        <th style={{ textAlign: 'left', padding: 2 }}>주소</th>
                        <td style={{ padding: 2 }}>{supplierAddress || '-'}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 9 }}>
                  <thead>
                    <tr>
                      {['No', '공정', '품명', '규격', '수량', '단가', '금액'].map((h) => (
                        <th key={h} style={{ border: '1px solid #444', background: '#eee', padding: '3px 4px' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {estimateItems.map((it, idx) => (
                      <tr key={it.id}>
                        <td style={{ border: '1px solid #999', padding: '2px 4px', textAlign: 'center' }}>{idx + 1}</td>
                        <td style={{ border: '1px solid #999', padding: '2px 4px' }}>{it.category}</td>
                        <td style={{ border: '1px solid #999', padding: '2px 4px' }}>{it.name}</td>
                        <td style={{ border: '1px solid #999', padding: '2px 4px' }}>{it.spec}</td>
                        <td style={{ border: '1px solid #999', padding: '2px 4px', textAlign: 'right' }}>{it.quantity}</td>
                        <td style={{ border: '1px solid #999', padding: '2px 4px', textAlign: 'right' }}>{it.price.toLocaleString()}</td>
                        <td style={{ border: '1px solid #999', padding: '2px 4px', textAlign: 'right' }}>{(it.quantity * it.price).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10, marginTop: 10 }}>
                  <tbody>
                    <tr><th style={{ textAlign: 'left', padding: 3 }}>순수 공사비 (직접+노무+장비)</th><td style={{ textAlign: 'right', padding: 3 }}>{subTotal.toLocaleString()}원</td></tr>
                    <tr><th style={{ textAlign: 'left', padding: 3 }}>공구손료 (3%)</th><td style={{ textAlign: 'right', padding: 3 }}>{toolLossCost.toLocaleString()}원</td></tr>
                    <tr><th style={{ textAlign: 'left', padding: 3 }}>4대보험 (8.5%)</th><td style={{ textAlign: 'right', padding: 3 }}>{fourInsurances.toLocaleString()}원</td></tr>
                    <tr><th style={{ textAlign: 'left', padding: 3 }}>부가세 (10%)</th><td style={{ textAlign: 'right', padding: 3 }}>{vat.toLocaleString()}원</td></tr>
                    <tr><th style={{ textAlign: 'left', padding: 3 }}>부대비용</th><td style={{ textAlign: 'right', padding: 3 }}>{softCostSubTotal.toLocaleString()}원</td></tr>
                    <tr style={{ borderTop: '2px solid #111' }}><th style={{ textAlign: 'left', padding: 5, fontSize: 13 }}>총 사업비</th><td style={{ textAlign: 'right', padding: 5, fontSize: 13, fontWeight: 800 }}>{totalCombinedCost.toLocaleString()}원</td></tr>
                  </tbody>
                </table>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 24, fontSize: 11 }}>
                  <div>공급자 서명/인: {supplierName || '(인)'}</div>
                  <div>수신인 서명: ____________</div>
                </div>
                <p style={{ fontSize: 9, marginTop: 14, color: '#444', lineHeight: 1.5 }}>
                  {ESTIMATE_DISCLAIMER}
                </p>
              </div>, document.body)}

              {/* ==== 등급별 평당 단가 비교 ==== */}
              <div className="mt-3 rounded-2xl border border-[#D8CFC0] bg-[#F7F4EC] p-5 text-left">
                <h4 className="text-sm font-black text-[#1C1917]">📊 등급별 평당 단가 비교</h4>
                <p className="text-[11px] text-[#302B26] font-medium mt-1 leading-relaxed">
                  연면적 {Math.round(masterPyungArea * Math.max(1, masterFloorsAbove + masterFloorsBelow))}평 기준 예상치입니다. '기준 평당 단가'는 등급별 설계 기준값이며, 위 총 사업비(실시간 단가표 계산)와는 산출 기준이 다릅니다.
                </p>
                <div className="overflow-x-auto mt-3">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="text-[#302B26]">
                        <th className="text-left py-1.5 pr-2 font-bold">등급</th>
                        <th className="text-right px-2 font-bold">기준 평당 단가</th>
                        <th className="text-right px-2 font-bold">예상 총공사비</th>
                        <th className="text-right pl-2 font-bold">선택</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[['실속 보급형', 'economy', 700], ['일반 표준형', 'standard', 950], ['고급 특화형', 'premium', 1250], ['럭셔리 하이엔드', 'luxury', 1550]].map((row) => {
                        const label = row[0] as string;
                        const key = row[1] as string;
                        const unit = row[2] as number;
                        const tierPyeong = Math.max(1, masterPyungArea * Math.max(1, masterFloorsAbove + masterFloorsBelow));
                        const est = unit * 10000 * tierPyeong;
                        const active = costTier === key;
                        return (
                          <tr key={key} className={active ? 'bg-[#D1FAE5]' : ''}>
                            <td className="py-2 pr-2 font-bold text-[#1C1917]">{label}</td>
                            <td className="py-2 px-2 text-right tabular-nums text-[#302B26]">{unit.toLocaleString()}만원</td>
                            <td className="py-2 px-2 text-right tabular-nums font-bold text-[#064E3B]">{Math.round(est / 100000000 * 10) / 10}억원</td>
                            <td className="py-2 pl-2 text-right text-[#064E3B] font-bold">{active ? '선택됨' : ''}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* ==== 최근 견적 저장 ==== */}
              <div className="mt-3 rounded-2xl border border-[#D8CFC0] bg-[#E8E0D2] p-5 text-left">
                <h4 className="text-sm font-black text-[#1C1917]">💾 최근 견적 저장</h4>
                <p className="text-[11px] text-[#302B26] font-medium mt-1">이 기기에 최대 10건까지 저장됩니다. 이름을 붙여 저장하고, 목록에서 눌러 다시 불러올 수 있습니다.</p>
                <div className="flex flex-col sm:flex-row gap-2 mt-3">
                  <input type="text" value={quoteSaveName} onChange={(e) => setQuoteSaveName(e.target.value)} placeholder="견적 이름 (예: 3층 근생 신축)" className="flex-1 min-h-[44px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] outline-none" />
                  <button type="button" onClick={saveCurrentQuote} className="min-h-[44px] px-4 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-extrabold border-none cursor-pointer">현재 견적 저장</button>
                </div>
                {savedQuotes.length === 0 ? (
                  <p className="text-[11px] text-[#5F574F] mt-3">저장된 견적이 없습니다.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {savedQuotes.map((q: any) => (
                      <li key={q.id} className="flex items-center gap-2 bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl p-2.5">
                        <button type="button" onClick={() => loadQuote(q)} className="flex-1 text-left text-xs font-bold text-[#1C1917] cursor-pointer bg-transparent border-none">
                          {q.name}
                          <span className="block text-[10px] text-[#5F574F] font-medium mt-0.5">{q.savedAt} · {q.clientName || '수신인 미지정'} · {(q.total || 0).toLocaleString()}원</span>
                        </button>
                        <button type="button" onClick={() => deleteQuote(q.id)} className="text-[11px] font-bold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 cursor-pointer">삭제</button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* 참고용 · 면책 고지 (견적 결과 화면 하단) */}
              <div className="mt-3 rounded-2xl border border-[#D8CFC0] bg-[#EFE9DC] px-4 py-3 text-left">
                <p className="text-[11px] text-[#302B26] font-medium leading-relaxed break-keep">
                  {ESTIMATE_DISCLAIMER}
                </p>
              </div>

            </div>
            </div>
          </motion.div>
        )}

        {activeTab === 'youtube' && (
          <motion.div
            key="youtube-tab"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.25 }}
            className="w-full flex-1 flex flex-col max-w-4xl mx-auto text-left"
          >
            {/* Header Text */}
            <div className="mb-6 text-left px-1 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="flex-1">
                <h2 className="text-2xl md:text-3xl font-black text-[#1C1917] tracking-tight leading-snug">
                  유튜브 크리에이터 <span className="text-[#064E3B]">AI 자동화</span>
                </h2>
                <p className="text-[#302B26] text-xs font-medium mt-1.5 leading-relaxed">
                  자연어로 명령하여 유튜브 크리에이터 데이터(조회수, 댓글, 예상 수익 등)를 분석하고, 직접 수식을 작성하거나 행/열을 추가하며 시트를 스스로 완성하는 인텔리전트 AI 자동화 시스템입니다.
                </p>
              </div>
            </div>

            {/* 3D Design Linked Video Production Engine */}
            <div className="bg-[#E8E0D2] rounded-2xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 w-full mb-6 flex flex-col gap-3 text-left text-[#1C1917]">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#064E3B]">
                <Video size={14} className="text-[#064E3B]" /> 설계 결과 연동 3D 조감도 동영상 제작 엔진
              </div>
              <p className="text-[#302B26] text-xs font-medium leading-relaxed">
                현재 설계 및 역설계 완료된 건물의 3D 도면 데이터와 정밀 카메라 궤도 구도(Yaw: {orbitYaw}°, Pitch: {orbitPitch}°)를 직접 연동하여 3D 고정밀 조감도 동영상을 렌더링 제작합니다.
              </p>
              <button
                type="button"
                onClick={async () => {
                  setActiveTab('blueprint');
                  setTimeout(() => {
                    handleOrbitReRender();
                  }, 300);
                }}
                className="w-full min-h-[46px] py-3 bg-[#059669] hover:bg-[#047857] text-white text-xs font-extrabold rounded-xl shadow-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer border-none"
              >
                <Video size={14} fill="white" />
                <span>🎬 동영상 제작 (준비 중)</span>
              </button>
            </div>

            {/* 📊 AI 분석 및 자동화 정산 설명서 */}
            <div className="bg-[#E8E0D2] border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] rounded-2xl p-5 mb-6 text-left">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#1C1917] mb-2">
                <Info size={15} className="text-[#064E3B]" />
                <span>📊 성과 요약 문구 (예시 · 실제 채널 데이터 아님)</span>
              </div>
              <p className="text-xs font-medium text-[#302B26] leading-relaxed whitespace-pre-wrap">
                {creatorSheetSummary}
              </p>
            </div>

            {/* YouTube Creator Spreadsheet Table */}
            <div className="bg-[#E8E0D2] rounded-2xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 mb-6 text-left w-full overflow-hidden">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#1C1917] mb-3 flex-wrap">
                <span className="flex items-center gap-1.5">
                  <FileSpreadsheet size={15} className="text-[#064E3B]" />
                  유튜브 성과 기록 — 화면 예시 데이터 (실제 채널 연동 아님)
                </span>
                <button
                  type="button"
                  onClick={handleDownloadCreatorSheet}
                  className="min-h-[40px] px-3.5 py-2 bg-[#D1FAE5] hover:bg-[#A7F3D0] text-[#064E3B] border border-[#059669]/40 font-bold text-xs rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={13} className="text-[#064E3B]" />
                  <span>엑셀(CSV) 다운로드</span>
                </button>
              </div>
              <span className="md:hidden text-[11px] text-[#302B26] font-medium mb-2 block">
                ← 좌우로 스크롤하여 전체 지표를 확인하세요 →
              </span>

              <div className="overflow-x-auto rounded-xl border border-[#D8CFC0] bg-[#E8E0D2] w-full">
                <table className="w-full text-[11px] text-left border-collapse tabular-nums">
                  <thead>
                    <tr className="bg-[#6E655D] border-b border-[#A3988B] text-[#FAF8F5] font-bold">
                      <th className="p-3 border-r border-[#A3988B] text-center w-12">No.</th>
                      <th className="p-3 border-r border-[#A3988B] min-w-[180px]">동영상 제목 (Video Title)</th>
                      <th className="p-3 border-r border-[#A3988B] text-right">조회수 (Views)</th>
                      <th className="p-3 border-r border-[#A3988B] text-right">좋아요</th>
                      <th className="p-3 border-r border-[#A3988B] text-right">댓글 수</th>
                      <th className="p-3 border-r border-[#A3988B] text-center">참여율</th>
                      <th className="p-3 border-r border-[#A3988B] text-right">예상 수익</th>
                      <th className="p-3 border-r border-[#A3988B] text-right">광고 집행비</th>
                      <th className="p-3 text-center">ROI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D8CFC0]">
                    {creatorSheetData.map((row, idx) => {
                      const isAvgOrTotal = row.id === "avg" || row.id === "total" || String(row.id).toLowerCase().includes("avg") || String(row.id).toLowerCase().includes("total") || row.title === "평균" || row.title === "합계" || row.title?.includes("평균") || row.title?.includes("합계");
                      
                      const isLowViews = !isAvgOrTotal && typeof row.views === 'number' && row.views < 100000;
                      const isHighViews = !isAvgOrTotal && typeof row.views === 'number' && row.views >= 200000;

                      let rowBg = "hover:bg-[#EFE9DC]";
                      if (isAvgOrTotal) rowBg = "bg-[#FEF3C7] font-bold text-[#92400E]";
                      else if (row.highlight === "red" || isLowViews) rowBg = "bg-rose-100";
                      else if (row.highlight === "green" || isHighViews) rowBg = "bg-[#D1FAE5]";

                      return (
                        <tr key={idx} className={cn("transition-colors text-[#1C1917] font-medium", rowBg)}>
                          <td className="p-3 border-r border-[#D8CFC0] text-center text-[#302B26] font-mono">
                            {isAvgOrTotal ? "∑" : row.id || idx + 1}
                          </td>
                          <td className={cn("p-3 border-r border-[#D8CFC0] truncate max-w-[180px] text-[#1C1917]", isAvgOrTotal ? "font-bold text-[#92400E]" : "")}>
                            {row.title}
                          </td>
                          <td className="p-3 border-r border-[#D8CFC0] text-right font-mono text-[#1C1917]">
                            {typeof row.views === 'number' ? row.views.toLocaleString() : row.views}
                          </td>
                          <td className="p-3 border-r border-[#D8CFC0] text-right font-mono">
                            {typeof row.likes === 'number' ? row.likes.toLocaleString() : row.likes}
                          </td>
                          <td className="p-3 border-r border-[#D8CFC0] text-right font-mono">
                            {typeof row.comments === 'number' ? row.comments.toLocaleString() : row.comments}
                          </td>
                          <td className="p-3 border-r border-[#D8CFC0] text-center font-mono font-bold text-[#8A5A2B]">
                            {row.engagement}
                          </td>
                          <td className="p-3 border-r border-[#D8CFC0] text-right font-mono text-[#064E3B] font-bold">
                            {typeof row.earnings === 'number' ? `$${row.earnings.toLocaleString()}` : row.earnings}
                          </td>
                          <td className="p-3 border-r border-[#D8CFC0] text-right font-mono text-[#302B26]">
                            {row.adSpend !== undefined ? (typeof row.adSpend === 'number' ? `$${row.adSpend.toLocaleString()}` : row.adSpend) : "-"}
                          </td>
                          <td className="p-3 text-center font-mono font-bold text-[#92400E]">
                            {row.roi !== undefined ? row.roi : "-"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Natural Language Command Input Section */}
            <div className="bg-[#E8E0D2] rounded-2xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 w-full mb-6 flex flex-col gap-4 text-left">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#064E3B]">
                <Sparkles size={14} className="text-[#064E3B]" /> 유튜브 크리에이터 데이터 시트 AI 자동화 명령
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={creatorCommand}
                  onChange={(e) => setCreatorCommand(e.target.value)}
                  placeholder="예: 각 비디오의 수익률 ROI를 구하고, 최저 성과 영상을 강조해줘"
                  className="flex-1 min-h-[44px] bg-[#EFE9DC] border border-[#D8CFC0] rounded-xl px-4 py-2.5 text-xs font-medium text-[#1C1917] outline-none focus:border-[#059669] focus:bg-[#F7F4EC] transition-colors placeholder:text-[#302B26]"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreatorSheetCommand();
                  }}
                />
                <button
                  type="button"
                  onClick={handleCreatorSheetCommand}
                  disabled={isProcessingCreatorSheet || !creatorCommand.trim()}
                  className="min-h-[44px] px-5 py-2.5 bg-[#059669] hover:bg-[#047857] text-white text-xs font-extrabold rounded-xl shadow-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0 border border-[#059669] disabled:opacity-100 disabled:bg-[#E7E2D8] disabled:text-[#44403C] disabled:border-[#D8CFC0] disabled:shadow-none disabled:cursor-not-allowed"
                >
                  {isProcessingCreatorSheet ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles size={13} />
                  )}
                  {isProcessingCreatorSheet ? "분석 중" : "명령 실행"}
                </button>
              </div>

              {/* Quick Commands */}
              <div className="flex flex-wrap gap-2 mt-1">
                {[
                  { label: "📊 평균 및 합계 행 추가", cmd: "조회수, 좋아요, 댓글, 예상수익의 평균과 합계 행을 시트 맨 아래에 계산해서 각각 추가해줘" },
                  { label: "💸 광고 집행비 대비 ROI 계산", cmd: "각 영상에 광고 집행비를 임의로 지출하고, ROI(예상수익/광고집행비)를 계산해서 ROI 열을 채워줘" },
                  { label: "🔴 성과 저조 영상 강조", cmd: "조회수가 10만 미만인 성과 저조 영상을 찾아서 해당 행에 highlight를 'red'로 지정해줘" },
                  { label: "🟢 조회수 15만 이상 강조", cmd: "조회수가 15만 이상인 우수 성과 영상을 찾아서 해당 행에 highlight를 'green'로 지정해줘" },
                ].map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setCreatorCommand(item.cmd);
                    }}
                    className="min-h-[40px] px-3.5 py-2 bg-[#EFE9DC] hover:bg-[#D1FAE5] border border-[#D8CFC0] hover:border-[#059669] rounded-xl text-[11px] font-semibold text-[#1C1917] hover:text-[#064E3B] transition-colors cursor-pointer text-left"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Active YouTube Shorts & Video Creation Engine */}
            <div className="flex flex-col gap-6 mt-4">
              <div className="mb-2 text-left px-1 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div className="flex-1">
                  <h2 className="text-2xl md:text-3xl font-black text-[#1C1917] tracking-tight leading-snug">
                    유튜브 크리에이터 동영상 제작 <span className="text-[#064E3B]">Shorts</span>
                  </h2>
                  <p className="text-[#302B26] text-xs font-medium mt-1.5 leading-relaxed">
                    주제를 입력하면 기획안 작성부터 AI 성우 녹음, 고화질 이미지 매칭, 자막 합성까지 완제품 쇼츠 비디오가 자동 생성됩니다.
                  </p>
                </div>
                <a
                  href="https://play.google.com/store/apps/details?id=com.google.android.apps.youtube.producer"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-rose-700 hover:bg-rose-800 text-white font-extrabold text-xs rounded-xl shadow-sm transition-colors whitespace-nowrap shrink-0"
                >
                  <Video size={14} fill="white" />
                  <span>YT 바로가기</span>
                </a>
              </div>

              {/* Prompt Input Box */}
              <div className="bg-[#E8E0D2] rounded-2xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 w-full mb-2 flex flex-col gap-4">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#1C1917]">
                  <Sparkles size={14} className="text-[#064E3B]" /> 어떤 주제의 건축·시공 쇼츠를 만들까요?
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={ytTopic}
                    onChange={(e) => setYtTopic(e.target.value)}
                    placeholder="예: 전원주택 설계 시 공사비 아끼는 노하우"
                    className="flex-1 min-h-[44px] bg-[#EFE9DC] border border-[#D8CFC0] rounded-xl px-4 py-2.5 text-xs font-medium text-[#1C1917] outline-none focus:border-[#059669] focus:bg-[#F7F4EC] transition-colors placeholder:text-[#302B26]"
                  />
                  <button
                    type="button"
                    onClick={generateYouTubeAutomation}
                    disabled={isGeneratingYT || !ytTopic.trim()}
                    className="min-h-[46px] px-6 py-3 bg-[#059669] hover:bg-[#047857] text-white text-xs font-extrabold rounded-xl shadow-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0 border border-[#059669] disabled:opacity-100 disabled:bg-[#E7E2D8] disabled:text-[#44403C] disabled:border-[#D8CFC0] disabled:shadow-none disabled:cursor-not-allowed"
                  >
                    {isGeneratingYT ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles size={13} />
                    )}
                    {isGeneratingYT ? "제작 중" : "만들어줘!"}
                  </button>
                </div>

                {/* Sample Quick Prompts */}
                <div className="flex flex-wrap gap-2 mt-1">
                  {[
                    "전원주택 인테리어 조명 배치 팁",
                    "소형 단독주택 건축 시 주의사항",
                    "가장 저렴하고 따뜻한 친환경 단열재 종류",
                    "건축 시공비 20% 아끼는 표준 자재 선택 노하우"
                  ].map((sample, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setYtTopic(sample)}
                      className="min-h-[40px] px-3.5 py-2 bg-[#EFE9DC] hover:bg-[#D1FAE5] border border-[#D8CFC0] hover:border-[#059669] rounded-xl text-[11px] font-semibold text-[#1C1917] hover:text-[#064E3B] transition-colors cursor-pointer text-left"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>

            {/* Generating Loader state */}
            {isGeneratingYT && (
              <div className="bg-[#E8E0D2] rounded-2xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-8 w-full text-center flex flex-col items-center gap-4">
                <div className="relative flex items-center justify-center">
                  <div className="w-16 h-16 rounded-full border-4 border-[#D8CFC0] border-t-[#059669] animate-spin" />
                  <Sparkles className="absolute text-[#064E3B]" size={24} />
                </div>
                <div className="flex flex-col gap-1">
                  <h3 className="font-bold text-[#1C1917] text-sm">유튜브 쇼츠 자동화 제작 중...</h3>
                  <p className="text-xs text-[#064E3B] font-semibold min-h-[16px]">
                    {
                      [
                        "AI가 바이럴 대본 기획안을 작성하는 중...",
                        "유튜브 알고리즘용 고클릭 제목 및 태그 설계 중...",
                        "각 장면에 알맞은 고화질 연출 컷 매칭 중...",
                        "AI 성우가 나레이션 음성 립싱크를 녹음하는 중...",
                        "오디오 트랙 합치기 및 고성능 렌더러 연동 중..."
                      ][loadingStep]
                    }
                  </p>
                </div>
                <div className="w-full bg-[#EFE9DC] h-2 rounded-full overflow-hidden mt-2 border border-[#D8CFC0]">
                  <div 
                    className="bg-[#059669] h-full rounded-full transition-all duration-1000"
                    style={{ width: `${(loadingStep + 1) * 20}%` }}
                  />
                </div>
                <span className="text-[11px] text-[#302B26] font-medium">평균 소요 시간: 10초 ~ 15초</span>
              </div>
            )}

            {/* YouTube Automation Project Output */}
            {ytProject && !isGeneratingYT && (
              <div className="flex flex-col gap-6">
                
                {/* 1. Mobile Shorts Preview Simulator Card */}
                <div className="bg-[#E8E0D2] rounded-2xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 w-full flex flex-col items-center">
                  <div className="flex justify-between items-center w-full mb-4 px-1">
                    <div className="flex items-center gap-2">
                      <Video size={15} className="text-rose-800" />
                      <span className="text-xs font-bold text-[#1C1917]">실시간 9:16 쇼츠 시뮬레이터</span>
                    </div>
                    <div className="text-[11px] font-bold text-[#302B26] flex items-center gap-1 tabular-nums">
                      <Clock size={12} /> Scene {ytCurrentSceneIndex + 1} / {ytProject.scenes.length}
                    </div>
                  </div>

                  {/* 9:16 Shorts Video Simulator */}
                  <div className="w-full max-w-[280px] aspect-[9/16] bg-stone-900 rounded-[28px] overflow-hidden relative shadow-xl border-4 border-[#6E655D] flex flex-col select-none">
                    
                    {/* Recording Overlay */}
                    {isRecordingYT && (
                      <div className="absolute inset-0 bg-stone-950/90 backdrop-blur-md z-30 flex flex-col items-center justify-center p-5 text-center text-white">
                        <div className="relative flex items-center justify-center mb-4">
                          <div className="w-14 h-14 rounded-full border-4 border-white/25 border-t-[#10B981] animate-spin" />
                          <Video className="absolute text-[#10B981] animate-pulse" size={22} />
                        </div>
                        <span className="font-black text-xs uppercase tracking-wider text-[#10B981]">레코딩 중</span>
                        <span className="text-2xl font-black mt-1">{ytRecordProgress}%</span>
                        <p className="text-[9px] text-stone-300 font-bold mt-2 leading-normal">
                          브라우저 미디어 엔진이<br />쇼츠 고화질 비디오를 조립하고 있습니다. 잠시만 기다려주세요!
                        </p>
                      </div>
                    )}

                    {/* Background Visual Scene with transition */}
                    {ytProject.scenes[ytCurrentSceneIndex] && (
                      <img
                        src={ytProject.scenes[ytCurrentSceneIndex].imageUrl}
                        alt="Shorts Background"
                        className="absolute inset-0 w-full h-full object-cover brightness-[0.65] transition-all duration-700 ease-in-out scale-105"
                        referrerPolicy="no-referrer"
                      />
                    )}

                    {/* Left Top: Live Badge */}
                    <div className="absolute top-4 left-4 bg-red-600 text-white text-[9px] font-black px-2 py-0.5 rounded-md flex items-center gap-1 tracking-tight shadow-md">
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" /> LIVE PREVIEW
                    </div>

                    {/* Right Top: BGM Music Badge */}
                    <div className="absolute top-4 right-4 bg-black/40 backdrop-blur-md text-white text-[8px] font-bold px-2 py-1 rounded-full flex items-center gap-1 border border-white/10 shadow-md">
                      <Music size={9} className="animate-spin text-amber-300" /> Calm Ambient.mp3
                    </div>

                    {/* Floating Right Bar: YouTube Shorts Interaction Overlay (Like, Comment, etc) */}
                    <div className="absolute right-3 bottom-24 flex flex-col items-center gap-4 z-20 text-white pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]">
                      <div className="flex flex-col items-center">
                        <div className="w-10 h-10 rounded-full bg-black/30 backdrop-blur-sm flex items-center justify-center border border-white/10 hover:bg-black/50 transition-all">
                          <span className="text-base">❤️</span>
                        </div>
                        <span className="text-[9px] font-bold mt-1">12.4K</span>
                      </div>
                      <div className="flex flex-col items-center">
                        <div className="w-10 h-10 rounded-full bg-black/30 backdrop-blur-sm flex items-center justify-center border border-white/10 hover:bg-black/50 transition-all">
                          <span className="text-base">💬</span>
                        </div>
                        <span className="text-[9px] font-bold mt-1">356</span>
                      </div>
                      <div className="flex flex-col items-center">
                        <div className="w-10 h-10 rounded-full bg-black/30 backdrop-blur-sm flex items-center justify-center border border-white/10 hover:bg-black/50 transition-all">
                          <span className="text-base">➡️</span>
                        </div>
                        <span className="text-[9px] font-bold mt-1">공유</span>
                      </div>
                      <div className="flex flex-col items-center mt-1">
                        <div className="w-8 h-8 rounded-full bg-stone-800 border-2 border-white/60 overflow-hidden flex items-center justify-center animate-spin-slow">
                          {image ? (
                            <img src={image} alt="Channel avatar" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          ) : (
                            <Music size={14} className="text-stone-300" />
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Center Bottom: Bold Kinetic Captain Text (CapCut Style Subtitles) */}
                    {ytProject.scenes[ytCurrentSceneIndex] && (
                      <div className="absolute inset-x-3 bottom-14 text-center z-10 px-2 flex flex-col justify-center items-center pointer-events-none">
                        <motion.div
                          key={ytCurrentSceneIndex}
                          initial={{ scale: 0.9, opacity: 0 }}
                          animate={{ scale: 1.05, opacity: 1 }}
                          transition={{ type: "spring", stiffness: 200, damping: 15 }}
                          className="bg-amber-300 text-stone-950 font-[950] text-sm md:text-base px-3 py-1.5 rounded-xl border border-stone-950 shadow-lg tracking-tight leading-snug drop-shadow-md text-center inline-block"
                        >
                          {ytProject.scenes[ytCurrentSceneIndex].subtitles}
                        </motion.div>
                        <span className="text-[9px] text-white/85 font-black tracking-tight mt-1 bg-black/30 backdrop-blur-sm px-2 py-0.5 rounded">
                          🔊 AI 성우 더빙 음성 동기화 출력 중
                        </span>
                      </div>
                    )}

                    {/* Bottom: YouTube Creator Info Row */}
                    <div className="absolute bottom-3 left-4 right-16 text-left text-white z-10 pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] flex flex-col gap-1">
                      <div className="flex items-center gap-1.5">
                        <div className="w-6 h-6 rounded-full bg-[#059669] flex items-center justify-center text-[10px] font-black border border-white/20">
                          AI
                        </div>
                        <span className="text-[10px] font-black">@AI_설계_자동화</span>
                        <span className="bg-white text-stone-900 text-[8px] font-black px-1.5 py-0.5 rounded">구독</span>
                      </div>
                      <p className="text-[10px] font-bold truncate">
                        {ytProject.title}
                      </p>
                    </div>

                    {/* Visual Progress Bar on the bottom edge */}
                    <div className="absolute bottom-0 inset-x-0 h-1 bg-white/20 z-20">
                      <div 
                        className="bg-[#10B981] h-full transition-all duration-300"
                        style={{ width: `${((ytCurrentSceneIndex + 1) / ytProject.scenes.length) * 100}%` }}
                      />
                    </div>
                  </div>

                  {/* Simulator Control Panel */}
                  <div className="flex items-center gap-4 mt-6">
                    <button
                      type="button"
                      onClick={() => {
                        setYtCurrentSceneIndex(0);
                        setYtIsPlaying(false);
                      }}
                      className="w-11 h-11 min-h-[44px] bg-[#EFE9DC] hover:bg-[#D1FAE5] text-[#1C1917] hover:text-[#064E3B] rounded-full flex items-center justify-center border border-[#D8CFC0] transition-colors cursor-pointer disabled:opacity-100 disabled:bg-[#E7E2D8] disabled:text-[#44403C] disabled:border-[#D8CFC0] disabled:cursor-not-allowed"
                      title="처음으로"
                      disabled={isRecordingYT}
                    >
                      <RotateCcw size={16} />
                    </button>

                    <button
                      type="button"
                      onClick={() => setYtIsPlaying(!ytIsPlaying)}
                      className="w-14 h-14 bg-[#059669] hover:bg-[#047857] text-white rounded-full flex items-center justify-center shadow-md transition-colors cursor-pointer border border-[#059669] disabled:opacity-100 disabled:bg-[#E7E2D8] disabled:text-[#44403C] disabled:border-[#D8CFC0] disabled:shadow-none disabled:cursor-not-allowed"
                      disabled={isRecordingYT}
                    >
                      {ytIsPlaying ? <Pause size={20} className="fill-current" /> : <Play size={20} className="ml-1 fill-current" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (ytCurrentSceneIndex < ytProject.scenes.length - 1) {
                          setYtCurrentSceneIndex(prev => prev + 1);
                        } else {
                          setYtCurrentSceneIndex(0);
                        }
                      }}
                      className="w-11 h-11 min-h-[44px] bg-[#EFE9DC] hover:bg-[#D1FAE5] text-[#1C1917] hover:text-[#064E3B] rounded-full flex items-center justify-center border border-[#D8CFC0] transition-colors cursor-pointer disabled:opacity-100 disabled:bg-[#E7E2D8] disabled:text-[#44403C] disabled:border-[#D8CFC0] disabled:cursor-not-allowed"
                      title="다음 장면"
                      disabled={isRecordingYT}
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>

                  <div className="w-full mt-6 pt-5 border-t border-[#D8CFC0] flex flex-col gap-2">
                    <button type="button" onClick={() => { try { const txt = '제목: ' + (ytProject.title || '') + '\n설명: ' + (ytProject.description || '') + '\n태그: ' + ((ytProject.hashtags || []).join(' ')) + '\n장면: ' + (ytProject.scenes || []).map((s: any) => s.subtitles).join(' / '); navigator.clipboard.writeText(txt); } catch (e) { /* 복사 실패 무시 */ } }} className="w-full min-h-[48px] py-3.5 bg-[#D1FAE5] hover:bg-[#A7F3D0] text-[#064E3B] font-extrabold rounded-xl transition-colors flex items-center justify-center gap-2 text-xs border border-[#059669]/40 cursor-pointer">
                      <Copy size={16} />
                      <span>대본 · 스토리보드 복사</span>
                    </button>
                    <p className="text-[11px] text-[#302B26] font-medium text-center">
                      이 탭은 대본과 스토리보드를 만들어 주는 도구이며, 실제 영상 파일은 생성하지 않습니다.
                    </p>
                  </div>
                </div>

                {/* 2. YouTube Metadata Card (Title, Desc, Tags) */}
                <div className="bg-[#E8E0D2] rounded-2xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 w-full flex flex-col gap-4 text-left">
                  <div className="flex items-center gap-1.5 border-b border-[#D8CFC0] pb-3">
                    <Sparkles size={15} className="text-[#064E3B]" />
                    <h3 className="font-bold text-[#1C1917] text-xs">업로드용 메타데이터 (유튜브 알고리즘 최적화)</h3>
                  </div>

                  <div className="flex flex-col gap-1.5 text-xs">
                    <span className="font-semibold text-[#302B26] text-[11px]">클릭유도형 쇼츠 제목</span>
                    <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-xl p-3 font-bold text-[#1C1917]">
                      {ytProject.title}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5 text-xs">
                    <span className="font-semibold text-[#302B26] text-[11px]">설명글 구성원고</span>
                    <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-xl p-3 font-medium text-[#302B26] whitespace-pre-line leading-relaxed">
                      {ytProject.description}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5 text-xs">
                    <span className="font-semibold text-[#302B26] text-[11px]">알고리즘 추천 태그</span>
                    <div className="flex flex-wrap gap-1.5">
                      {ytProject.hashtags?.map((tag: string, idx: number) => (
                        <span key={idx} className="bg-[#D1FAE5] text-[#064E3B] border border-[#059669]/40 font-semibold px-2.5 py-1 rounded-lg text-[11px]">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 3. Storyboard Scenes Timeline */}
                <div className="bg-[#E8E0D2] rounded-2xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 w-full flex flex-col gap-4 text-left">
                  <div className="flex items-center gap-1.5 border-b border-[#D8CFC0] pb-3">
                    <Video size={15} className="text-[#064E3B]" />
                    <h3 className="font-bold text-[#1C1917] text-xs">스토리보드 타임라인 구성안 ({ytProject.scenes.length}개 장면)</h3>
                  </div>

                  <div className="flex flex-col gap-3">
                    {ytProject.scenes.map((scene: any, idx: number) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setYtCurrentSceneIndex(idx);
                          setYtIsPlaying(false);
                        }}
                        className={cn(
                          "w-full min-h-[76px] rounded-2xl border p-3 flex items-center gap-4 text-left transition-colors cursor-pointer",
                          ytCurrentSceneIndex === idx 
                            ? "border-[#059669] bg-[#D1FAE5] shadow-xs" 
                            : "border-[#D8CFC0] bg-[#EFE9DC] hover:bg-[#F7F4EC]"
                        )}
                      >
                        {/* Scene thumbnail */}
                        <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#F7F4EC] relative shrink-0 border border-[#D8CFC0]">
                          <img src={scene.imageUrl} alt={`장면 ${scene.sceneNumber}`} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                            <span className="text-[10px] font-bold text-white bg-black/60 px-1.5 py-0.5 rounded-md">
                              #{scene.sceneNumber}
                            </span>
                          </div>
                        </div>

                        {/* Script Details */}
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-center mb-1 gap-2">
                            <span className="text-[10px] font-semibold text-[#302B26]">자막 및 나레이션</span>
                            <span className="text-[10px] font-bold text-[#92400E] bg-[#FEF3C7] border border-[#F59E0B]/60 px-2 py-0.5 rounded-md shrink-0 tabular-nums">
                              {scene.duration}초 분량
                            </span>
                          </div>
                          <p className="font-bold text-[#1C1917] text-xs truncate">{scene.subtitles}</p>
                          <p className="font-medium text-[#302B26] text-[11px] truncate mt-0.5">🔊 {scene.narration}</p>
                          
                          {/* Search Keywords */}
                          <div className="flex items-center gap-1.5 mt-1.5">
                            <span className="text-[9px] font-semibold text-[#302B26]">비주얼 키워드:</span>
                            <span className="text-[9px] font-semibold text-[#064E3B] bg-[#D1FAE5] border border-[#059669]/40 px-1.5 py-0.5 rounded">
                              {scene.visualKeyword}
                            </span>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

              </div>
            )}
            </div>
          </motion.div>
        )}

        {activeTab === 'blueprint' && (
          <motion.div
            key="blueprint-tab"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.25 }}
            className="w-full flex-1 flex flex-col max-w-4xl mx-auto gap-6 text-[#1C1917]"
          >
            {/* Header / Intro */}
            <div className="bg-[#E8E0D2] rounded-2xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 sm:p-6 text-left">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#064E3B] mb-1">
                <Home size={14} className="text-[#064E3B]" /> 쌍방향 3D AI 도면 변환 및 설계 복원
              </div>
              <h2 className="text-xl font-black text-[#1C1917] tracking-tight">AI 도면 ➔ 3D 실물 변환기</h2>
              <p className="text-xs text-[#302B26] font-medium mt-1 leading-relaxed">
                평면도와 입면도를 업로드하여 3D 완성 건물을 미리 시각화하거나, 완성된 건물 사진에서 정밀 평면도와 입면도를 역설계하여 추출합니다.
              </p>
              
              {/* Mode Toggle */}
              <div className="grid grid-cols-1 sm:grid-cols-3 bg-[#EFE9DC] p-1.5 rounded-2xl mt-4 border border-[#D8CFC0] gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setBlueprintMode('blueprint-to-building');
                    setBlueprintError(null);
                  }}
                  className={cn(
                    "min-h-[44px] py-2.5 px-3 text-xs font-bold rounded-xl transition-colors cursor-pointer border",
                    blueprintMode === 'blueprint-to-building'
                      ? "bg-[#059669] text-white border-[#059669] shadow-xs"
                      : "text-[#302B26] hover:text-[#1C1917] hover:bg-[#F7F4EC] bg-transparent border-transparent"
                  )}
                >
                  📐 도면 ➔ 3D 실물
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBlueprintMode('building-to-blueprint');
                    setBlueprintError(null);
                  }}
                  className={cn(
                    "min-h-[44px] py-2.5 px-3 text-xs font-bold rounded-xl transition-colors cursor-pointer border",
                    blueprintMode === 'building-to-blueprint'
                      ? "bg-[#059669] text-white border-[#059669] shadow-xs"
                      : "text-[#302B26] hover:text-[#1C1917] hover:bg-[#F7F4EC] bg-transparent border-transparent"
                  )}
                >
                  🏢 실물 ➔ 도면 복원
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBlueprintMode('prompt-to-building');
                    setBlueprintError(null);
                  }}
                  className={cn(
                    "min-h-[44px] py-2.5 px-3 text-xs font-bold rounded-xl transition-colors cursor-pointer border",
                    blueprintMode === 'prompt-to-building'
                      ? "bg-[#059669] text-white border-[#059669] shadow-xs"
                      : "text-[#302B26] hover:text-[#1C1917] hover:bg-[#F7F4EC] bg-transparent border-transparent"
                  )}
                >
                  ✍️ AI 맞춤 설계 (텍스트)
                </button>
              </div>
            </div>

            {/* Main Interactive Form Card */}
            <div className="bg-[#E8E0D2] rounded-2xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 sm:p-6 text-left flex flex-col gap-5">
              {blueprintMode === 'prompt-to-building' ? (
                <div className="flex flex-col gap-4 animate-fade-in">
                  <div className="flex flex-col gap-1.5 text-xs">
                    <span className="font-bold text-[#064E3B] text-xs flex items-center gap-1.5">
                      <Sparkles size={13} className="text-[#064E3B]" /> 맞춤 건축 설계 요구사항 입력
                    </span>
                    <textarea
                      value={buildGenPrompt}
                      onChange={(e) => setBuildGenPrompt(e.target.value)}
                      onPaste={(e) => {
                        const items = e.clipboardData.items;
                        for (let i = 0; i < items.length; i++) {
                          if (items[i].type.indexOf("image") !== -1) {
                            const file = items[i].getAsFile();
                            if (file) {
                              const reader = new FileReader();
                              reader.onload = () => {
                                setBuildGenRefImage(reader.result as string);
                              };
                              reader.readAsDataURL(file);
                              e.preventDefault();
                            }
                          }
                        }
                      }}
                      rows={4}
                      placeholder="예: 대지 120평, 건축 바닥면적 45평 규모의 2층 모던 단독주택으로 설계하고, 거실 층고를 높인 전경과 평면도·입면도를 함께 생성해 주세요. (참고 이미지를 Ctrl+V로 바로 붙여넣을 수도 있습니다)"
                      className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl px-4 py-3 text-xs font-medium text-[#1C1917] placeholder-[#5F574F] outline-none resize-none leading-relaxed focus:border-[#059669] focus:bg-[#F7F4EC] focus:ring-1 focus:ring-[#059669]/20 transition-colors"
                    />

                    {/* Reference Design Image Attachment Box */}
                    <div className="mt-2 flex flex-col gap-2">
                      <span className="font-semibold text-[#1C1917] text-[11px] flex items-center gap-1.5">
                        <Camera size={12} className="text-[#064E3B]" /> 참고용 집/건물 디자인 사진 (선택 - 붙여넣기 및 즉석 촬영)
                      </span>
                      
                      {buildGenRefImage ? (
                        <div className="relative border border-[#D8CFC0] rounded-2xl p-3 bg-[#EFE9DC] flex items-center gap-3 animate-fade-in">
                          <img 
                            src={buildGenRefImage} 
                            className="w-24 aspect-video object-cover rounded-xl border border-[#D8CFC0] shadow-xs" 
                            alt="Reference house design" 
                          />
                          <div className="flex flex-col gap-1 text-left flex-1">
                            <span className="text-xs font-bold text-[#1C1917]">대입된 디자인 참고 사진</span>
                            <span className="text-[11px] font-medium text-[#302B26]">AI 맞춤설계 진행 시 이 이미지의 전반적인 건축 스타일, 형태, 외장 소재, 지붕 형태를 정밀 복원하여 반영합니다.</span>
                            <button
                              type="button"
                              onClick={() => setBuildGenRefImage(null)}
                              className="text-[11px] text-rose-800 font-bold hover:text-rose-900 bg-transparent border-none cursor-pointer text-left mt-1 underline"
                            >
                              사진 삭제하기
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {/* File Upload Option */}
                          <div className="relative min-h-[52px] border border-dashed border-[#A3988B] hover:border-[#059669] hover:bg-[#D1FAE5]/60 transition-colors rounded-2xl p-3.5 flex items-center justify-center bg-[#EFE9DC] cursor-pointer text-center">
                            <input
                              type="file"
                              accept="image/*"
                              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  const reader = new FileReader();
                                  reader.onload = () => setBuildGenRefImage(reader.result as string);
                                  reader.readAsDataURL(file);
                                }
                              }}
                            />
                            <div className="flex items-center gap-2.5">
                              <Upload className="text-[#064E3B] shrink-0" size={15} />
                              <div className="text-left">
                                <p className="text-xs text-[#1C1917] font-bold">디자인 사진 파일 첨부</p>
                                <p className="text-[10px] text-[#302B26]">클릭하여 참고 이미지 파일 선택</p>
                              </div>
                            </div>
                          </div>

                          {/* Live Camera Option */}
                          <button
                            type="button"
                            onClick={() => setIsCameraOpen(true)}
                            className="min-h-[52px] border border-dashed border-[#A3988B] hover:border-[#059669] hover:bg-[#D1FAE5]/60 transition-colors rounded-2xl p-3.5 flex items-center justify-center bg-[#EFE9DC] cursor-pointer text-center"
                          >
                            <div className="flex items-center gap-2.5">
                              <Camera className="text-[#064E3B] shrink-0" size={15} />
                              <div className="text-left">
                                <p className="text-xs text-[#1C1917] font-bold">즉석에서 카메라 촬영</p>
                                <p className="text-[10px] text-[#302B26]">PC/모바일 카메라로 바로 대입</p>
                              </div>
                            </div>
                          </button>
                        </div>
                      )}

                      {/* Live Camera Streaming Dashboard */}
                      {isCameraOpen && (
                        <div className="mt-2 border border-[#D8CFC0] bg-[#EFE9DC] rounded-2xl overflow-hidden p-3 flex flex-col gap-3 relative animate-fade-in shadow-sm">
                          <video 
                            ref={buildGenVideoRef} 
                            autoPlay 
                            playsInline 
                            className="w-full aspect-video rounded-xl bg-stone-900 object-cover"
                          />
                          <div className="flex flex-col sm:flex-row gap-2 justify-center">
                            <button
                              type="button"
                              onClick={captureBuildGenPhoto}
                              className="min-h-[44px] px-4 py-2 bg-[#059669] hover:bg-[#047857] text-white font-extrabold text-xs rounded-xl border-none cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
                            >
                              <Camera size={13} className="text-white" /> 사진 촬영 및 대입
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsCameraOpen(false)}
                              className="min-h-[44px] px-4 py-2 bg-[#F7F4EC] hover:bg-[#E8E0D2] text-[#1C1917] font-bold text-xs rounded-xl border border-[#D8CFC0] cursor-pointer"
                            >
                              촬영 취소
                            </button>
                          </div>
                          <span className="absolute top-5 right-5 text-[9px] bg-red-600 text-white font-bold px-2 py-0.5 rounded-md">
                            LIVE CAMERA
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-start gap-2 mt-2 bg-[#D1FAE5] p-3.5 rounded-xl border border-[#059669]/40">
                      <div className="w-1.5 h-1.5 rounded-full bg-[#064E3B] shrink-0 mt-1.5" />
                      <span className="text-[11px] text-[#064E3B] font-medium leading-relaxed">
                        Tip: 대지 면적(평), 바닥 면적(평), 원하는 층수, 마감 느낌 등을 명시하고 디자인 참고 이미지를 첨부하면, 해당 디자인 양식에 맞춘 3D 전경 및 2D 정밀 도면이 일괄 생성됩니다.
                      </span>
                    </div>
                  </div>
                </div>
              ) : blueprintMode === 'blueprint-to-building' ? (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Floor Plan Upload Dropzone */}
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[11px] font-bold text-[#1C1917] flex items-center gap-1.5">
                        <Layers size={12} className="text-[#064E3B]" /> 평면도 업로드 (필수)
                      </span>
                      <div className="relative border-2 border-dashed border-[#A3988B] hover:border-[#059669] hover:bg-[#D1FAE5]/60 transition-colors rounded-2xl p-4 flex flex-col items-center justify-center min-h-[140px] text-center bg-[#EFE9DC] cursor-pointer">
                        <input
                          type="file"
                          accept="image/*"
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              const reader = new FileReader();
                              reader.onload = () => setBlueprintFloorPlan(reader.result as string);
                              reader.readAsDataURL(file);
                            }
                          }}
                        />
                        {blueprintFloorPlan ? (
                          <div className="w-full h-full flex flex-col items-center justify-center relative">
                            <img src={blueprintFloorPlan} alt="업로드된 평면도" className="max-h-[100px] object-contain rounded-lg shadow-xs" />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setBlueprintFloorPlan(null);
                              }}
                              className="absolute top-0 right-0 bg-rose-700 hover:bg-rose-800 text-white px-2.5 py-1 min-h-[32px] rounded-lg text-[10px] font-bold border-none cursor-pointer"
                            >
                              삭제
                            </button>
                          </div>
                        ) : (
                          <>
                            <Upload className="text-[#064E3B] mb-1.5" size={20} />
                            <span className="text-xs text-[#1C1917] font-bold">평면도 파일 선택</span>
                            <span className="text-[10px] text-[#302B26] mt-1">드래그하거나 탭하여 업로드</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Elevation Upload Dropzone */}
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[11px] font-bold text-[#1C1917] flex items-center gap-1.5">
                        <FileImage size={12} className="text-[#064E3B]" /> 입면도 업로드 (선택)
                      </span>
                      <div className="relative border-2 border-dashed border-[#A3988B] hover:border-[#059669] hover:bg-[#D1FAE5]/60 transition-colors rounded-2xl p-4 flex flex-col items-center justify-center min-h-[140px] text-center bg-[#EFE9DC] cursor-pointer">
                        <input
                          type="file"
                          accept="image/*"
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              const reader = new FileReader();
                              reader.onload = () => setBlueprintElevation(reader.result as string);
                              reader.readAsDataURL(file);
                            }
                          }}
                        />
                        {blueprintElevation ? (
                          <div className="w-full h-full flex flex-col items-center justify-center relative">
                            <img src={blueprintElevation} alt="업로드된 입면도" className="max-h-[100px] object-contain rounded-lg shadow-xs" />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setBlueprintElevation(null);
                              }}
                              className="absolute top-0 right-0 bg-rose-700 hover:bg-rose-800 text-white px-2.5 py-1 min-h-[32px] rounded-lg text-[10px] font-bold border-none cursor-pointer"
                            >
                              삭제
                            </button>
                          </div>
                        ) : (
                          <>
                            <Upload className="text-[#064E3B] mb-1.5" size={20} />
                            <span className="text-xs text-[#1C1917] font-bold">입면도 파일 선택</span>
                            <span className="text-[10px] text-[#302B26] mt-1">도면 해석 정밀도 향상</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Architecture Style Preferences */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1.5 text-xs">
                      <span className="font-bold text-[#1C1917] text-[11px]">건축 스타일 선택</span>
                      <select
                        value={blueprintStyle}
                        onChange={(e) => setBlueprintStyle(e.target.value)}
                        className="min-h-[44px] bg-[#EFE9DC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] outline-none focus:border-[#059669] focus:bg-[#F7F4EC]"
                      >
                        <option value="modern" className="bg-[#EFE9DC] text-[#1C1917]">모던 미니멀리즘 (콘크리트 & 유리)</option>
                        <option value="nordic" className="bg-[#EFE9DC] text-[#1C1917]">북유럽 내추럴 (우드 & 파스텔)</option>
                        <option value="traditional" className="bg-[#EFE9DC] text-[#1C1917]">전통 한옥 양식 (한식 기와 & 목구조)</option>
                        <option value="provence" className="bg-[#EFE9DC] text-[#1C1917]">프로방스 유럽 스타일 (따뜻한 벽돌 & 점토기와)</option>
                        <option value="industrial" className="bg-[#EFE9DC] text-[#1C1917]">인더스트리얼 모던 (철재 & 노출 벽돌)</option>
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5 text-xs">
                      <span className="font-bold text-[#1C1917] text-[11px]">마감재 및 외경 정보</span>
                      <input
                        type="text"
                        value={blueprintMaterials}
                        onChange={(e) => setBlueprintMaterials(e.target.value)}
                        placeholder="예: 백색 스타코외벽, 검은색 섀시, 세라믹 사이딩"
                        className="min-h-[44px] bg-[#EFE9DC] border border-[#D8CFC0] rounded-xl px-3 py-2 text-xs font-semibold text-[#1C1917] outline-none focus:border-[#059669] focus:bg-[#F7F4EC] placeholder:text-[#302B26]"
                      />
                    </div>
                  </div>
                </>
              ) : (
                /* Completed Building upload to extract Blueprint */
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-bold text-[#1C1917] flex items-center gap-1.5">
                    <Home size={12} className="text-[#064E3B]" /> 완성된 건물 전경 이미지 업로드 (필수)
                  </span>
                  <div className="relative border-2 border-dashed border-[#A3988B] hover:border-[#059669] hover:bg-[#D1FAE5]/60 transition-colors rounded-2xl p-6 flex flex-col items-center justify-center min-h-[160px] text-center bg-[#EFE9DC] cursor-pointer">
                    <input
                      type="file"
                      accept="image/*"
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onload = () => setBlueprintBuilding(reader.result as string);
                          reader.readAsDataURL(file);
                        }
                      }}
                    />
                    {blueprintBuilding ? (
                      <div className="w-full h-full flex flex-col items-center justify-center relative">
                        <img src={blueprintBuilding} alt="완성 건물 전경" className="max-h-[120px] object-contain rounded-lg shadow-xs" />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setBlueprintBuilding(null);
                          }}
                          className="absolute top-0 right-0 bg-rose-700 hover:bg-rose-800 text-white px-2.5 py-1 min-h-[32px] rounded-lg text-[10px] font-bold border-none cursor-pointer"
                        >
                          삭제
                        </button>
                      </div>
                    ) : (
                      <>
                        <Upload className="text-[#064E3B] mb-2" size={24} />
                        <span className="text-xs text-[#1C1917] font-bold">완성된 건물 전경 선택</span>
                        <span className="text-[10px] text-[#302B26] mt-1">고화질 투시도 이미지 추천</span>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Primary CTA Button */}
              {blueprintMode === 'prompt-to-building' ? (
                <button
                  type="button"
                  onClick={generateAIBuildingPlan}
                  disabled={isGeneratingBuildPlan}
                  className="w-full min-h-[48px] py-3.5 bg-[#059669] hover:bg-[#047857] text-white font-extrabold rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2 text-sm border border-[#059669] cursor-pointer disabled:opacity-100 disabled:bg-[#E7E2D8] disabled:text-[#44403C] disabled:border-[#D8CFC0] disabled:shadow-none disabled:cursor-not-allowed"
                >
                  {isGeneratingBuildPlan ? (
                    <>
                      <Loader2 className="animate-spin" size={18} />
                      <span>AI가 건물 구조 연산 및 2D/3D 일괄 렌더링 중... (15초 소요)</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={16} />
                      <span>AI 일체형 맞춤 설계 & 전경/도면 생성하기</span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={convertBlueprint}
                  disabled={isConvertingBlueprint}
                  className="w-full min-h-[48px] py-3.5 bg-[#059669] hover:bg-[#047857] text-white font-extrabold rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2 text-sm border border-[#059669] cursor-pointer disabled:opacity-100 disabled:bg-[#E7E2D8] disabled:text-[#44403C] disabled:border-[#D8CFC0] disabled:shadow-none disabled:cursor-not-allowed"
                >
                  {isConvertingBlueprint ? (
                    <>
                      <Loader2 className="animate-spin" size={18} />
                      <span>AI가 도면 및 입체 물리 모델 분석하는 중... (15초 소요)</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={16} />
                      <span>{blueprintMode === 'blueprint-to-building' ? "3D 완공 실물 가상 렌더링하기" : "도면 및 정밀 입면도 복원하기"}</span>
                    </>
                  )}
                </button>
              )}

              {/* 외부 AI 전송 안내 */}
              <p className="text-[10px] leading-relaxed text-[#5F574F] font-medium text-center break-keep px-1">
                ※ 3D 건축 이미지 생성 시 입력하신 설계 요청 문구는 외부 AI 서비스(Google Gemini · Cloudflare Workers AI)로 전송·처리됩니다.
              </p>
            </div>

            {/* Error Container */}
            {blueprintError && (
              <div className="bg-rose-100 border border-rose-400 text-rose-900 p-5 rounded-2xl text-xs font-semibold text-left whitespace-pre-line leading-relaxed shadow-xs">
                <div className="font-extrabold text-[13px] mb-2 text-rose-900 flex items-center gap-1.5">
                  🚨 AI 서비스 알림
                </div>
                {blueprintError}
              </div>
            )}

            {/* Results Container */}
            {(blueprintResultBuilding || blueprintResultFloorPlan || blueprintResultElevation || buildGenBuildingImg || buildGenFloorPlanImg || buildGenElevationImg) && (
              <div className="bg-[#E8E0D2] rounded-2xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 md:p-6 text-left flex flex-col gap-6 animate-fade-in text-[#1C1917]">
                <div className="flex justify-between items-center border-b border-[#D8CFC0] pb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-[#064E3B]" />
                    <span className="text-sm font-bold text-[#1C1917]">AI 정밀 맞춤 설계 및 역설계 결과</span>
                  </div>
                </div>

                {/* Case 3: Prompt to Building custom rendering and CAD generation */}
                {blueprintMode === 'prompt-to-building' && buildGenSpecs && (
                  <div className="flex flex-col gap-5">
                    {/* Derived Specs Breakdown */}
                    <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-4 flex flex-col gap-4 text-xs text-[#1C1917] tabular-nums">
                      <div>
                        <span className="font-bold text-[#064E3B] text-[11px] tracking-wider uppercase block mb-1">AI 추출 핵심 건축 정보</span>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 font-bold mt-2">
                          <div className="bg-[#F7F4EC] p-3 rounded-xl border border-[#D8CFC0]">
                            <span className="text-[10px] text-[#302B26] block mb-0.5 font-medium">건물 용도</span>
                            <span className="text-[#1C1917] font-bold">{buildGenSpecs.buildingType}</span>
                          </div>
                          <div className="bg-[#F7F4EC] p-3 rounded-xl border border-[#D8CFC0]">
                            <span className="text-[10px] text-[#302B26] block mb-0.5 font-medium">대지 면적</span>
                            <span className="text-[#1C1917] font-bold">{buildGenSpecs.siteAreaPyeong}평 <span className="text-[10px] text-[#302B26] font-medium">({Math.round(buildGenSpecs.siteAreaSqm)}㎡)</span></span>
                          </div>
                          <div className="bg-[#F7F4EC] p-3 rounded-xl border border-[#D8CFC0]">
                            <span className="text-[10px] text-[#302B26] block mb-0.5 font-medium">건축 바닥면적</span>
                            <span className="text-[#1C1917] font-bold">{buildGenSpecs.footprintAreaPyeong}평 <span className="text-[10px] text-[#302B26] font-medium">({Math.round(buildGenSpecs.footprintAreaSqm)}㎡)</span></span>
                          </div>
                          <div className="bg-[#F7F4EC] p-3 rounded-xl border border-[#D8CFC0]">
                            <span className="text-[10px] text-[#302B26] block mb-0.5 font-medium">지상 층수</span>
                            <span className="text-[#064E3B] font-bold">{buildGenSpecs.floors}층</span>
                          </div>
                        </div>
                      </div>

                      {/* Coverage and Floor-Area Ratio indicators */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-1">
                        <div className="bg-[#F7F4EC] p-3 rounded-xl border border-[#D8CFC0] flex flex-col gap-1.5">
                          <div className="flex justify-between items-center text-[11px] font-bold">
                            <span className="text-[#302B26]">건폐율 참고 검토 (BCR)</span>
                            <span className="text-[#064E3B] font-bold">{( (buildGenSpecs.footprintAreaPyeong / buildGenSpecs.siteAreaPyeong) * 100 ).toFixed(1)}%</span>
                          </div>
                          <div className="w-full bg-[#E8E0D2] h-2 rounded-full overflow-hidden border border-[#D8CFC0]">
                            <div 
                              className="bg-[#059669] h-full rounded-full" 
                              style={{ width: `${Math.min(((buildGenSpecs.footprintAreaPyeong / buildGenSpecs.siteAreaPyeong) * 100), 100)}%` }}
                            />
                          </div>
                        </div>

                        <div className="bg-[#F7F4EC] p-3 rounded-xl border border-[#D8CFC0] flex flex-col gap-1.5">
                          <div className="flex justify-between items-center text-[11px] font-bold">
                            <span className="text-[#302B26]">용적률 참고 검토 (FAR)</span>
                            <span className="text-[#8A5A2B] font-bold">{( ((buildGenSpecs.footprintAreaPyeong * buildGenSpecs.floors) / buildGenSpecs.siteAreaPyeong) * 100 ).toFixed(1)}%</span>
                          </div>
                          <div className="w-full bg-[#E8E0D2] h-2 rounded-full overflow-hidden border border-[#D8CFC0]">
                            <div 
                              className="bg-[#A9764A] h-full rounded-full" 
                              style={{ width: `${Math.min((((buildGenSpecs.footprintAreaPyeong * buildGenSpecs.floors) / buildGenSpecs.siteAreaPyeong) * 100) / 10, 100)}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Design summary */}
                      <div className="border-t border-[#D8CFC0] pt-3 flex flex-col gap-1">
                        <span className="font-bold text-[#064E3B] text-[11px] tracking-wider">설계 참고 체크리스트 (법적 효력 없음)</span>
                        <p className="font-medium text-[#1C1917] leading-relaxed whitespace-pre-line">{buildGenSpecs.explanation}</p>
                      </div>

                      {/* Synchronize to Estimator button */}
                      <button
                        type="button"
                        onClick={() => {
                          syncSpecsToEstimator(buildGenSpecs, true);
                        }}
                        className="w-full min-h-[46px] mt-2 py-3 px-4 bg-[#059669] hover:bg-[#047857] text-white font-extrabold rounded-xl border-none cursor-pointer text-xs flex items-center justify-center gap-2 shadow-sm transition-colors"
                      >
                        <Sparkles size={15} className="text-white shrink-0" />
                        <span>📊 계산된 {buildGenSpecs?.floors || 2}층 건물 규격을 공사비 견적서에 자동 동기화 & 바로 확인하기</span>
                        <ChevronRight size={15} className="text-white shrink-0" />
                      </button>
                    </div>

                    {/* Side-by-side Visuals */}
                    <div className="flex flex-col gap-4">
                      {buildGenBuildingImg && (
                        <div className="flex flex-col gap-2">
                          <span className="text-[11px] font-bold text-[#1C1917] flex items-center gap-1">
                            🏢 1. AI 가상 3D 건물전경 조감도 (Building Render - CAD 3D Orbit)
                          </span>
                          
                          {/* 3D Viewport with CSS Perspective Rotation */}
                          <div className="rounded-2xl overflow-hidden border border-[#D8CFC0] bg-[#EFE9DC] relative group p-4 flex items-center justify-center min-h-[220px] md:min-h-[340px]">
                            <img 
                              src={buildGenBuildingImg} 
                              alt="AI 3D 건물 전경"
                              className="w-full aspect-video object-cover rounded-xl transition-all shadow-lg" 
                              style={{
                                transform: `perspective(1000px) rotateY(${orbitYaw}deg) rotateX(${orbitPitch}deg) scale(0.97)`,
                                transition: 'transform 0.1s ease-out, box-shadow 0.1s ease-out',
                                boxShadow: `${-orbitYaw * 0.15}px ${orbitPitch * 0.15}px 30px rgba(15,23,42,0.18)`
                              }}
                              referrerPolicy="no-referrer" 
                            />
                            
                            {/* Overlay Controls */}
                            <div className="absolute top-3 left-3 bg-[#5F574F]/95 backdrop-blur-md px-2.5 py-1 text-[#FAF8F5] text-[9px] font-bold rounded-md border border-[#6E655D] flex items-center gap-1.5 tabular-nums shadow-xs">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#6EE7B7]" />
                              3D VIEWPORT • YAW: {orbitYaw}° / PITCH: {orbitPitch}°
                            </div>

                            <a
                              href={buildGenBuildingImg}
                              download={`generated-exterior-${Date.now()}.png`}
                              className="absolute bottom-3 right-3 px-3 py-1.5 min-h-[36px] bg-[#D1FAE5]/95 hover:bg-[#A7F3D0] text-[#064E3B] text-[10px] font-bold rounded-lg border border-[#059669]/50 flex items-center gap-1 shadow-sm transition-colors cursor-pointer"
                            >
                              <Download size={11} /> 다운로드
                            </a>
                          </div>

                          {/* CAD 3D Orbit Control panel */}
                          <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-4 flex flex-col gap-4 text-left text-[#1C1917]">
                            <div className="flex items-center justify-between border-b border-[#D8CFC0] pb-2 flex-wrap gap-2">
                              <div className="flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-[#064E3B]" />
                                <span className="text-xs font-bold text-[#1C1917]">CAD 3D 대화형 카메라 컨트롤러 (Space Orbit)</span>
                              </div>
                              <span className="text-[10px] bg-[#5F574F] text-[#6EE7B7] font-bold px-2.5 py-0.5 rounded-md border border-[#6E655D] tabular-nums">
                                Yaw: {orbitYaw}° / Pitch: {orbitPitch}°
                              </span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                              {/* Compass Joystick */}
                              <div className="md:col-span-4 flex flex-col items-center gap-1">
                                <span className="text-[10px] font-semibold text-[#302B26] mb-1">상하좌우 궤도 조이스틱</span>
                                <div className="relative w-28 h-28 rounded-full bg-[#F7F4EC] border-2 border-[#A3988B] shadow-sm flex items-center justify-center">
                                  {/* Pitch UP button */}
                                  <button 
                                    type="button"
                                    onClick={() => setOrbitPitch(p => Math.min(p + 5, 45))}
                                    className="absolute top-1 left-1/2 -translate-x-1/2 w-7 h-7 bg-[#EFE9DC] hover:bg-[#D1FAE5] border border-[#A3988B] hover:border-[#059669] text-[#1C1917] hover:text-[#064E3B] font-bold rounded-full flex items-center justify-center shadow-xs text-xs cursor-pointer transition-colors"
                                    title="상단으로 회전 (Pitch UP)"
                                  >
                                    ▲
                                  </button>

                                  {/* Yaw LEFT button */}
                                  <button 
                                    type="button"
                                    onClick={() => setOrbitYaw(y => y - 15)}
                                    className="absolute left-1 top-1/2 -translate-y-1/2 w-7 h-7 bg-[#EFE9DC] hover:bg-[#D1FAE5] border border-[#A3988B] hover:border-[#059669] text-[#1C1917] hover:text-[#064E3B] font-bold rounded-full flex items-center justify-center shadow-xs text-xs cursor-pointer transition-colors"
                                    title="왼쪽으로 회전 (Yaw LEFT)"
                                  >
                                    ◀
                                  </button>

                                  {/* Yaw RIGHT button */}
                                  <button 
                                    type="button"
                                    onClick={() => setOrbitYaw(y => y + 15)}
                                    className="absolute right-1 top-1/2 -translate-y-1/2 w-7 h-7 bg-[#EFE9DC] hover:bg-[#D1FAE5] border border-[#A3988B] hover:border-[#059669] text-[#1C1917] hover:text-[#064E3B] font-bold rounded-full flex items-center justify-center shadow-xs text-xs cursor-pointer transition-colors"
                                    title="오른쪽으로 회전 (Yaw RIGHT)"
                                  >
                                    ▶
                                  </button>

                                  {/* Pitch DOWN button */}
                                  <button 
                                    type="button"
                                    onClick={() => setOrbitPitch(p => Math.max(p - 5, -15))}
                                    className="absolute bottom-1 left-1/2 -translate-x-1/2 w-7 h-7 bg-[#EFE9DC] hover:bg-[#D1FAE5] border border-[#A3988B] hover:border-[#059669] text-[#1C1917] hover:text-[#064E3B] font-bold rounded-full flex items-center justify-center shadow-xs text-xs cursor-pointer transition-colors"
                                    title="하단으로 회전 (Pitch DOWN)"
                                  >
                                    ▼
                                  </button>

                                  {/* Reset button inside */}
                                  <button 
                                    type="button"
                                    onClick={() => { setOrbitYaw(0); setOrbitPitch(0); }}
                                    className="w-10 h-10 bg-[#D1FAE5] hover:bg-[#A7F3D0] text-[#064E3B] font-bold rounded-full flex items-center justify-center shadow-xs border border-[#059669]/50 text-[10px] cursor-pointer transition-colors"
                                    title="초기화"
                                  >
                                    정면
                                  </button>
                                </div>
                              </div>

                              {/* Adjust Sliders */}
                              <div className="md:col-span-8 flex flex-col gap-3">
                                {/* Yaw slider */}
                                <div className="flex flex-col gap-1">
                                  <div className="flex justify-between items-center text-[11px]">
                                    <span className="font-semibold text-[#1C1917]">좌우 회전각 (Horizontal Orbit)</span>
                                    <span className="font-bold text-[#064E3B] tabular-nums">
                                      {orbitYaw === 0 ? "정면 (0°)" : orbitYaw === 90 ? "우측면 (90°)" : orbitYaw === -90 ? "좌측면 (-90°)" : orbitYaw === 180 || orbitYaw === -180 ? "배면 (180°)" : `${orbitYaw}°`}
                                    </span>
                                  </div>
                                  <input 
                                    type="range" 
                                    min="-180" 
                                    max="180" 
                                    step="5" 
                                    value={orbitYaw} 
                                    onChange={(e) => setOrbitYaw(parseInt(e.target.value))}
                                    className="w-full h-1.5 bg-[#D8CFC0] rounded-lg appearance-none cursor-pointer accent-[#059669]"
                                  />
                                  <div className="flex justify-between text-[9px] text-[#302B26] font-medium px-0.5">
                                    <span>좌측면 (-90°)</span>
                                    <span>정면 (0°)</span>
                                    <span>우측면 (90°)</span>
                                  </div>
                                </div>

                                {/* Pitch slider */}
                                <div className="flex flex-col gap-1">
                                  <div className="flex justify-between items-center text-[11px]">
                                    <span className="font-semibold text-[#1C1917]">상하 고도각 (Vertical Pitch)</span>
                                    <span className="font-bold text-[#8A5A2B] tabular-nums">
                                      {orbitPitch === 0 ? "눈높이 (0°)" : orbitPitch > 20 ? "항공 조감뷰" : orbitPitch < 0 ? "로우앵글" : `${orbitPitch}°`}
                                    </span>
                                  </div>
                                  <input 
                                    type="range" 
                                    min="-15" 
                                    max="45" 
                                    step="5" 
                                    value={orbitPitch} 
                                    onChange={(e) => setOrbitPitch(parseInt(e.target.value))}
                                    className="w-full h-1.5 bg-[#D8CFC0] rounded-lg appearance-none cursor-pointer accent-[#A9764A]"
                                  />
                                  <div className="flex justify-between text-[9px] text-[#302B26] font-medium px-0.5">
                                    <span>로우앵글 (-15°)</span>
                                    <span>눈높이 (0°)</span>
                                    <span>항공 조감뷰 (45°)</span>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Re-render Trigger */}
                            <button
                              type="button"
                              disabled={isOrbitReRendering}
                              onClick={handleOrbitReRender}
                              className="group w-full min-h-[44px] mt-1 bg-[#D1FAE5] hover:bg-[#A7F3D0] border border-[#059669]/50 text-[#064E3B] font-bold py-2.5 rounded-xl cursor-pointer text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-100 disabled:bg-[#E7E2D8] disabled:text-[#44403C] disabled:border-[#D8CFC0] disabled:cursor-not-allowed"
                            >
                              {isOrbitReRendering ? (
                                <>
                                  <Loader2 className="animate-spin text-[#064E3B] group-disabled:text-[#44403C]" size={14} />
                                  <span>지정된 각도로 3D CAD 정밀 AI 재렌더링 실행 중...</span>
                                </>
                              ) : (
                                <>
                                  <Sparkles size={14} className="text-[#064E3B] group-disabled:text-[#44403C]" />
                                  <span>이 구도로 3D CAD 정밀 AI 재렌더링 실행하기 (Yaw: {orbitYaw}°, Pitch: {orbitPitch}°)</span>
                                </>
                              )}
                            </button>

                            {/* Cinematic Video Production Button */}
                            <button
                              type="button"
                              disabled={isOrbitReRendering}
                              onClick={handleOrbitReRender}
                              className="w-full min-h-[46px] mt-1 bg-[#059669] hover:bg-[#047857] text-white font-extrabold py-3 rounded-xl border border-[#059669] cursor-pointer text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all disabled:opacity-100 disabled:bg-[#E7E2D8] disabled:text-[#44403C] disabled:border-[#D8CFC0] disabled:shadow-none disabled:cursor-not-allowed"
                            >
                              {isOrbitReRendering ? (
                                <>
                                  <Loader2 className="animate-spin" size={14} />
                                  <span>🎬 3D 도면 조감도 동영상 렌더링 진행 중...</span>
                                </>
                              ) : (
                                <>
                                  <Video size={14} className="fill-current" />
                                  <span>🎬 동영상 제작 (준비 중)</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {buildGenFloorPlanImg && (
                          <div className="flex flex-col gap-2">
                            <span className="text-[11px] font-bold text-[#1C1917]">📐 2. AI 동시 설계 평면도 (Floor Plan)</span>
                            <div className="rounded-xl overflow-hidden shadow-sm border border-[#D8CFC0] relative bg-[#EFE9DC]">
                              <img src={buildGenFloorPlanImg} alt="AI 동시 설계 평면도" className="w-full aspect-[4/3] object-cover bg-[#F7F4EC]" referrerPolicy="no-referrer" />
                              <a
                                href={buildGenFloorPlanImg}
                                download={`generated-floorplan-${Date.now()}.png`}
                                className="absolute bottom-3 right-3 px-2.5 py-1.5 min-h-[34px] bg-[#D1FAE5]/95 hover:bg-[#A7F3D0] text-[#064E3B] text-[10px] font-bold rounded-lg border border-[#059669]/50 flex items-center gap-1 shadow-sm transition-colors cursor-pointer"
                              >
                                <Download size={10} /> 저장
                              </a>
                            </div>
                          </div>
                        )}

                        {buildGenElevationImg && (
                          <div className="flex flex-col gap-2">
                            <span className="text-[11px] font-bold text-[#1C1917]">🏛️ 3. AI 동시 설계 입면도 (Elevation CAD)</span>
                            <div className="rounded-xl overflow-hidden shadow-sm border border-[#D8CFC0] relative bg-[#EFE9DC]">
                              <img src={buildGenElevationImg} alt="AI 동시 설계 입면도" className="w-full aspect-[4/3] object-cover bg-[#F7F4EC]" referrerPolicy="no-referrer" />
                              <a
                                href={buildGenElevationImg}
                                download={`generated-elevation-${Date.now()}.png`}
                                className="absolute bottom-3 right-3 px-2.5 py-1.5 min-h-[34px] bg-[#D1FAE5]/95 hover:bg-[#A7F3D0] text-[#064E3B] text-[10px] font-bold rounded-lg border border-[#059669]/50 flex items-center gap-1 shadow-sm transition-colors cursor-pointer"
                              >
                                <Download size={10} /> 저장
                              </a>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Case 1: Blueprint to Building Render Output */}
                {blueprintMode === 'blueprint-to-building' && blueprintResultBuilding && (
                  <div className="flex flex-col gap-4">
                    {/* 3D Viewport with CSS Perspective Rotation */}
                    <div className="rounded-2xl overflow-hidden border border-[#D8CFC0] bg-[#EFE9DC] relative group p-4 flex items-center justify-center min-h-[220px] md:min-h-[340px]">
                      <img 
                        src={blueprintResultBuilding} 
                        alt="3D 완공 실물 렌더링"
                        className="w-full aspect-video object-cover rounded-xl transition-all shadow-lg" 
                        style={{
                          transform: `perspective(1000px) rotateY(${orbitYaw}deg) rotateX(${orbitPitch}deg) scale(0.97)`,
                          transition: 'transform 0.1s ease-out, box-shadow 0.1s ease-out',
                          boxShadow: `${-orbitYaw * 0.15}px ${orbitPitch * 0.15}px 30px rgba(15,23,42,0.18)`
                        }}
                        referrerPolicy="no-referrer" 
                      />
                      
                      {/* Overlay Controls */}
                      <div className="absolute top-3 left-3 bg-[#5F574F]/95 backdrop-blur-md px-2.5 py-1 text-[#FAF8F5] text-[9px] font-bold rounded-md border border-[#6E655D] shadow-sm flex items-center gap-1.5 tabular-nums">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#6EE7B7]" />
                        3D VIEWPORT • YAW: {orbitYaw}° / PITCH: {orbitPitch}°
                      </div>

                      <a
                        href={blueprintResultBuilding}
                        download={`rendered-building-${Date.now()}.png`}
                        className="absolute bottom-3 right-3 px-3 py-1.5 min-h-[36px] bg-[#D1FAE5]/95 hover:bg-[#A7F3D0] text-[#064E3B] text-[10px] font-bold rounded-lg border border-[#059669]/50 flex items-center gap-1 shadow-sm transition-colors cursor-pointer"
                      >
                        <Download size={11} /> 다운로드
                      </a>
                    </div>

                    {/* CAD 3D Orbit Control panel */}
                    <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-4 flex flex-col gap-4 text-left text-[#1C1917]">
                      <div className="flex items-center justify-between border-b border-[#D8CFC0] pb-2 flex-wrap gap-2">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-[#064E3B]" />
                          <span className="text-xs font-bold text-[#1C1917]">CAD 3D 대화형 카메라 컨트롤러 (Space Orbit)</span>
                        </div>
                        <span className="text-[10px] bg-[#5F574F] text-[#6EE7B7] font-bold px-2.5 py-0.5 rounded-md border border-[#6E655D] tabular-nums">
                          Yaw: {orbitYaw}° / Pitch: {orbitPitch}°
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                        {/* Compass Joystick */}
                        <div className="md:col-span-4 flex flex-col items-center gap-1">
                          <span className="text-[10px] font-semibold text-[#302B26] mb-1">상하좌우 궤도 조이스틱</span>
                          <div className="relative w-28 h-28 rounded-full bg-[#F7F4EC] border-2 border-[#A3988B] shadow-sm flex items-center justify-center">
                            {/* Pitch UP button */}
                            <button 
                              type="button"
                              onClick={() => setOrbitPitch(p => Math.min(p + 5, 45))}
                              className="absolute top-1 left-1/2 -translate-x-1/2 w-7 h-7 bg-[#EFE9DC] hover:bg-[#D1FAE5] border border-[#A3988B] hover:border-[#059669] text-[#1C1917] hover:text-[#064E3B] font-bold rounded-full flex items-center justify-center shadow-xs text-xs cursor-pointer transition-colors"
                              title="상단으로 회전 (Pitch UP)"
                            >
                              ▲
                            </button>

                            {/* Yaw LEFT button */}
                            <button 
                              type="button"
                              onClick={() => setOrbitYaw(y => y - 15)}
                              className="absolute left-1 top-1/2 -translate-y-1/2 w-7 h-7 bg-[#EFE9DC] hover:bg-[#D1FAE5] border border-[#A3988B] hover:border-[#059669] text-[#1C1917] hover:text-[#064E3B] font-bold rounded-full flex items-center justify-center shadow-xs text-xs cursor-pointer transition-colors"
                              title="왼쪽으로 회전 (Yaw LEFT)"
                            >
                              ◀
                            </button>

                            {/* Yaw RIGHT button */}
                            <button 
                              type="button"
                              onClick={() => setOrbitYaw(y => y + 15)}
                              className="absolute right-1 top-1/2 -translate-y-1/2 w-7 h-7 bg-[#EFE9DC] hover:bg-[#D1FAE5] border border-[#A3988B] hover:border-[#059669] text-[#1C1917] hover:text-[#064E3B] font-bold rounded-full flex items-center justify-center shadow-xs text-xs cursor-pointer transition-colors"
                              title="오른쪽으로 회전 (Yaw RIGHT)"
                            >
                              ▶
                            </button>

                            {/* Pitch DOWN button */}
                            <button 
                              type="button"
                              onClick={() => setOrbitPitch(p => Math.max(p - 5, -15))}
                              className="absolute bottom-1 left-1/2 -translate-x-1/2 w-7 h-7 bg-[#EFE9DC] hover:bg-[#D1FAE5] border border-[#A3988B] hover:border-[#059669] text-[#1C1917] hover:text-[#064E3B] font-bold rounded-full flex items-center justify-center shadow-xs text-xs cursor-pointer transition-colors"
                              title="하단으로 회전 (Pitch DOWN)"
                            >
                              ▼
                            </button>

                            {/* Reset button inside */}
                            <button 
                              type="button"
                              onClick={() => { setOrbitYaw(0); setOrbitPitch(0); }}
                              className="w-10 h-10 bg-[#D1FAE5] hover:bg-[#A7F3D0] text-[#064E3B] font-bold rounded-full flex items-center justify-center shadow-xs border border-[#059669]/50 text-[10px] cursor-pointer transition-colors"
                              title="초기화"
                            >
                              정면
                            </button>
                          </div>
                        </div>

                        {/* Adjust Sliders */}
                        <div className="md:col-span-8 flex flex-col gap-3">
                          {/* Yaw slider */}
                          <div className="flex flex-col gap-1">
                            <div className="flex justify-between items-center text-[11px]">
                              <span className="font-semibold text-[#1C1917]">좌우 회전각 (Horizontal Orbit)</span>
                              <span className="font-bold text-[#064E3B] tabular-nums">
                                {orbitYaw === 0 ? "정면 (0°)" : orbitYaw === 90 ? "우측면 (90°)" : orbitYaw === -90 ? "좌측면 (-90°)" : orbitYaw === 180 || orbitYaw === -180 ? "배면 (180°)" : `${orbitYaw}°`}
                              </span>
                            </div>
                            <input 
                              type="range" 
                              min="-180" 
                              max="180" 
                              step="5" 
                              value={orbitYaw} 
                              onChange={(e) => setOrbitYaw(parseInt(e.target.value))}
                              className="w-full h-1.5 bg-[#D8CFC0] rounded-lg appearance-none cursor-pointer accent-[#059669]"
                            />
                            <div className="flex justify-between text-[9px] text-[#302B26] font-medium px-0.5">
                              <span>좌측면 (-90°)</span>
                              <span>정면 (0°)</span>
                              <span>우측면 (90°)</span>
                            </div>
                          </div>

                          {/* Pitch slider */}
                          <div className="flex flex-col gap-1">
                            <div className="flex justify-between items-center text-[11px]">
                              <span className="font-semibold text-[#1C1917]">상하 고도각 (Vertical Pitch)</span>
                              <span className="font-bold text-[#8A5A2B] tabular-nums">
                                {orbitPitch === 0 ? "눈높이 (0°)" : orbitPitch > 20 ? "항공 조감뷰" : orbitPitch < 0 ? "로우앵글" : `${orbitPitch}°`}
                              </span>
                            </div>
                            <input 
                              type="range" 
                              min="-15" 
                              max="45" 
                              step="5" 
                              value={orbitPitch} 
                              onChange={(e) => setOrbitPitch(parseInt(e.target.value))}
                              className="w-full h-1.5 bg-[#D8CFC0] rounded-lg appearance-none cursor-pointer accent-[#A9764A]"
                            />
                            <div className="flex justify-between text-[9px] text-[#302B26] font-medium px-0.5">
                              <span>로우앵글 (-15°)</span>
                              <span>눈높이 (0°)</span>
                              <span>항공 조감뷰 (45°)</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Re-render Trigger */}
                      <button
                        type="button"
                        disabled={isOrbitReRendering}
                        onClick={handleOrbitReRender}
                        className="group w-full min-h-[44px] mt-1 bg-[#D1FAE5] hover:bg-[#A7F3D0] border border-[#059669]/50 text-[#064E3B] font-bold py-2.5 rounded-xl cursor-pointer text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-100 disabled:bg-[#E7E2D8] disabled:text-[#44403C] disabled:border-[#D8CFC0] disabled:cursor-not-allowed"
                      >
                        {isOrbitReRendering ? (
                           <>
                            <Loader2 className="animate-spin text-[#064E3B] group-disabled:text-[#44403C]" size={14} />
                            <span>지정된 각도로 3D CAD 정밀 AI 재렌더링 실행 중...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles size={14} className="text-[#064E3B] group-disabled:text-[#44403C]" />
                            <span>이 구도로 3D CAD 정밀 AI 재렌더링 실행하기 (Yaw: {orbitYaw}°, Pitch: {orbitPitch}°)</span>
                          </>
                        )}
                      </button>

                      {/* Cinematic Video Production Button */}
                      <button
                        type="button"
                        disabled={isOrbitReRendering}
                        onClick={handleOrbitReRender}
                        className="w-full min-h-[46px] mt-1 bg-[#059669] hover:bg-[#047857] text-white font-extrabold py-3 rounded-xl border border-[#059669] cursor-pointer text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all disabled:opacity-100 disabled:bg-[#E7E2D8] disabled:text-[#44403C] disabled:border-[#D8CFC0] disabled:shadow-none disabled:cursor-not-allowed"
                      >
                        {isOrbitReRendering ? (
                          <>
                            <Loader2 className="animate-spin" size={14} />
                            <span>🎬 3D 도면 조감도 동영상 렌더링 진행 중...</span>
                          </>
                        ) : (
                          <>
                            <Video size={14} className="fill-current" />
                            <span>🎬 동영상 제작 (준비 중)</span>
                          </>
                        )}
                      </button>
                    </div>
                    
                    {blueprintPromptKorean && (
                      <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-4 flex flex-col gap-2 text-xs">
                        <div className="flex items-center gap-1.5 border-b border-[#D8CFC0] pb-2">
                          <div className="w-1.5 h-1.5 rounded-full bg-[#064E3B]" />
                          <span className="font-bold text-[#064E3B] text-[11px] tracking-tight">AI 3D 도면 복원 한글 설명서 (900자 이내)</span>
                        </div>
                        <p className="font-medium text-[#1C1917] leading-relaxed whitespace-pre-line text-xs">{blueprintPromptKorean}</p>
                      </div>
                    )}
                    
                    <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-4 flex flex-col gap-1.5 text-xs">
                      <span className="font-bold text-[#302B26] text-[11px] flex items-center gap-1">
                        🌐 AI 3D 렌더링용 영문 기술 프롬프트 (참고용)
                      </span>
                      <p className="font-mono text-[#1C1917] leading-relaxed text-[11px] bg-[#F7F4EC] p-3 rounded-xl border border-[#D8CFC0]">{blueprintPrompt}</p>
                    </div>
                  </div>
                )}

                {/* Case 2: Building to Blueprint Output */}
                {blueprintMode === 'building-to-blueprint' && (blueprintResultFloorPlan || blueprintResultElevation) && (
                  <div className="flex flex-col gap-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Floor Plan Result */}
                      {blueprintResultFloorPlan && (
                        <div className="flex flex-col gap-2">
                          <span className="text-[11px] font-bold text-[#1C1917]">📐 AI 역설계 복원 평면도 (Floor Plan)</span>
                          <div className="rounded-xl overflow-hidden shadow-sm border border-[#D8CFC0] relative bg-[#EFE9DC]">
                            <img src={blueprintResultFloorPlan} alt="역설계 복원 평면도" className="w-full aspect-[4/3] object-cover bg-[#F7F4EC]" referrerPolicy="no-referrer" />
                            <a
                              href={blueprintResultFloorPlan}
                              download={`recovered-floorplan-${Date.now()}.png`}
                              className="absolute bottom-3 right-3 px-2.5 py-1.5 min-h-[34px] bg-[#D1FAE5]/95 hover:bg-[#A7F3D0] text-[#064E3B] text-[10px] font-bold rounded-lg border border-[#059669]/50 flex items-center gap-1 shadow-sm transition-colors cursor-pointer"
                            >
                              <Download size={10} /> 저장
                            </a>
                          </div>
                        </div>
                      )}

                      {/* Elevation Result */}
                      {blueprintResultElevation && (
                        <div className="flex flex-col gap-2">
                          <span className="text-[11px] font-bold text-[#1C1917]">🏛️ AI 역설계 복원 입면도 (Elevation)</span>
                          <div className="rounded-xl overflow-hidden shadow-sm border border-[#D8CFC0] relative bg-[#EFE9DC]">
                            <img src={blueprintResultElevation} alt="역설계 복원 입면도" className="w-full aspect-[4/3] object-cover bg-[#F7F4EC]" referrerPolicy="no-referrer" />
                            <a
                              href={blueprintResultElevation}
                              download={`recovered-elevation-${Date.now()}.png`}
                              className="absolute bottom-3 right-3 px-2.5 py-1.5 min-h-[34px] bg-[#D1FAE5]/95 hover:bg-[#A7F3D0] text-[#064E3B] text-[10px] font-bold rounded-lg border border-[#059669]/50 flex items-center gap-1 shadow-sm transition-colors cursor-pointer"
                            >
                              <Download size={10} /> 저장
                            </a>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Extracted Description */}
                    {blueprintDescription && (
                      <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-4 flex flex-col gap-1 text-xs">
                        <span className="font-bold text-[#064E3B] text-[11px]">AI 건물 구조 물리적 분석서</span>
                        <p className="font-medium text-[#1C1917] leading-relaxed whitespace-pre-line">{blueprintDescription}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Styled Footer */}
      <footer className="w-full max-w-4xl mx-auto mt-12 flex flex-col items-center gap-2 py-6 border-t border-[#D8CFC0] text-[#302B26] font-semibold text-[11px]">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span>Smart AI 설계 플랫폼 • 건축도면 자동설계</span>
          <span className="text-[#302B26]">•</span>
          <span className="text-[#064E3B] font-bold">표준품셈 기준 내장 단가표 (실시간 연동 아님)</span>
        </div>
        <div className="text-[10px] text-[#302B26] font-medium">© 2026 건축도면 자동설계 (SMART BLUEPRINT ESTIMATE). All rights reserved.</div>
        <div className="text-[11px] font-bold text-[#064E3B] flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5">
          <span className="text-[#302B26]">오주소프트 :</span>
          <a href="tel:1811-1992" className="underline hover:text-[#059669] transition-colors">1811-1992</a>
          <span className="text-[#302B26]">/</span>
          <a href="tel:010-2459-9811" className="underline hover:text-[#059669] transition-colors">010-2459-9811</a>
        </div>
        <div className="text-[10px] text-[#5F574F] font-medium text-center leading-relaxed break-keep px-2">
          ※ 3D 건축 이미지 생성 시 입력하신 설계 요청 문구는 외부 AI 서비스(Google Gemini · Cloudflare Workers AI)로 전송·처리됩니다.
        </div>
        <a href="/shorts.html" className="text-[10px] font-bold text-[#064E3B] underline hover:text-[#059669] transition-colors">
          🎬 숏폼 기획안 생성기 (무료 마케팅 도구) 바로 가기
        </a>
      </footer>
    </main>

      {/* Hidden Audio Element */}
      {audioUrl && (
        <audio
          ref={audioRef}
          key={audioUrl}
          src={audioUrl}
          onCanPlay={handleAudioCanPlay}
          onEnded={() => {
            pendingPlayRef.current = false;
            isSpeechFallbackRef.current = false;
            setIsPlaying(false);
          }}
          className="hidden"
        />
      )}

      {/* Hidden Audio Element for YouTube Shorts player */}
      <audio ref={ytAudioRef} className="hidden" />
      {/* 📲 PWA Phone Install Guide Modal */}
      <AnimatePresence>
        {isInstallModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            onClick={() => setIsInstallModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.95, y: 15 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 15 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#E8E0D2] border border-[#D8CFC0] rounded-2xl p-6 shadow-2xl flex flex-col gap-5 text-left text-[#1C1917] max-h-[90vh] overflow-y-auto"
            >
              {/* Modal Header */}
              <div className="-mx-6 -mt-6 px-6 py-4 bg-[#5F574F] border-b border-[#6E655D] flex items-center justify-between rounded-t-2xl">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#302B26] border border-[#6E655D] text-[#6EE7B7] flex items-center justify-center shrink-0">
                    <Smartphone size={20} />
                  </div>
                  <div className="flex flex-col">
                    <h3 className="text-sm font-bold text-[#FAF8F5]">내 휴대폰에 앱 설치하기</h3>
                    <p className="text-[11px] text-[#E7E2D8] font-medium">홈 화면에 아이콘 생성 & 전체화면 앱 구동</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsInstallModalOpen(false)}
                  className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-[#6E655D] text-[#E7E2D8] hover:text-white cursor-pointer transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Direct Native Install Button (if browser supports it) */}
              {deferredInstallPrompt && (
                <button
                  type="button"
                  onClick={async () => {
                    deferredInstallPrompt.prompt();
                    const choice = await deferredInstallPrompt.userChoice;
                    if (choice?.outcome === 'accepted') {
                      setIsAppInstalled(true);
                      setDeferredInstallPrompt(null);
                      setIsInstallModalOpen(false);
                    }
                  }}
                  className="w-full min-h-[46px] py-3 bg-[#059669] hover:bg-[#047857] text-white font-extrabold rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2 text-xs border-none cursor-pointer"
                >
                  <Smartphone size={16} />
                  <span>📲 지금 이 기기에 즉시 앱 설치하기 (원클릭)</span>
                </button>
              )}

              {/* Share & Open Link Section */}
              <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-4 flex flex-col gap-2">
                <span className="text-[11px] font-bold text-[#1C1917]">🔗 휴대폰에서 열기 위한 앱 주소</span>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={typeof window !== 'undefined' ? window.location.origin : 'https://jip.ojust.kr'}
                    className="flex-1 min-h-[44px] bg-[#F7F4EC] border border-[#D8CFC0] focus:border-[#059669] rounded-xl px-3 py-2 text-[11px] font-mono text-[#064E3B] select-all outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(typeof window !== 'undefined' ? window.location.origin : 'https://jip.ojust.kr').catch(() => {});
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    }}
                    className="min-h-[44px] px-4 py-2 bg-[#F7F4EC] hover:bg-[#D1FAE5] text-[#1C1917] hover:text-[#064E3B] text-xs font-bold rounded-xl cursor-pointer flex items-center justify-center gap-1.5 border border-[#D8CFC0] hover:border-[#059669] shrink-0 transition-colors"
                  >
                    {copiedLink ? <Check size={14} className="text-[#064E3B]" /> : <Copy size={14} />}
                    <span>{copiedLink ? "복사됨!" : "주소 복사"}</span>
                  </button>
                </div>
              </div>

              {/* Step-by-Step Installation Guides */}
              <div className="flex flex-col gap-3">
                {/* Android Guide */}
                <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-4 flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-base">🤖</span>
                    <span className="text-xs font-bold text-[#1C1917]">안드로이드 스마트폰 (Galaxy / 크롬 / 삼성인터넷)</span>
                  </div>
                  <ol className="text-[11px] text-[#302B26] font-medium leading-relaxed space-y-1 list-decimal list-inside pl-1">
                    <li>휴대폰의 <strong className="text-[#1C1917]">Chrome</strong> 또는 <strong className="text-[#1C1917]">삼성 인터넷</strong>으로 위 주소를 엽니다.</li>
                    <li>화면 우측 상단(또는 하단)의 <strong className="text-[#1C1917]">더보기 메뉴 (⋮)</strong>를 누릅니다.</li>
                    <li><strong className="text-[#064E3B]">[홈 화면에 추가]</strong> 또는 <strong className="text-[#064E3B]">[앱 설치]</strong>를 누르면 바탕화면에 앱이 생성됩니다.</li>
                  </ol>
                </div>

                {/* iPhone Guide */}
                <div className="bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-4 flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-base">🍎</span>
                    <span className="text-xs font-bold text-[#1C1917]">아이폰 / 아이패드 (Safari)</span>
                  </div>
                  <ol className="text-[11px] text-[#302B26] font-medium leading-relaxed space-y-1 list-decimal list-inside pl-1">
                    <li>아이폰의 기본 <strong className="text-[#1C1917]">Safari 브라우저</strong>로 위 주소를 엽니다.</li>
                    <li>화면 하단 중앙의 <strong className="text-[#1C1917]">공유 아이콘 (네모 위 화살표)</strong>을 누릅니다.</li>
                    <li>메뉴를 아래로 내려 <strong className="text-[#064E3B]">[홈 화면에 추가]</strong>를 누르면 바탕화면에 설치됩니다.</li>
                  </ol>
                </div>

                {/* Other browsers notice */}
                <p className="text-[11px] text-[#302B26] font-medium leading-relaxed bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl p-3.5">
                  💡 지금 쓰는 브라우저에 설치 버튼이 보이지 않으면, 휴대폰의 <strong className="text-[#1C1917]">Chrome</strong> 또는 <strong className="text-[#1C1917]">Safari</strong>로 이 주소를 열어 위 방법대로 설치해 주세요. PC 크롬에서는 주소창 오른쪽의 설치 아이콘을 눌러도 됩니다.
                </p>
              </div>

              {/* Google Play Tester Link */}
              <div className="bg-[#5F574F] border border-[#6E655D] rounded-2xl p-3.5 flex flex-col gap-1 text-[11px]">
                <span className="font-bold text-[#6EE7B7] flex items-center gap-1.5">
                  <span>🚀</span> 구글 플레이 비공개 테스터 참여 링크
                </span>
                <p className="text-[#E7E2D8] font-medium leading-relaxed">
                  스토어 정식 등록 버전(내부/비공개 테스트)으로 설치를 원하시면 아래 링크를 스마트폰에서 여시면 됩니다:
                </p>
                <a
                  href="https://play.google.com/apps/testing/com.blueprint.autosketch"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 text-[#6EE7B7] underline font-semibold break-all hover:text-white"
                >
                  https://play.google.com/apps/testing/com.blueprint.autosketch
                </a>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-2 border-t border-[#D8CFC0]">
                <button
                  type="button"
                  onClick={() => setIsInstallModalOpen(false)}
                  className="min-h-[44px] px-4 py-2.5 bg-[#EFE9DC] hover:bg-[#F7F4EC] text-[#1C1917] font-bold text-xs rounded-xl border border-[#D8CFC0] cursor-pointer transition-colors"
                >
                  닫기
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(typeof window !== 'undefined' ? window.location.origin : 'https://jip.ojust.kr').catch(() => {});
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  }}
                  className="min-h-[44px] px-5 py-2.5 bg-[#059669] hover:bg-[#047857] text-white font-extrabold text-xs rounded-xl shadow-sm cursor-pointer transition-colors flex items-center justify-center gap-1 border-none"
                >
                  <span>{copiedLink ? "주소 복사됨!" : "앱 주소 복사하기"}</span>
                  <ChevronRight size={14} className="text-white" />
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <ExcelPaywallModal
        open={paywallProduct !== null}
        productType={paywallProduct || 'excel'}
        onClose={() => setPaywallProduct(null)}
        onApproved={(orderId, order) => {
          const kind = order?.productType || paywallProduct;
          if (kind === 'calc') handleCalcOrderApproved(orderId);
          else void handleExcelOrderApproved(orderId);
        }}
        estimateTitle={estimateTitle}
      />
      <PageNav activeTab={activeTab} onChange={(id) => { setActiveTab(id); scrollPageToTop(); }} />
    </div>
  );
}
