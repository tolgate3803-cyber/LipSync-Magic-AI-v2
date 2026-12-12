import React, { useState } from 'react';
import { ChevronUp, Play, Video } from 'lucide-react';

export const IntroVideoSection: React.FC = () => {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <section 
      aria-label="소개 영상"
      className="bg-[#E8E0D2] rounded-2xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 sm:p-6 text-left transition-all duration-200"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#064E3B] mb-1">
            <Video size={14} className="text-[#064E3B]" /> 영상 가이드
          </div>
          <h2 className="text-base sm:text-lg font-black text-[#1C1917] tracking-tight leading-snug">
            🎬 건축도면 자동설계 소개 영상 (8초)
          </h2>
          <p className="text-xs text-[#302B26] font-medium mt-0.5 leading-relaxed">
            도면이 3D 입체 건물로 바뀌고, 자재 견적과 나라장터 입찰공고까지 한곳에서 — 8초로 핵심만 먼저 보세요.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#059669] hover:bg-[#047857] text-white transition-colors cursor-pointer shadow-sm select-none"
          aria-expanded={isOpen}
          aria-label={isOpen ? '영상 접기' : '영상 보기'}
        >
          {isOpen ? (
            <>
              <ChevronUp size={15} />
              <span>접기</span>
            </>
          ) : (
            <>
              <Play size={14} className="fill-current" />
              <span>영상 보기</span>
            </>
          )}
        </button>
      </div>

      {isOpen && (
        <div className="mt-4 pt-3 border-t border-[#D8CFC0]/70">
          <div
            className="relative w-full aspect-video rounded-xl overflow-hidden bg-black/90 shadow-inner select-none"
            style={{ WebkitTouchCallout: 'none' }}
            onContextMenu={(e) => e.preventDefault()}
          >
            <video
              controls
              controlsList="nodownload noremoteplayback"
              disablePictureInPicture
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
              poster="/intro-poster.jpg"
              src="/intro-promo.mp4"
              className="w-full h-full object-contain rounded-xl select-none"
              onContextMenu={(e) => e.preventDefault()}
            >
              브라우저가 비디오 재생을 지원하지 않습니다.
            </video>
          </div>
          <p className="mt-2 text-[10px] font-medium text-[#5F574F] leading-relaxed">
            소리가 꺼진 상태로 자동 재생됩니다. 소리는 영상 오른쪽 아래 🔊 버튼을 누르면 들을 수 있습니다.
          </p>
        </div>
      )}
    </section>
  );
};

export default IntroVideoSection;
