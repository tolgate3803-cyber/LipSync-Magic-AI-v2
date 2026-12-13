import { ChevronLeft, ChevronRight } from 'lucide-react';

export type PageId = 'blueprint' | 'estimate' | 'youtube' | 'avatar';

export function scrollPageToTop() {
  const targets: (Window | HTMLElement | null)[] = [
    typeof window !== 'undefined' ? window : null,
    typeof document !== 'undefined' ? document.documentElement : null,
    typeof document !== 'undefined' ? document.body : null,
  ];

  targets.forEach((target) => {
    if (!target) return;
    try {
      if (typeof target.scrollTo === 'function') {
        target.scrollTo({ top: 0, behavior: 'smooth' });
      } else if ('scrollTop' in target) {
        (target as HTMLElement).scrollTop = 0;
      }
    } catch {
      if ('scrollTop' in target) {
        (target as HTMLElement).scrollTop = 0;
      }
    }
  });
}

const PAGES: { id: PageId; label: string }[] = [
  { id: 'estimate', label: '스마트 견적 & 엑셀' },
  { id: 'blueprint', label: '도면 3D 변환기' },
  { id: 'youtube', label: '유튜브 크리에이터 동영상' },
  { id: 'avatar', label: '아바타 실시간 브리핑' },
];

interface PageNavProps {
  activeTab: PageId;
  onChange: (id: PageId) => void;
}
export default function PageNav({ activeTab, onChange }: PageNavProps) {
  const found = PAGES.findIndex((p) => p.id === activeTab);
  const index = found < 0 ? 0 : found;
  const total = PAGES.length;

  const move = (step: number) => {
    const next = (index + step + total) % total;
    onChange(PAGES[next].id);
    requestAnimationFrame(() => {
      scrollPageToTop();
      setTimeout(scrollPageToTop, 60);
    });
  };

  const goHome = () => {
    onChange('estimate');
    requestAnimationFrame(() => {
      scrollPageToTop();
      setTimeout(scrollPageToTop, 60);
    });
  };

  return (
    <nav aria-label="페이지 넘김" className="fixed bottom-0 inset-x-0 z-40 border-t border-[#D8CFC0] bg-[#F7F4EC]/95 backdrop-blur-md shadow-[0_-6px_20px_rgba(15,23,42,0.10)]">
      <div className="max-w-3xl mx-auto px-3 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-[#6E655D]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#059669] shrink-0" />
          <span className="truncate">{index + 1} / {total} · {PAGES[index].label}</span>
        </div>
        <div className="mt-1.5 grid grid-cols-3 gap-2">
          <button type="button" onClick={() => move(-1)} aria-label="앞장으로 가기" className="min-h-[46px] rounded-xl bg-[#F3ECE0] hover:bg-[#FAF6EE] text-[#2A2421] text-sm font-bold flex items-center justify-center gap-1 border border-[#C9BEAE] cursor-pointer transition-colors shadow-sm">
            <ChevronLeft size={16} className="shrink-0" />
            <span>앞장</span>
          </button>
          <button type="button" onClick={goHome} aria-label="첫 화면으로 돌아가기" className="min-h-[46px] rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-extrabold flex items-center justify-center gap-1 border-none cursor-pointer transition-colors shadow-sm">
            <span>🏠 첫 화면</span>
          </button>
          <button type="button" onClick={() => move(1)} aria-label="뒷장으로 가기" className="min-h-[46px] rounded-xl bg-[#F3ECE0] hover:bg-[#FAF6EE] text-[#2A2421] text-sm font-bold flex items-center justify-center gap-1 border border-[#C9BEAE] cursor-pointer transition-colors shadow-sm">
            <span>뒷장</span>
            <ChevronRight size={16} className="shrink-0" />
          </button>
        </div>
      </div>
    </nav>
  );
}
