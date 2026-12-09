import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Video,
  Play,
  Share2,
  ExternalLink,
  Upload,
  Settings2,
  Loader2,
  Mic,
  Info,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { DEFAULT_AVATAR_IMAGE, DEFAULT_AVATAR_VIDEO, isDefaultAvatarImage } from '../lib/avatarPreset';

export interface AvatarBriefingSectionProps {
  briefingMode: 'default' | 'youtube' | 'uploaded';
  setBriefingMode: (mode: 'default' | 'youtube' | 'uploaded') => void;
  briefingVideoUrl: string;
  setBriefingVideoUrl: (url: string) => void;
  briefingUploadedVideo: string | null;
  setBriefingUploadedVideo: (url: string | null) => void;
  getYouTubeId: (url: string) => string | null;
  image: string | null;
  onResetDefaultAvatar?: () => void;
  audioUrl: string | null;
  isProcessing: boolean;
  isPlaying: boolean;
  timeLeft: number;
  gender: 'male' | 'female';
  setGender: (g: 'male' | 'female') => void;
  voiceAge: number;
  setVoiceAge: (age: number) => void;
  narrationText: string;
  setNarrationText: (text: string) => void;
  mouthPosition: { x: number; y: number };
  setMouthPosition: (pos: { x: number; y: number }) => void;
  mouthWidth: number;
  setMouthWidth: (w: number) => void;
  mouthHeight: number;
  setMouthHeight: (h: number) => void;
  analyzerRef: React.MutableRefObject<AnalyserNode | null>;
  isSpeechFallbackRef: React.MutableRefObject<boolean>;
  handleMainPlayToggle: () => void | Promise<void>;
  generateVoice: () => void | Promise<void>;
  downloadImage: () => void;
  recordVideo: () => void | Promise<void>;
  getAudioRoot: () => any;
  getAudioInput: () => any;
  openAudio: () => void;
  getImageRoot: () => any;
  getImageInput: () => any;
  openImage: () => void;
}

const YOUTUBE_PRESETS = [
  {
    label: "🏡 3D 럭셔리 모던 주택 투어",
    sub: "모던 3D 주택 외관 및 실내 공간 투어",
    url: "https://www.youtube.com/watch?v=1zz7qsxEksE",
  },
  {
    label: "🏗️ 3D 건축 조감도 & 단지 배치 투시",
    sub: "루미온 12로 제작한 공동주택 단지 3D 외관 애니메이션",
    url: "https://www.youtube.com/watch?v=pGQ0ztFjDH0",
  },
  {
    label: "📐 스마트 전원주택 완공 쇼케이스",
    sub: "모듈러 소형 전원주택의 완공 외관과 실내 구성 투어",
    url: "https://www.youtube.com/watch?v=j25KEIlTsgc",
  },
];

const VOLUME_THRESHOLD = 4;

export const AvatarBriefingSection: React.FC<AvatarBriefingSectionProps> = ({
  briefingMode,
  setBriefingMode,
  briefingVideoUrl,
  setBriefingVideoUrl,
  briefingUploadedVideo,
  setBriefingUploadedVideo,
  getYouTubeId,
  image,
  onResetDefaultAvatar,
  audioUrl,
  isProcessing,
  isPlaying,
  timeLeft,
  gender,
  setGender,
  voiceAge,
  setVoiceAge,
  narrationText,
  setNarrationText,
  mouthPosition,
  setMouthPosition,
  mouthWidth,
  setMouthWidth,
  mouthHeight,
  setMouthHeight,
  analyzerRef,
  isSpeechFallbackRef,
  handleMainPlayToggle,
  generateVoice,
  downloadImage,
  recordVideo,
  getAudioRoot,
  getAudioInput,
  openAudio,
  getImageRoot,
  getImageInput,
  openImage,
}) => {
  const avatarRootRef = useRef<HTMLDivElement | null>(null);
  const mouthWrapRef = useRef<HTMLDivElement | null>(null);
  const mouthGlowRef = useRef<HTMLDivElement | null>(null);
  const mouthInnerPathRef = useRef<SVGPathElement | null>(null);
  const mouthLowerLipRef = useRef<SVGPathElement | null>(null);
  const mouthUpperLipRef = useRef<SVGPathElement | null>(null);

  const volumeRef = useRef<number>(0);
  const smoothedVolumeRef = useRef<number>(0);
  const lastMotionToggleAtRef = useRef<number>(0);

  const [isVoiceActive, setIsVoiceActive] = useState<boolean>(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(false);
  const avatarVideoRef = useRef<HTMLVideoElement | null>(null);
  // "영상 원음" mode: plays the built-in clip with its own audio and stops the TTS narration
  const [videoSoundOn, setVideoSoundOn] = useState<boolean>(false);
  // Built-in clip keeps moving (muted, looping) so the briefing never looks like a still photo,
  // even when the AI voice (TTS) is unavailable. A tap on the brief stops it.
  const [clipActive, setClipActive] = useState<boolean>(true);
  // Set when the AI voice produced nothing, so the clip's own recorded voice speaks instead
  const [usedOriginalSoundFallback, setUsedOriginalSoundFallback] = useState<boolean>(false);
  const videoSoundOnRef = useRef<boolean>(false);
  const isPlayingRef = useRef<boolean>(false);
  const isProcessingRef = useRef<boolean>(false);
  const audioUrlRef = useRef<string | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    videoSoundOnRef.current = videoSoundOn;
    isPlayingRef.current = isPlaying;
    isProcessingRef.current = isProcessing;
    audioUrlRef.current = audioUrl;
  }, [videoSoundOn, isPlaying, isProcessing, audioUrl]);

  useEffect(() => () => {
    if (fallbackTimerRef.current !== null) window.clearTimeout(fallbackTimerRef.current);
  }, []);

  const isDefaultAvatar = isDefaultAvatarImage(image);
  const avatarImageSrc = image || DEFAULT_AVATAR_IMAGE;
  // The built-in avatar is a real video, so the still-photo sway/nod/lip-sync layers are only
  // used for a portrait the user uploaded themselves.
  const usesPhotoAnimation = !isDefaultAvatar;
  const isMotionActive = usesPhotoAnimation && !prefersReducedMotion && (isPlaying || isVoiceActive);

  // Keep the built-in avatar clip moving: it loops muted as a living preview, plays along with the
  // TTS narration, and plays with its own sound in "영상 원음" mode. Only an explicit stop (or a
  // browser that refuses the autoplay) leaves it resting on the poster.
  useEffect(() => {
    const video = avatarVideoRef.current;
    if (!video || !isDefaultAvatar) return;
    const shouldPlay = clipActive || isPlaying || videoSoundOn;
    video.muted = !videoSoundOn;
    if (shouldPlay) {
      if (video.paused) {
        void video.play().catch(() => {
          // Autoplay refused (iOS low-power mode, strict settings): fall back to the tap-to-play poster
          setClipActive(false);
        });
      }
    } else {
      if (!video.paused) video.pause();
      try {
        video.currentTime = 0;
      } catch {}
    }
  }, [clipActive, isPlaying, videoSoundOn, isDefaultAvatar]);

  // Each new briefing starts the clip from its first frame so the loop never begins mid-sentence
  useEffect(() => {
    const video = avatarVideoRef.current;
    if (!video || !isPlaying) return;
    try {
      video.currentTime = 0;
    } catch {}
  }, [isPlaying]);

  // Leaving the built-in avatar (a custom portrait, or another briefing source) exits clip-sound mode
  useEffect(() => {
    if (!isDefaultAvatar && videoSoundOn) setVideoSoundOn(false);
  }, [isDefaultAvatar, videoSoundOn]);

  const stopVideoSound = () => {
    const video = avatarVideoRef.current;
    setVideoSoundOn(false);
    setUsedOriginalSoundFallback(false);
    if (video && !isPlaying) {
      video.muted = true;
      setClipActive(true);
    }
  };

  const toggleVideoSound = () => {
    const video = avatarVideoRef.current;
    if (!video) return;
    if (videoSoundOn) {
      stopVideoSound();
      return;
    }
    // The clip's own voice replaces the narration for now, so TTS is paused to avoid two voices
    if (isPlaying) void handleMainPlayToggle();
    setUsedOriginalSoundFallback(false);
    setVideoSoundOn(true);
    setClipActive(true);
    video.muted = false;
    try {
      video.currentTime = 0;
    } catch {}
    void video.play().catch(() => {});
  };

  // The AI voice needs a server-side key; when it produces nothing (or the phone has no speech
  // engine) the avatar's own recorded voice speaks instead, so the briefing is never silent.
  const armAudioFallback = () => {
    if (fallbackTimerRef.current !== null) window.clearTimeout(fallbackTimerRef.current);
    fallbackTimerRef.current = window.setTimeout(() => {
      fallbackTimerRef.current = null;
      if (isPlayingRef.current || isProcessingRef.current || audioUrlRef.current || videoSoundOnRef.current) return;
      setUsedOriginalSoundFallback(true);
      setVideoSoundOn(true);
      setClipActive(true);
      const v = avatarVideoRef.current;
      if (v) {
        v.muted = false;
        try {
          v.currentTime = 0;
        } catch {}
        void v.play().catch(() => {});
      }
    }, 4000);
  };

  // Start the briefing: the clip begins from its first frame immediately, and the AI voice joins
  // when it is ready. This never depends on the voice request succeeding.
  const startBriefing = async () => {
    const video = avatarVideoRef.current;
    setClipActive(true);
    if (video) {
      try {
        video.currentTime = 0;
      } catch {}
      void video.play().catch(() => {
        setClipActive(false);
      });
    }
    armAudioFallback();
    await handleMainPlayToggle();
  };

  const stopBriefing = () => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    setUsedOriginalSoundFallback(false);
    if (videoSoundOn) setVideoSoundOn(false);
    // Only a running narration is stopped here; starting a new voice generation is not a "stop"
    if (isPlaying) void handleMainPlayToggle();
    setClipActive(true);
  };

  // Respect user prefers-reduced-motion setting
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // 60fps audio volume + lerped lip-sync DOM updater (zero full-App React re-renders)
  useEffect(() => {
    let rafId: number | null = null;
    let dataArray: Uint8Array<ArrayBuffer> | null = null;

    const applyMouthVisuals = (vol: number) => {
      const clampedVol = Math.max(0, Math.min(100, vol));
      const rootEl = avatarRootRef.current;
      if (rootEl) {
        rootEl.style.setProperty('--vol', clampedVol.toFixed(2));
        const nodAmp = 1.2 + Math.min(0.8, (clampedVol / 100) * 0.8);
        rootEl.style.setProperty('--nod-amp', nodAmp.toFixed(2));
      }

      const openAmt = clampedVol > 2 ? clampedVol : 0;
      const offsetY = openAmt > 10 ? openAmt * 0.03 : 0;
      const scaleX = 1 + openAmt * 0.0022;
      const scaleY = 1 + openAmt * 0.005;

      if (mouthWrapRef.current) {
        mouthWrapRef.current.style.transform = `translate(-50%, calc(-50% + ${offsetY.toFixed(2)}px)) scale(${scaleX.toFixed(3)}, 1)`;
      }
      if (mouthGlowRef.current) {
        const glowOpacity = openAmt > 5 ? Math.min(0.3, openAmt * 0.01) : 0;
        mouthGlowRef.current.style.opacity = glowOpacity.toFixed(3);
        mouthGlowRef.current.style.transform = `scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
      }
      if (mouthInnerPathRef.current) {
        const bottomC = 30 + openAmt * 0.55;
        const topC = 30 - openAmt * 0.12;
        mouthInnerPathRef.current.setAttribute(
          'd',
          `M 10,30 Q 50,${bottomC.toFixed(2)} 90,30 Q 50,${topC.toFixed(2)} 10,30`
        );
        mouthInnerPathRef.current.setAttribute(
          'fill-opacity',
          openAmt > 4 ? Math.min(0.6, 0.12 + openAmt * 0.007).toFixed(2) : '0'
        );
      }
      if (mouthLowerLipRef.current) {
        const l1 = 30 + openAmt * 0.65;
        const l2 = 30 + openAmt * 0.5;
        mouthLowerLipRef.current.setAttribute(
          'd',
          `M 10,30 Q 50,${l1.toFixed(2)} 90,30 Q 50,${l2.toFixed(2)} 10,30`
        );
      }
      if (mouthUpperLipRef.current) {
        const u1 = 30 - openAmt * 0.2;
        const u2 = 30 - openAmt * 0.1;
        mouthUpperLipRef.current.setAttribute(
          'd',
          `M 10,30 Q 50,${u1.toFixed(2)} 90,30 Q 50,${u2.toFixed(2)} 10,30`
        );
      }
    };

    const tick = (now: number) => {
      let rawVol = 0;

      if (isPlaying) {
        if (analyzerRef.current) {
          const binCount = analyzerRef.current.frequencyBinCount;
          if (!dataArray || dataArray.length !== binCount) {
            dataArray = new Uint8Array(new ArrayBuffer(binCount));
          }
          analyzerRef.current.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          rawVol = sum / dataArray.length;
        } else if (isSpeechFallbackRef.current) {
          // SpeechSynthesis does not expose a WebAudio stream; generate a gentle syllable cadence while speaking
          rawVol = 18 + Math.abs(Math.sin(now * 0.012)) * 22 + Math.abs(Math.sin(now * 0.027)) * 14;
        }
      }

      const gatedTarget = rawVol > VOLUME_THRESHOLD ? Math.min(100, rawVol) : 0;
      volumeRef.current = gatedTarget;

      // Smooth lerp easing: quick attack, gentle release to closed mouth on silence
      const lerpAlpha = gatedTarget > smoothedVolumeRef.current ? 0.3 : 0.18;
      let nextSmoothed = smoothedVolumeRef.current + (gatedTarget - smoothedVolumeRef.current) * lerpAlpha;
      if (nextSmoothed < 0.8 && gatedTarget === 0) {
        nextSmoothed = 0;
      }
      smoothedVolumeRef.current = nextSmoothed;

      applyMouthVisuals(nextSmoothed);

      // Throttled (>100ms) threshold sync for CSS motion state
      if (now - lastMotionToggleAtRef.current >= 120) {
        lastMotionToggleAtRef.current = now;
        const speakingNow = nextSmoothed > VOLUME_THRESHOLD;
        setIsVoiceActive((prev) => (prev !== speakingNow ? speakingNow : prev));
      }

      if (isPlaying || nextSmoothed > 0.5) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    if (isPlaying) {
      rafId = requestAnimationFrame(tick);
    } else {
      volumeRef.current = 0;
      smoothedVolumeRef.current = 0;
      applyMouthVisuals(0);
      setIsVoiceActive(false);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, analyzerRef, isSpeechFallbackRef]);

  return (
    <motion.div
      key="avatar-tab"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -15 }}
      transition={{ duration: 0.25 }}
      className="w-full flex-1 flex flex-col max-w-4xl mx-auto"
    >
      {/* Architectural Briefing Header */}
      <div className="mb-6 text-left px-1">
        <span className="font-bold text-[#064E3B] text-[11px] uppercase tracking-wider flex items-center gap-1.5">
          <Video size={13} /> LIVE PROJECT BRIEFING
        </span>
        <h1 className="text-2xl md:text-3xl font-extrabold text-[#1C1917] tracking-tight leading-tight mt-1">
          건축 프로젝트 <span className="text-[#064E3B]">아바타 브리핑</span>
        </h1>
        <p className="text-[#302B26] text-xs font-medium mt-1.5 leading-relaxed">
          AI 아바타 립싱크 브리핑 기능과 함께 유튜브·현장 동영상 파일을 연결해 건축주에게 설계 개요와 공사비 핵심을 직관적으로 설명할 수 있습니다.
        </p>
      </div>

      {/* Video Player Card */}
      <div className="bg-[#E8E0D2] rounded-3xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 w-full mb-6 text-[#1C1917]">
        {/* Card Header */}
        <div className="flex justify-between items-center mb-4 px-1">
          <div className="flex items-center gap-2 relative">
            <span className="w-2 h-2 rounded-full bg-[#059669]" />
            <Video size={15} className="text-[#302B26] ml-0.5" />
            <span className="text-xs font-bold text-[#1C1917]">
              {briefingMode === 'youtube' ? '유튜브 / 틱톡 동영상 연동' : briefingMode === 'uploaded' ? '내 갤러리 비디오 재생' : 'AI 아바타 실시간 브리핑'}
            </span>
          </div>
        </div>

        {/* Video Player Canvas */}
        <div
          ref={avatarRootRef}
          className="relative aspect-[16/9] w-full rounded-[20px] overflow-hidden bg-stone-900 shadow-inner border border-[#A3988B]"
        >
          {briefingMode === 'youtube' && getYouTubeId(briefingVideoUrl) ? (
            <div className="relative w-full h-full">
              <iframe
                className="w-full h-full border-none"
                src={`https://www.youtube.com/embed/${getYouTubeId(briefingVideoUrl)}?autoplay=1&mute=0&rel=0&playsinline=1`}
                title="건축 및 3D 도면 유튜브 영상"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
              <div className="absolute top-3 right-3 flex items-center gap-1.5 z-20">
                <a
                  href={`https://www.youtube.com/watch?v=${getYouTubeId(briefingVideoUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-black/80 hover:bg-black text-white px-3 py-1.5 rounded-full text-[10px] font-black flex items-center gap-1.5 shadow-lg border border-white/20 transition-all cursor-pointer"
                >
                  <span>YouTube 앱에서 열기</span>
                  <ExternalLink size={11} />
                </a>
              </div>
            </div>
          ) : briefingMode === 'uploaded' && briefingUploadedVideo ? (
            <video
              src={briefingUploadedVideo}
              controls
              autoPlay
              className="w-full h-full object-cover"
            />
          ) : (
            <>
              {isDefaultAvatar ? (
                <div
                  className={cn("w-full h-full relative", (isPlaying || videoSoundOn || isProcessing) && "cursor-pointer")}
                  onClick={() => {
                    if (videoSoundOn) stopVideoSound();
                    else if (isPlaying || isProcessing) stopBriefing();
                    else void startBriefing();
                  }}
                >
                  {/* Built-in avatar: a real clip of the architect speaking, nodding and gesturing */}
                  <video
                    ref={avatarVideoRef}
                    src={DEFAULT_AVATAR_VIDEO}
                    poster={avatarImageSrc}
                    muted={!videoSoundOn}
                    loop
                    playsInline
                    preload="auto"
                    className="w-full h-full object-cover select-none bg-stone-900"
                    aria-label="AI 여성 설계사 아바타 브리핑 영상"
                  />

                  {(isPlaying || videoSoundOn) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (videoSoundOn) stopVideoSound();
                        else stopBriefing();
                      }}
                      className="absolute bottom-3 left-3 z-20 flex items-center gap-2 bg-black/70 hover:bg-black/85 backdrop-blur-xs text-white px-3 py-1.5 rounded-full text-[11px] font-bold border border-white/25 shadow-md cursor-pointer"
                    >
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      <span>{videoSoundOn ? '영상 원음 재생 중 · 탭하여 정지' : '브리핑 재생 중 · 탭하여 정지'}</span>
                    </button>
                  )}
                </div>
              ) : (
              <div
                className={cn("w-full h-full relative", isPlaying && "cursor-pointer")}
                onClick={() => {
                  if (isPlaying) void handleMainPlayToggle();
                }}
              >
                {/* Uploaded portrait with breathing, sway, nod + soft mouth motion */}
                <div className={cn("w-full h-full relative", isMotionActive && "avatar-breathe-active")}>
                  <div className={cn("w-full h-full relative", isMotionActive && "avatar-sway-active")}>
                    <div className={cn("w-full h-full relative", isMotionActive && "avatar-nod-active")}>
                      <img
                        src={avatarImageSrc}
                        className="w-full h-full object-cover select-none"
                        alt={isDefaultAvatar ? "AI 여성 설계사 아바타" : "Avatar Player"}
                        referrerPolicy="no-referrer"
                      />

                      {isPlaying && (
                        <div
                          ref={mouthWrapRef}
                          style={{
                            left: `${mouthPosition.x}%`,
                            top: `${mouthPosition.y}%`,
                            width: `${mouthWidth}%`,
                            height: `${mouthHeight}%`,
                            transform: 'translate(-50%, -50%)',
                          }}
                          className="absolute pointer-events-none z-20 flex items-center justify-center"
                        >
                          <div
                            ref={mouthGlowRef}
                            style={{ opacity: 0 }}
                            className="absolute inset-[-20%] bg-black/30 blur-2xl rounded-[50%]"
                          />

                          <svg
                            viewBox="0 0 100 60"
                            className="w-full h-full overflow-visible"
                            style={{ filter: 'blur(0.6px) drop-shadow(0 1px 2px rgba(0,0,0,0.25))' }}
                          >
                            <path
                              ref={mouthInnerPathRef}
                              d="M 10,30 Q 50,30 90,30 Q 50,30 10,30"
                              fill="#2d0a0a"
                              fillOpacity="0"
                            />
                            <path
                              ref={mouthLowerLipRef}
                              d="M 10,30 Q 50,30 90,30 Q 50,30 10,30"
                              fill="#b8606a"
                              fillOpacity="0.55"
                            />
                            <path
                              ref={mouthUpperLipRef}
                              d="M 10,30 Q 50,30 90,30 Q 50,30 10,30"
                              fill="#aa5c64"
                              fillOpacity="0.4"
                            />
                          </svg>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {isPlaying && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleMainPlayToggle();
                    }}
                    className="absolute bottom-3 left-3 z-20 flex items-center gap-2 bg-black/70 hover:bg-black/85 backdrop-blur-xs text-white px-3 py-1.5 rounded-full text-[11px] font-bold border border-white/25 shadow-md cursor-pointer"
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span>브리핑 재생 중 · 탭하여 정지</span>
                  </button>
                )}
              </div>
              )}

              {/* Player Overlays (Visible when not playing) */}
              <AnimatePresence>
                {!isPlaying && !videoSoundOn && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 bg-black/20 flex flex-col justify-between p-4 z-10 text-white select-none pointer-events-none"
                  >
                    {/* Top row */}
                    <div className="flex items-center gap-2 pointer-events-auto">
                      <div className="w-8 h-8 rounded-full bg-[#059669] border border-white/30 flex items-center justify-center text-xs font-black text-white">
                        S
                      </div>
                      <div className="flex flex-col text-left">
                        <span className="font-bold text-xs leading-none">건축도면 자동설계</span>
                        <span className="text-[9px] text-white/90 leading-none mt-0.5">AI 설계사</span>
                      </div>
                    </div>

                    {/* Play Button */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-auto">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void startBriefing();
                        }}
                        disabled={isProcessing}
                        className="bg-[#f00] hover:bg-[#c00] hover:scale-110 active:scale-95 transition-all text-white w-16 h-11 rounded-2xl flex items-center justify-center shadow-lg cursor-pointer border-none"
                      >
                        <Play size={22} fill="white" className="ml-0.5 text-white" />
                      </button>
                    </div>

                    {/* Bottom overlay info */}
                    <div className="flex justify-between items-end">
                      <div className="text-left max-w-[80%] flex flex-col drop-shadow-[0_2px_3px_rgba(0,0,0,0.85)]">
                        <span className="text-sm font-black leading-snug">건축도면 AI 브리핑</span>
                        <span className="text-xs font-bold leading-snug mt-0.5">실시간 립싱크 아바타</span>
                      </div>

                      <div className="flex items-center gap-3 drop-shadow-[0_2px_3px_rgba(0,0,0,0.85)] pointer-events-auto">
                        <button onClick={downloadImage} className="hover:scale-110 transition-transform cursor-pointer text-white/90" title="공유">
                          <Share2 size={16} />
                        </button>
                        {audioUrl && (
                          <button onClick={recordVideo} className="hover:scale-110 transition-transform cursor-pointer text-white/90" title="비디오 녹화">
                            <Video size={16} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setBriefingMode('youtube')}
                          className="text-[10px] bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 rounded-lg flex items-center gap-1 font-extrabold shadow-sm transition-all cursor-pointer border-none"
                          title="유튜브 영상 모드로 전환"
                        >
                          <Play size={10} fill="white" />
                          <span>유튜브 영상 재생</span>
                        </button>
                      </div>
                    </div>

                    {/* Info Badge */}
                    <div className="absolute top-4 right-4 flex items-center gap-1 bg-black/45 border border-white/20 px-2 py-1 rounded text-[10px] font-bold">
                      <Info size={10} /> AI
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </div>

        {/* Built-in avatar clip status + original sound option */}
        {briefingMode === 'default' && isDefaultAvatar && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1">
            <span className="text-[10px] font-semibold text-[#302B26] flex items-center gap-1.5 text-left">
              <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
              {usedOriginalSoundFallback
                ? 'AI 음성 연결 전이라 아바타 영상에 담긴 설계사 원음으로 브리핑합니다 · 입·고개·손짓 실시간 재생 중'
                : '실제 설계사 아바타 영상 · 브리핑 재생 시 입·고개·손짓이 반복 재생됩니다'}
            </span>
            <button
              type="button"
              onClick={toggleVideoSound}
              className={cn(
                "min-h-[36px] px-3 py-1.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer flex items-center gap-1.5",
                videoSoundOn
                  ? "bg-[#064E3B] text-white border-[#064E3B]"
                  : "bg-[#F7F4EC] text-[#302B26] border-[#D8CFC0] hover:bg-[#D1FAE5] hover:text-[#064E3B]"
              )}
              title="아바타 영상에 담긴 원음을 들려줍니다. 켜면 AI 보이스(TTS) 낭독은 잠시 멈춥니다."
            >
              {videoSoundOn ? '🔊 영상 원음 끄기' : '🔈 영상 원음 듣기'}
            </button>
          </div>
        )}

        {/* Video Source Configuration Dashboard */}
        <div className="mt-5 p-4 bg-[#EFE9DC] border border-[#D8CFC0] rounded-2xl flex flex-col gap-4 text-left">
          <span className="text-[11px] font-bold text-[#1C1917] flex items-center gap-1.5">
            <Video size={13} className="text-[#064E3B]" /> 브리핑 미디어 소스 연동 설정 (아바타 · 유튜브 · 갤러리)
          </span>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setBriefingMode('default')}
              className={cn(
                "min-h-[44px] py-2.5 px-3 rounded-xl text-xs font-bold transition-all border cursor-pointer whitespace-nowrap",
                briefingMode === 'default'
                  ? "bg-[#059669] text-white border-[#059669] shadow-sm"
                  : "bg-[#F7F4EC] text-[#302B26] border-[#D8CFC0] hover:text-[#1C1917] hover:bg-[#D1FAE5]"
              )}
            >
              🤖 AI 기본 아바타
            </button>
            <button
              type="button"
              onClick={() => setBriefingMode('youtube')}
              className={cn(
                "min-h-[44px] py-2.5 px-3 rounded-xl text-xs font-bold transition-all border cursor-pointer whitespace-nowrap",
                briefingMode === 'youtube'
                  ? "bg-rose-600 text-white border-rose-600 shadow-sm"
                  : "bg-[#F7F4EC] text-[#302B26] border-[#D8CFC0] hover:text-[#1C1917] hover:bg-rose-100"
              )}
            >
              🎬 유튜브 / 틱톡 링크
            </button>
            <button
              type="button"
              onClick={() => setBriefingMode('uploaded')}
              className={cn(
                "min-h-[44px] py-2.5 px-3 rounded-xl text-xs font-bold transition-all border cursor-pointer whitespace-nowrap",
                briefingMode === 'uploaded'
                  ? "bg-[#059669] text-white border-[#059669] shadow-sm"
                  : "bg-[#F7F4EC] text-[#302B26] border-[#D8CFC0] hover:text-[#1C1917] hover:bg-[#D1FAE5]"
              )}
            >
              📂 내 갤러리 비디오
            </button>
          </div>

          {briefingMode === 'youtube' && (
            <div className="flex flex-col gap-2.5 animate-fade-in">
              <label className="text-[10px] font-bold text-[#302B26]">유튜브 또는 틱톡 동영상 주소 (URL 입력 및 선택)</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={briefingVideoUrl}
                  onChange={(e) => setBriefingVideoUrl(e.target.value)}
                  placeholder="예: https://www.youtube.com/watch?v=... 또는 https://youtu.be/..."
                  className="flex-1 min-h-[44px] bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl px-3.5 py-2 text-xs font-medium text-[#1C1917] placeholder:text-[#302B26] outline-none focus:border-[#059669]"
                />
                <a
                  href={briefingVideoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-sm transition-all flex items-center justify-center gap-1.5 shrink-0"
                >
                  <ExternalLink size={13} />
                  <span>영상 열기</span>
                </a>
              </div>

              {/* Quick Recommended Architectural YouTube Videos */}
              <div className="flex flex-col gap-2 pt-2.5 border-t border-[#D8CFC0]">
                <span className="text-[10px] font-bold text-[#302B26]">💡 추천 건축 3D 및 도면 영상 (클릭 즉시 재생):</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {YOUTUBE_PRESETS.map((preset, idx) => {
                    const isSelected = briefingVideoUrl === preset.url;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setBriefingVideoUrl(preset.url)}
                        className={cn(
                          "min-h-[44px] p-2.5 rounded-xl text-left transition-all border flex flex-col gap-1 cursor-pointer",
                          isSelected
                            ? "bg-[#D1FAE5] border-[#059669] text-[#064E3B] shadow-xs"
                            : "bg-[#F7F4EC] border-[#D8CFC0] hover:bg-[#D1FAE5] text-[#1C1917]"
                        )}
                      >
                        <div className="flex items-center gap-1.5 text-[11px] font-bold">
                          <Play size={10} className={isSelected ? "text-[#064E3B] fill-[#064E3B] shrink-0" : "text-[#302B26] shrink-0"} />
                          <span className="truncate">{preset.label}</span>
                        </div>
                        <span className={cn("text-[10px] font-medium leading-snug", isSelected ? "text-[#064E3B]" : "text-[#302B26]")}>
                          {preset.sub}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="text-[10px] text-[#302B26] font-medium leading-normal">
                유튜브 주소를 입력하거나 추천 영상을 누르면 상단 플레이어가 유튜브 모드로 자동 연결되어 재생됩니다.
              </p>
            </div>
          )}

          {briefingMode === 'uploaded' && (
            <div className="flex flex-col gap-2 animate-fade-in">
              <label className="text-[10px] font-bold text-[#302B26]">내 갤러리 동영상 파일</label>
              {briefingUploadedVideo ? (
                <div className="flex items-center justify-between bg-[#F7F4EC] border border-[#D8CFC0] rounded-xl p-3">
                  <span className="text-xs font-bold text-[#1C1917] truncate max-w-[70%]">🎥 업로드된 갤러리 비디오 파일</span>
                  <button
                    type="button"
                    onClick={() => setBriefingUploadedVideo(null)}
                    className="min-h-[36px] px-2.5 text-xs text-rose-800 font-bold hover:underline cursor-pointer bg-transparent border-none"
                  >
                    삭제하기
                  </button>
                </div>
              ) : (
                <div className="relative border-2 border-dashed border-[#A3988B] hover:border-[#059669] rounded-xl p-5 text-center cursor-pointer bg-[#F7F4EC] transition-colors">
                  <input
                    type="file"
                    accept="video/*"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const url = URL.createObjectURL(file);
                        setBriefingUploadedVideo(url);
                      }
                    }}
                  />
                  <Upload size={18} className="mx-auto text-[#064E3B] mb-1.5" />
                  <p className="text-xs font-bold text-[#1C1917]">내 장치에서 동영상 선택</p>
                  <p className="text-[10px] text-[#302B26] mt-1">현장 영상이나 3D 렌더링 동영상 파일을 업로드할 수 있습니다.</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* AI 아바타 및 립싱크 미세 편집기 */}
      {briefingMode === 'default' && (
        <div className="bg-[#E8E0D2] rounded-3xl border border-[#D8CFC0] shadow-[0_6px_24px_rgba(15,23,42,0.10)] p-5 w-full mb-6 flex flex-col gap-5 text-left text-[#1C1917]">
          <div className="flex items-center gap-2 border-b border-[#D8CFC0] pb-3">
            <Settings2 size={16} className="text-[#064E3B]" />
            <h3 className="font-bold text-[#1C1917] text-sm">AI 아바타 및 보이스 미세 편집기</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-[11px] font-bold text-[#302B26] block">성우 성별</label>
              <div className="flex bg-[#EFE9DC] p-1 rounded-xl border border-[#D8CFC0]">
                <button
                  type="button"
                  onClick={() => setGender('female')}
                  className={cn(
                    "flex-1 min-h-[40px] py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                    gender === 'female' ? "bg-[#059669] text-white shadow-sm" : "text-[#302B26] hover:text-[#1C1917]"
                  )}
                >
                  여성 (Female)
                </button>
                <button
                  type="button"
                  onClick={() => setGender('male')}
                  className={cn(
                    "flex-1 min-h-[40px] py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                    gender === 'male' ? "bg-[#059669] text-white shadow-sm" : "text-[#302B26] hover:text-[#1C1917]"
                  )}
                >
                  남성 (Male)
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[11px] font-bold text-[#302B26] flex justify-between">
                성우 연령대 <span className="text-[#064E3B] font-extrabold">{voiceAge}대</span>
              </label>
              <input
                type="range"
                min="20"
                max="60"
                step="10"
                value={voiceAge}
                onChange={(e) => setVoiceAge(parseInt(e.target.value, 10))}
                className="w-full h-2 bg-[#D8CFC0] rounded-lg appearance-none cursor-pointer accent-[#059669] mt-2"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-[11px] font-bold text-[#302B26] block">아바타 낭독 원고</label>
            <textarea
              value={narrationText}
              onChange={(e) => setNarrationText(e.target.value)}
              placeholder="건축주에게 안내할 설계 개요와 공사비 브리핑 원고를 입력해 주세요..."
              className="w-full h-28 bg-[#EFE9DC] border border-[#D8CFC0] rounded-xl p-3.5 text-xs outline-none focus:border-[#059669] resize-none font-medium leading-relaxed text-[#1C1917] placeholder:text-[#302B26]"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={generateVoice}
              disabled={isProcessing || !narrationText}
              className="flex-1 min-h-[46px] py-3 bg-[#059669] hover:bg-[#047857] text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer transition-all shadow-sm border border-[#059669] disabled:opacity-100 disabled:bg-[#E7E2D8] disabled:text-[#44403C] disabled:border-[#D8CFC0] disabled:shadow-none disabled:cursor-not-allowed"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="animate-spin" size={15} />
                  <span>더빙 생성 중 ({timeLeft}s)...</span>
                </>
              ) : (
                <>
                  <Mic size={15} /> AI 보이스 합성
                </>
              )}
            </button>

            <div className="flex-1 relative">
              <div {...getAudioRoot()}>
                <input {...getAudioInput()} />
              </div>
              <button
                type="button"
                className="w-full min-h-[46px] py-3 bg-[#D1FAE5] hover:bg-[#A7F3D0] text-[#064E3B] font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all border border-[#059669]/40"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  openAudio();
                }}
              >
                <Upload size={14} /> 파일 업로드
              </button>
            </div>
          </div>

          {/* Mouth position controls (fine-tune for the built-in avatar or an uploaded portrait) */}
          <div className="space-y-3 pt-3 border-t border-[#D8CFC0]">
              <span className="text-[10px] font-bold text-[#302B26] flex items-center gap-1.5">
                <Settings2 size={12} className="text-[#064E3B]" /> 말하는 입 크기 및 부착 미세 조정
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-semibold text-[#1C1917]">
                    <span>가로축 좌표 (X)</span>
                    <span className="tabular-nums text-[#302B26]">{mouthPosition.x}%</span>
                  </div>
                  <input
                    type="range"
                    min="5"
                    max="95"
                    step="1"
                    value={mouthPosition.x}
                    onChange={(e) => setMouthPosition({ ...mouthPosition, x: Number(e.target.value) })}
                    className="w-full h-1.5 bg-[#D8CFC0] rounded-lg appearance-none cursor-pointer accent-[#059669]"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-semibold text-[#1C1917]">
                    <span>세로축 좌표 (Y)</span>
                    <span className="tabular-nums text-[#302B26]">{mouthPosition.y}%</span>
                  </div>
                  <input
                    type="range"
                    min="5"
                    max="95"
                    step="1"
                    value={mouthPosition.y}
                    onChange={(e) => setMouthPosition({ ...mouthPosition, y: Number(e.target.value) })}
                    className="w-full h-1.5 bg-[#D8CFC0] rounded-lg appearance-none cursor-pointer accent-[#059669]"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-semibold text-[#1C1917]">
                    <span>입 너비 (Scale X)</span>
                    <span className="tabular-nums text-[#302B26]">{mouthWidth}%</span>
                  </div>
                  <input
                    type="range"
                    min="3"
                    max="30"
                    step="0.5"
                    value={mouthWidth}
                    onChange={(e) => setMouthWidth(Number(e.target.value))}
                    className="w-full h-1.5 bg-[#D8CFC0] rounded-lg appearance-none cursor-pointer accent-[#059669]"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-semibold text-[#1C1917]">
                    <span>입 높이 (Scale Y)</span>
                    <span className="tabular-nums text-[#302B26]">{mouthHeight}%</span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="20"
                    step="0.2"
                    value={mouthHeight}
                    onChange={(e) => setMouthHeight(Number(e.target.value))}
                    className="w-full h-1.5 bg-[#D8CFC0] rounded-lg appearance-none cursor-pointer accent-[#059669]"
                  />
                </div>
              </div>
            </div>

          {/* Avatar changer */}
          <div className="space-y-2 pt-3 border-t border-[#D8CFC0]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold text-[#302B26] block">내 전용 캐릭터 이미지로 교환</span>
              {onResetDefaultAvatar && (
                <button
                  type="button"
                  onClick={onResetDefaultAvatar}
                  className="text-[10px] font-bold text-[#064E3B] hover:underline cursor-pointer bg-transparent border-none"
                >
                  기본 AI 여성 설계사 아바타로 복원
                </button>
              )}
            </div>
            <div
              className="border-2 border-dashed border-[#A3988B] hover:border-[#059669] rounded-xl p-4 text-center cursor-pointer bg-[#EFE9DC] hover:bg-[#D1FAE5]/60 transition-colors"
              onClick={openImage}
            >
              <div {...getImageRoot()}>
                <input {...getImageInput()} />
              </div>
              <p className="text-xs font-bold text-[#1C1917]">이곳을 클릭하거나 내 이미지 파일을 올려주세요</p>
              <p className="text-[10px] text-[#302B26] mt-1">JPG, PNG, WEBP 지원 (모듈이 입 부위를 자동으로 정밀 보정합니다)</p>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
};
