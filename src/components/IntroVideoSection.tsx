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
            🎬 건축도면 자동설계 소개 영상 (35초)
          </h2>
          <p className="text-xs text-[#302B26] font-medium mt-0.5 leading-relaxed">
            AI 도면 분석부터 3D 실물 변환 및 자재 견적 산출까지 핵심 기능을 빠르게 살펴보세요.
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
          <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black/90 shadow-inner">
            <video
              controls
              playsInline
              preload="metadata"
              poster="https://cdn.jsdelivr.net/gh/tolgate3803-cyber/LipSync-Magic-AI-v2@main/assets/intro-poster.jpg"
              src="https://cdn.jsdelivr.net/gh/tolgate3803-cyber/LipSync-Magic-AI-v2@main/assets/intro-promo.mp4"
              className="w-full h-full object-contain rounded-xl"
            >
              브라우저가 비디오 재생을 지원하지 않습니다.
            </video>
          </div>
        </div>
      )}
    </section>
  );
};

export default IntroVideoSection;
