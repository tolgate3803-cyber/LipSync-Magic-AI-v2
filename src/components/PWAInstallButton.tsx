import React, { useState } from 'react';
import { usePWAInstall } from '../lib/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // If already running as an installed PWA or if it's neither installable nor iOS, hide the button
  if (isInstalled) {
    return null;
  }

  // Only show when the browser supports installation, or if the user is on iOS Safari
  if (!isInstallable && !isIOS) {
    return null;
  }

  return (
    <div id="pwa-install-banner" className="bg-[#B8C0CC] border border-[#9CA3AF] rounded-2xl p-4 md:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-[0_6px_24px_rgba(15,23,42,0.10)] animate-fade-in max-w-4xl mx-auto my-6">
      <div className="flex items-start gap-3">
        <div className="p-3 bg-[#475569] rounded-xl border border-[#374151] text-[#6EE7B7] mt-1 sm:mt-0">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
          </svg>
        </div>
        <div>
          <h4 className="font-bold text-[#111827] text-sm sm:text-base flex items-center gap-2">
            건축도면 자동설계 모바일 앱 설치 📱
            <span className="text-[10px] bg-[#374151] text-[#6EE7B7] border border-[#475569] font-extrabold px-2 py-0.5 rounded-md uppercase tracking-wider">PWA 정식지원</span>
          </h4>
          <p className="text-xs text-[#1F2937] mt-1 leading-relaxed">
            바탕화면에 앱으로 등록하여 더 빠르고 넓은 전체화면으로 도면을 확인하고 간편하게 3D 설계를 해보세요.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 w-full sm:w-auto shrink-0">
        {isInstallable && (
          <button
            onClick={install}
            className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-[#059669] hover:bg-[#047857] active:scale-[0.98] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition duration-150 cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            앱 설치하기 (1초)
          </button>
        )}

        {isIOS && (
          <button
            onClick={() => setShowIOSGuide(true)}
            className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl border border-[#9CA3AF] bg-[#CBD5E1] hover:bg-[#D1FAE5] active:scale-[0.98] px-4 py-2.5 text-xs font-bold text-[#111827] transition duration-150 cursor-pointer"
          >
            <svg className="w-4 h-4 text-[#064E3B]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
            아이폰 앱 설치 방법
          </button>
        )}
      </div>

      {showIOSGuide && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-fade-in" onClick={() => setShowIOSGuide(false)}>
          <div className="w-full max-w-sm rounded-2xl bg-[#B8C0CC] border border-[#9CA3AF] overflow-hidden shadow-2xl relative" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between bg-[#374151] border-b border-[#4B5563] px-6 py-4">
              <h3 className="font-extrabold text-[#F9FAFB] text-base">아이폰 / 아이패드 앱 설치</h3>
              <button onClick={() => setShowIOSGuide(false)} className="text-[#E5E7EB] hover:text-white cursor-pointer">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-6">
              <div className="space-y-4 text-xs text-[#1F2937]">
                <div className="flex gap-2.5 items-start">
                  <div className="w-5 h-5 rounded-full bg-[#374151] text-[#6EE7B7] font-black flex items-center justify-center shrink-0">1</div>
                  <p className="leading-relaxed">
                    사파리(Safari) 브라우저 하단 툴바의 <strong className="text-[#111827]">'공유' 버튼</strong>(네모 모양에 위로 향한 화살표)을 누릅니다.
                  </p>
                </div>
                <div className="flex gap-2.5 items-start">
                  <div className="w-5 h-5 rounded-full bg-[#374151] text-[#6EE7B7] font-black flex items-center justify-center shrink-0">2</div>
                  <p className="leading-relaxed">
                    메뉴가 열리면 아래로 스크롤하여 <strong className="text-[#111827]">'홈 화면에 추가'</strong>를 찾아 터치합니다.
                  </p>
                </div>
                <div className="flex gap-2.5 items-start">
                  <div className="w-5 h-5 rounded-full bg-[#374151] text-[#6EE7B7] font-black flex items-center justify-center shrink-0">3</div>
                  <p className="leading-relaxed">
                    우측 상단의 <strong className="text-[#064E3B]">'추가'</strong> 버튼을 클릭하면 바탕화면에 설치가 완료됩니다!
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full rounded-xl bg-[#059669] hover:bg-[#047857] py-2.5 text-xs font-bold text-white transition cursor-pointer"
              >
                확인 완료
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
