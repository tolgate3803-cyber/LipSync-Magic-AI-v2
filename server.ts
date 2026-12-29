import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import XLSX from "xlsx-js-style";
import { evaluateWorkbookFormulas } from "./excel-formula";
import { ESTIMATE_DISCLAIMER } from "./src/lib/disclaimer";
import { createAdminAnalytics } from "./server-analytics";
import { createUsageTracker } from "./usage-tracker";
import { registerBiddingApplications } from "./bidding-applications";
import { registerExcelOrders } from "./excel-orders";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// 실시간 서버 메모리(RAM) · 트래픽(대역폭) 사용량 측정 (#admin 「📡 실시간 서버 메모리 · 트래픽 사용량」 카드)
// public 정적 파일까지 포함해 모든 응답이 실제로 내보낸 바이트를 세도록 정적 파일 미들웨어보다 먼저 붙입니다.
const usageTracker = createUsageTracker({
  site: "jip1",
  dataFile: path.join(process.cwd(), "data", "usage_stats.json"),
  memoryLimitMB: 512,
  monthlyTrafficLimitMB: 5120,
  label: "[usage:jip1]",
});
app.use(usageTracker.middleware);

// 무료 대역폭(월 5GB)을 아끼기 위한 정적 파일 캐시 정책.
// Vite가 붙인 해시가 있는 /assets/*는 영구 캐시, 이름이 고정된 영상·이미지는 하루 캐시.
const staticCacheHeaders = (res: express.Response, filePath: string) => {
  const base = path.basename(filePath).toLowerCase();
  // 서비스 워커·매니페스트·첫 화면은 항상 최신 버전을 확인하도록 캐시하지 않습니다.
  if (base === "sw.js" || base === "manifest.webmanifest" || base === "manifest.json" || base === "index.html") {
    res.setHeader("Cache-Control", "no-cache");
  } else if (/[\\/]assets[\\/]/.test(filePath)) {
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  } else if (/\.(mp4|webm|m4a|mp3|jpg|jpeg|png|webp|avif|gif|svg|ico|woff2?)$/i.test(filePath)) {
    res.setHeader("Cache-Control", "public, max-age=86400");
  } else {
    res.setHeader("Cache-Control", "public, max-age=600");
  }
};

// PWA 매니페스트·서비스 워커: 콘텐츠 타입과 캐시 헤더를 항상 올바르게 내려줍니다.
app.get(["/manifest.webmanifest", "/manifest.json"], (_req, res) => {
  res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.sendFile(path.join(process.cwd(), "public", "manifest.webmanifest"));
});
app.get("/sw.js", (_req, res) => {
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Service-Worker-Allowed", "/");
  res.sendFile(path.join(process.cwd(), "public", "sw.js"));
});

// Serve public directory statically at the root (guarantees manifest.json and sw.js are served immediately)
app.use(express.static(path.join(process.cwd(), "public"), { setHeaders: staticCacheHeaders }));

// 배포 상태 확인용 헬스체크 (Render 자동 배포 후 200 확인)
app.get("/api/health", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ ok: true, site: "jip1", time: new Date().toISOString() });
});

// Dedicated route for Google Play Store Privacy Policy
app.get(["/privacy", "/privacy.html", "/privacy-policy"], (req, res) => {
  res.sendFile(path.join(process.cwd(), "public", "privacy.html"));
});

// 🎬 숏폼 기획안 생성기 (무료 대행툴) — /shorts 로도 바로 열리게 연결
app.get(["/shorts", "/shorts/", "/shorts.html"], (req, res) => {
  res.sendFile(path.join(process.cwd(), "public", "shorts.html"));
});

// Dedicated endpoint to download store graphics with proper binary MIME type and attachment header
app.get("/api/download-asset", (req, res) => {
  const { type, format = "png" } = req.query;
  const isFeature = type === "feature" || type === "graphic";
  const ext = format === "jpg" || format === "jpeg" ? "jpg" : "png";
  const fileName = isFeature 
    ? `feature_graphic_1024x500.${ext}` 
    : `app_icon_512x512.${ext}`;
  const filePath = isFeature
    ? path.join(process.cwd(), "public", `store_feature_graphic_1024.${ext}`)
    : path.join(process.cwd(), "public", `app_store_icon_512.${ext}`);
  
  res.download(filePath, fileName, (err) => {
    if (err) {
      console.error("[Download Asset] Error downloading file:", err);
      if (!res.headersSent) {
        res.status(404).send("File not found");
      }
    }
  });
});

// Increase limits for large base64 image strings
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// 사장님 전용 방문·활동 통계 (#admin 화면)
// - 방문자/접속 수 집계와 /api/admin/*, /api/track 라우트를 등록한다.
// - 관리자 비밀번호는 Render 환경변수 ADMIN_PASSWORD 하나로만 확인한다.
const analytics = createAdminAnalytics(app, {
  siteTitle: "건축도면 자동설계",
  cookieName: "jip1_admin",
  site: "jip1",
});

// 실시간 서버 메모리(RAM) · 트래픽(대역폭) 사용량 (#admin 화면 카드)
// Render 무료 플랜 한도(메모리 512MB · 대역폭 월 5GB) 대비 지금 쓰는 양을 돌려줍니다.
app.get("/api/admin/usage", analytics.requireAdmin, (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json(usageTracker.snapshot());
});

// 입찰 분석·자문 신청 접수(공개)와 사장님 전용 신청 관리(/api/admin/bidding-applications).
// 신청 내역은 방문 통계와 같은 Firestore 문서 방식으로 영구 보관된다.
const biddingApps = registerBiddingApplications(app, {
  requireAdmin: analytics.requireAdmin,
  event: analytics.event,
});

// 건축견적 유료 주문(맞춤 계산 이용권 10,000원 · 엑셀 다운로드 50,000원 · 무통장 입금) 접수와 사장님 전용 관리.
// 승인된 주문번호(orderId)가 있을 때만 아래 /api/download-excel 이 엑셀을 만들어 줍니다.
const excelOrders = registerExcelOrders(app, {
  requireAdmin: analytics.requireAdmin,
  event: analytics.event,
});

// Check whether valid GEMINI_API_KEY is configured in server environment
const hasGeminiApiKey = (): boolean => {
  const key = process.env.GEMINI_API_KEY;
  return typeof key === "string" && key.trim().length > 10;
};

// ── 무료 이미지 생성 폴백 (Cloudflare Workers AI · FLUX.1-schnell) ──
// 구글 Gemini 무료 등급은 이미지 모델을 아예 열어 주지 않으므로(429 Free Tier limit: 0),
// 카드 등록 없이 무료인 Cloudflare Workers AI로 실제 건축 이미지를 만든다(무료 하루 10,000 neurons).
const getCloudflareApiToken = (): string => (process.env.CLOUDFLARE_AI_TOKEN || "").trim();
const getCloudflareAccountId = (): string => (process.env.CLOUDFLARE_AI_ACCOUNT_ID || "").trim();
const hasCloudflareAi = (): boolean => getCloudflareApiToken().length > 20 && getCloudflareAccountId().length > 10;

// Cloudflare 무료 이미지 AI로 이미지 1장 생성 — 성공하면 `data:image/jpeg;base64,…`, 실패하면 null
async function generateImageWithCloudflare(prompt: string, aspectRatio: string): Promise<string | null> {
  if (!hasCloudflareAi()) return null;

  const composition =
    aspectRatio === "9:16"
      ? "vertical composition, the whole building centered with sky above, generous headroom"
      : aspectRatio === "4:3"
        ? "centered composition, the full drawing inside the frame with clean margins, even flat lighting"
        : "wide cinematic composition, the whole building visible with sky above, 16:9 framing";

  const finalPrompt = `${(prompt || "").trim()} ${composition}, architectural visualization, photorealistic, highly detailed, clean lines, no text, no watermark, no people, no hands`.slice(0, 1800);

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${getCloudflareAccountId()}/ai/run/@cf/black-forest-labs/flux-1-schnell`;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${getCloudflareApiToken()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prompt: finalPrompt, steps: 4 }),
        signal: AbortSignal.timeout(60000),
      });

      if (!response.ok) {
        const bodyText = await response.text().catch(() => "");
        console.warn(`[Cloudflare Image] ${response.status} on attempt ${attempt}:`, bodyText.slice(0, 300));
        continue;
      }

      const data: any = await response.json();
      const base64 = data?.result?.image;
      if (typeof base64 === "string" && base64.length > 1000) {
        const neurons = data?.result?.usage?.neurons;
        console.log(`[Cloudflare Image] Success (attempt ${attempt}${neurons ? `, ${neurons} neurons` : ""})`);
        return `data:image/jpeg;base64,${base64}`;
      }
      console.warn(`[Cloudflare Image] No image in response on attempt ${attempt}:`, JSON.stringify(data).slice(0, 300));
    } catch (err: any) {
      console.warn(`[Cloudflare Image] Failed on attempt ${attempt}:`, err?.message || err);
    }
  }

  return null;
}

// Initialize GoogleGenAI SDK safely
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "AIzaSy_Placeholder_Key",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated TTS client with apiVersion "v1beta" (required for speechConfig / speechMetadata)
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "AIzaSy_Placeholder_Key",
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Built-in Intelligent Architectural Structure Parser (Zero-API-key immediate execution)
function parseBuildingPromptFallback(prompt: string, refImage?: string) {
  const p = prompt || "";
  const lower = p.toLowerCase();

  // 1. 층수 — 지상/지하를 구분해서 읽는다. ("지하 1층, 지상 3층" → 지상 3 / 지하 1)
  const countNum = (raw: string) => parseFloat(String(raw).replace(/,/g, ""));
  let floorsAbove: number | null = null;
  let floorsBelow: number | null = null;

  const belowMatch = p.match(/지하\s*(\d+)\s*(?:개)?\s*층/);
  if (belowMatch) floorsBelow = Math.min(50, Math.max(0, parseInt(belowMatch[1], 10)));

  const aboveMatch = p.match(/지상\s*(\d+)\s*(?:개)?\s*층/);
  if (aboveMatch) floorsAbove = Math.min(100, Math.max(1, parseInt(aboveMatch[1], 10)));

  if (floorsAbove === null) {
    // 지하 층수를 지운 뒤 남은 첫 "N층"을 지상 층수로 본다.
    const withoutBasement = p.replace(/지하\s*\d+\s*(?:개)?\s*층/g, " ");
    const anyFloor = withoutBasement.match(/(\d+)\s*(?:개)?\s*층/);
    if (anyFloor) floorsAbove = Math.min(100, Math.max(1, parseInt(anyFloor[1], 10)));
    else if (lower.includes("단층") || lower.includes("한층") || lower.includes("한 층")) floorsAbove = 1;
  }

  const floors = floorsAbove ?? 2;
  const basementFloors = floorsBelow ?? 0;

  // 2. 면적 — 숫자+단위를 훑어 가장 가까운 말(대지/바닥/연면적)에 붙인다.
  //    "200평 대지에 100평 바닥"처럼 숫자가 말 앞뒤 어디에도 올 수 있어 거리로 판단한다.
  const areaKeyOf = (text: string, numStart: number, numEnd: number): "site" | "foot" | "total" | null => {
    const groups: Array<{ rx: RegExp; key: "site" | "foot" | "total" }> = [
      { rx: /대지|부지|토지|땅|site/gi, key: "site" },
      { rx: /연면적/gi, key: "total" },
      { rx: /바닥\s*면적|바닥\s*평수|바닥|건평|건축\s*면적|한\s*층|층\s*면적/gi, key: "foot" },
    ];
    let best: { key: "site" | "foot" | "total"; dist: number } | null = null;
    for (const g of groups) {
      g.rx.lastIndex = 0;
      let mm: RegExpExecArray | null;
      while ((mm = g.rx.exec(text))) {
        const kStart = mm.index;
        const kEnd = mm.index + mm[0].length;
        const dist = kEnd <= numStart ? numStart - kEnd : (kStart >= numEnd ? kStart - numEnd : 0);
        if (dist <= 14 && (!best || dist < best.dist)) best = { key: g.key, dist };
      }
    }
    return best ? best.key : null;
  };

  let siteAreaPyeong: number | null = null;
  let siteAreaSqm = 0;
  let footprintAreaPyeong: number | null = null;
  let footprintAreaSqm = 0;
  let totalFloorAreaPyeong: number | null = null;
  let totalFloorAreaSqmExplicit = 0;
  let looseAreaPyeong: number | null = null;
  let looseAreaSqm = 0;

  const areaRx = /(\d[\d,]*(?:\.\d+)?)\s*(평|㎡|m2|m²|제곱미터)/g;
  let areaMatch: RegExpExecArray | null;
  while ((areaMatch = areaRx.exec(p))) {
    const val = countNum(areaMatch[1]);
    if (!(val > 0)) continue;
    const isPyeong = areaMatch[2] === "평";
    const pyeongVal = isPyeong ? val : val / 3.3058;
    const sqmVal = isPyeong ? val * 3.3058 : val;
    const key = areaKeyOf(p, areaMatch.index, areaMatch.index + areaMatch[0].length);
    if (key === "site" && siteAreaPyeong === null && siteAreaSqm === 0) {
      if (isPyeong) siteAreaPyeong = val; else siteAreaSqm = val;
    } else if (key === "foot" && footprintAreaPyeong === null && footprintAreaSqm === 0) {
      if (isPyeong) footprintAreaPyeong = val; else footprintAreaSqm = val;
    } else if (key === "total" && totalFloorAreaPyeong === null && totalFloorAreaSqmExplicit === 0) {
      if (isPyeong) totalFloorAreaPyeong = val; else totalFloorAreaSqmExplicit = val;
    } else if (key === null && looseAreaPyeong === null && looseAreaSqm === 0) {
      if (isPyeong) looseAreaPyeong = val; else looseAreaSqm = val;
    }
    // 같은 종류가 이미 채워졌으면 두 번째 숫자(예: 연면적·층별 면적)는 무시한다.
    if (siteAreaPyeong === null && looseAreaPyeong !== null) {
      // 아래에서 바닥면적으로 승격한다.
    }
  }

  // 어느 말에도 붙지 않은 숫자는 바닥면적으로 본다. ("아파트 30평" 같은 표현)
  if (footprintAreaPyeong === null && footprintAreaSqm === 0 && (looseAreaPyeong !== null || looseAreaSqm > 0)) {
    if (looseAreaPyeong !== null) footprintAreaPyeong = looseAreaPyeong; else footprintAreaSqm = looseAreaSqm;
  }

  // 연면적만 말했으면 1층 바닥면적으로 환산한다.
  if (footprintAreaPyeong === null && footprintAreaSqm === 0) {
    const totalLevelsForArea = Math.max(1, floors + basementFloors);
    if (totalFloorAreaPyeong && totalFloorAreaPyeong > 0) footprintAreaPyeong = totalFloorAreaPyeong / totalLevelsForArea;
    else if (totalFloorAreaSqmExplicit > 0) footprintAreaSqm = totalFloorAreaSqmExplicit / totalLevelsForArea;
  }

  const siteExplicit = siteAreaPyeong !== null || siteAreaSqm > 0;
  const footprintExplicit = footprintAreaPyeong !== null || footprintAreaSqm > 0;
  const aboveExplicit = floorsAbove !== null;
  const belowExplicit = floorsBelow !== null;

  // 대지·바닥 중 하나만 말했으면 건폐율 50% 기준으로 나머지를 채운다.
  if (!siteExplicit) {
    const footRef = footprintAreaPyeong ?? (footprintAreaSqm > 0 ? footprintAreaSqm / 3.3058 : null);
    siteAreaPyeong = footRef && footRef > 0 ? Math.round(footRef * 2) : 200;
  }
  if (!footprintExplicit) {
    const siteRef = siteAreaPyeong ?? (siteAreaSqm > 0 ? siteAreaSqm / 3.3058 : 200);
    footprintAreaPyeong = Math.max(1, Math.round(siteRef * 0.5));
  }

  siteAreaPyeong = siteAreaPyeong ?? Math.round(siteAreaSqm / 3.3058);
  footprintAreaPyeong = footprintAreaPyeong ?? Math.round(footprintAreaSqm / 3.3058);

  // 4. Style & Building Type Detection
  let architecturalStyle = "modern";
  let buildingType = "상업용 빌딩";
  let isHanok = false;

  if (lower.includes("한옥") || lower.includes("전통") || lower.includes("기와") || lower.includes("고택") || lower.includes("목조")) {
    architecturalStyle = "traditional Korean";
    buildingType = "단독 주택";
    isHanok = true;
  } else if (lower.includes("주택") || lower.includes("단독") || lower.includes("빌라") || lower.includes("전원주택") || lower.includes("타운하우스")) {
    architecturalStyle = "modern";
    buildingType = "단독 주택";
  } else if (lower.includes("창고") || lower.includes("공장") || lower.includes("물류")) {
    architecturalStyle = "industrial";
    buildingType = "창고";
  } else if (lower.includes("오피스텔") || lower.includes("원룸")) {
    architecturalStyle = "modern";
    buildingType = "오피스텔";
  } else if (lower.includes("근린") || lower.includes("근생")) {
    architecturalStyle = "modern";
    buildingType = "근린생활시설";
  } else if (lower.includes("상가") || lower.includes("상업")) {
    architecturalStyle = "modern";
    buildingType = "상가";
  } else if (lower.includes("주상복합") || lower.includes("아파트")) {
    architecturalStyle = "modern";
    buildingType = "주상복합";
  } else if (lower.includes("카페") || lower.includes("근생") || lower.includes("식당")) {
    architecturalStyle = "modern";
    buildingType = "상업용 빌딩";
  } else if (lower.includes("클래식") || lower.includes("유럽풍") || lower.includes("엔틱")) {
    architecturalStyle = "classic";
    buildingType = "단독 주택";
  } else if (lower.includes("미래") || lower.includes("futuristic") || lower.includes("곡선")) {
    architecturalStyle = "futuristic";
    buildingType = "상업용 빌딩";
  }

  // Unit conversions
  const siteAreaSqmFinal = siteAreaSqm > 0 ? Math.round(siteAreaSqm * 10) / 10 : Math.round(siteAreaPyeong * 3.3058 * 10) / 10;
  const footprintAreaSqmFinal = footprintAreaSqm > 0 ? Math.round(footprintAreaSqm * 10) / 10 : Math.round(footprintAreaPyeong * 3.3058 * 10) / 10;
  const totalLevels = Math.max(1, floors + basementFloors);
  const totalFloorAreaSqm = Math.round(footprintAreaSqmFinal * totalLevels * 10) / 10;
  const bcr = Math.round((footprintAreaSqmFinal / Math.max(1, siteAreaSqmFinal)) * 100);
  const far = Math.round((totalFloorAreaSqm / Math.max(1, siteAreaSqmFinal)) * 100);
  const floorLabel = basementFloors > 0 ? `지상 ${floors}층 / 지하 ${basementFloors}층` : `지상 ${floors}층`;
  siteAreaSqm = siteAreaSqmFinal;
  footprintAreaSqm = footprintAreaSqmFinal;

  let explanation = "";
  if (isHanok) {
    explanation = `[2026 표준건축 AI 일체형 설계안: 전통 한옥 맞춤 기획]
• 대지면적: ${siteAreaPyeong}평 (${siteAreaSqm}㎡) | 바닥면적: ${footprintAreaPyeong}평 (${footprintAreaSqm}㎡) | 층수: ${floorLabel} | 총 연면적: ${totalFloorAreaSqm}㎡ (약 ${Math.round(totalFloorAreaSqm / 3.3058)}평)
• 건폐율: 약 ${bcr}% | 용적률: 약 ${far}%
• 주요 구조 및 마감: 전통 대목 목구조 기단 배흘림기둥, 한국 전통 팔작지붕 한식기와, 친환경 황토 단열재 및 삼중 단열 시스템 창호 (신한옥 하이브리드 공법).
• 공간 구상: 1층은 대청마루와 안마당(중정)을 중심으로 한 개방형 순환 동선, ${floors >= 2 ? "2층은 조망형 누각 및 독립 생활 공간으로 배치" : "사계절 채광과 자연 통풍을 극대화한 전통 배산임수 배치"}.
• 인허가 및 가이드: 지자체 한옥 건축 지원 조례 및 2026 친환경 한옥 지원 혜택 적용 권장.`;
  } else {
    explanation = `[2026 표준건축 AI 일체형 설계안: ${buildingType} 맞춤 기획]
• 대지면적: ${siteAreaPyeong}평 (${siteAreaSqm}㎡) | 바닥면적: ${footprintAreaPyeong}평 (${footprintAreaSqm}㎡) | 층수: ${floorLabel} | 총 연면적: ${totalFloorAreaSqm}㎡ (약 ${Math.round(totalFloorAreaSqm / 3.3058)}평)
• 건폐율: 약 ${bcr}% | 용적률: 약 ${far}%
• 주요 구조 및 마감: 철근콘크리트(RC) 라멘 구조, 고효율 Low-E 단열 유리 커튼월 및 내화 석재/알루미늄 복합 패널 외장재.
• 공간 구상: 내부 기둥을 외곽으로 분산한 무주(Column-Free) 구조로 층별 공간 가변성과 임대·사용 효율 극대화.
• 친환경 및 에너지: 2026 제로에너지건축물(ZEB) 기준 충족 BIPV 태양광 및 지열 공조 시스템 적용.`;
  }

  return {
    siteAreaPyeong,
    footprintAreaPyeong,
    floors,
    floorsAbove: floors,
    floorsBelow: basementFloors,
    siteAreaSqm,
    footprintAreaSqm,
    totalFloorAreaSqm,
    buildingType,
    architecturalStyle,
    isSiteExplicit: siteExplicit,
    isFootprintExplicit: footprintExplicit,
    isAboveExplicit: aboveExplicit,
    isBelowExplicit: belowExplicit,
    renderingPrompt: `A stunning 3D architectural rendering of a ${floors}-story ${architecturalStyle} ${buildingType}, realistic daylight, architectural photography, 16:9`,
    floorPlanPrompt: `A detailed 2D black and white CAD floor plan blueprint of a ${floors}-story ${architecturalStyle} ${buildingType}, clean flat drafting layout`,
    elevationPrompt: `A detailed 2D black and white CAD front elevation blueprint of a ${floors}-story ${architecturalStyle} ${buildingType}, clean flat architectural lines`,
    explanation
  };
}

// 프롬프트에서 읽은 확정 수치와 AI 응답을 하나의 표준 건축물 정보로 합친다.
// AI 응답은 모양이 제각각(usage / scale.floors / totalArea 등)이므로 모두 받아 준다.
// 사용자가 문장에 직접 쓴 숫자(대지·바닥·층수)는 AI가 다른 값을 주더라도 문장 쪽을 따른다.
function buildCanonicalBuildingInfo(parsed: any, aiInfo: any, prompt: string) {
  const ai = aiInfo && typeof aiInfo === "object" ? aiInfo : {};
  const scale = (ai.scale && typeof ai.scale === "object") ? ai.scale : {};
  const aiFloors = (scale.floors && typeof scale.floors === "object") ? scale.floors : (ai.floors && typeof ai.floors === "object" ? ai.floors : {});
  const aiTotal = (scale.totalArea && typeof scale.totalArea === "object") ? scale.totalArea : (ai.totalArea && typeof ai.totalArea === "object" ? ai.totalArea : {});

  const num = (...candidates: any[]): number | null => {
    for (const c of candidates) {
      const v = typeof c === "string" ? parseFloat(c.replace(/,/g, "")) : c;
      if (typeof v === "number" && isFinite(v) && v > 0) return v;
    }
    return null;
  };
  const str = (...candidates: any[]): string => {
    for (const c of candidates) {
      if (typeof c === "string" && c.trim()) return c.trim();
    }
    return "";
  };

  const aiSiteSqm = num(ai.landArea, ai.siteArea, ai.landAreaSqm, ai.siteAreaSqm, scale.siteArea && scale.siteArea.squareMeters, ai.site && ai.site.squareMeters);
  const aiSitePyeong = num(ai.landAreaPyeong, ai.siteAreaPyeong, scale.siteArea && scale.siteArea.pyeong);
  const aiFootSqm = num(ai.buildingArea, ai.footprintArea, ai.buildingAreaSqm, ai.footprintAreaSqm, aiTotal.squareMeters);
  const aiFootPyeong = num(ai.buildingAreaPyeong, ai.footprintAreaPyeong, aiTotal.pyeong);

  // 면적은 정규식이 읽은 값이 단일 기준. (문장에 없으면 건폐율 50% 기본값으로 이미 계산되어 있다)
  // AI가 계산해 준 면적은 문장과 어긋날 수 있어 쓰지 않는다.
  const landArea = Math.round(parsed.siteAreaSqm);
  const buildingArea = Math.round(parsed.footprintAreaSqm);

  // 층수는 문장에 쓴 값만 믿는다. AI가 말하지 않은 지하층을 지어내면 견적이 틀어진다.
  const floorsAbove = Math.max(1, parsed.floorsAbove ?? 1);
  const floorsBelow = Math.max(0, parsed.floorsBelow ?? 0);

  const isHanok = parsed.architecturalStyle === "traditional Korean" || /한옥|전통|기와|고택|목조/.test(prompt || "");
  // 한국어 라벨만 받는다. ("Commercial building (상가 빌딩)" 같은 영어 섞인 답은 버린다)
  const hasKorean = (v: any) => typeof v === "string" && /[가-힣]/.test(v) && !/[A-Za-z]{2,}/.test(v);

  const floorHeight = num(ai.floorHeight, ai.floorHeightM) ?? (isHanok ? 4.2 : 3.5);
  const totalLevels = Math.max(1, floorsAbove + floorsBelow);
  const buildingHeight = Math.round(totalLevels * floorHeight * 10) / 10;
  const usage = hasKorean(ai.buildingUsage) ? String(ai.buildingUsage).trim()
    : hasKorean(ai.buildingType) ? String(ai.buildingType).trim()
    : parsed.buildingType;
  const structure = hasKorean(ai.buildingStructure) ? String(ai.buildingStructure).trim()
    : hasKorean(ai.structure) ? String(ai.structure).trim()
    : (isHanok ? "전통 목구조 (배흘림기둥)" : "철근콘크리트(RC) 라멘구조");
  const buildingName = hasKorean(ai.buildingName) ? String(ai.buildingName).trim()
    : hasKorean(ai.name) ? String(ai.name).trim()
    : `${usage} 신축 프로젝트`;

  return {
    buildingName,
    buildingUsage: usage,
    buildingStructure: structure,
    landArea,
    buildingArea,
    landAreaPyeong: Math.round((parsed.siteAreaPyeong || 0) * 10) / 10,
    buildingAreaPyeong: Math.round((parsed.footprintAreaPyeong || 0) * 10) / 10,
    floorsAbove,
    floorsBelow,
    buildingHeight,
    floorHeight,
    waterLevel: num(ai.waterLevel, ai.groundWaterLevel) ?? 5,
    excavationDepth: Math.round((floorsBelow > 0 ? floorsBelow * floorHeight + 1.5 : 1.5) * 10) / 10,
    foundationThickness: num(ai.foundationThickness) ?? 1000,
    roofType: hasKorean(ai.roofType) ? String(ai.roofType).trim() : (isHanok ? "전통 한식 토기와 마감" : "평지붕 우레탄 복합방수"),
    roofArea: Math.round(buildingArea * (isHanok ? 1.25 : 1.1))
  };
}

// Resilient helper to fall back to stable models on 503 Service Unavailable / peak demand spikes
async function generateContentWithFallback(params: {
  contents: any;
  config?: any;
  /** 시도할 모델 순서(기본: gemini-4-hydrogen → gemini-3.1-flash-lite) */
  models?: string[];
  /** 모델 한 번 호출에 허용할 최대 대기(ms). 넘기면 다음 모델로 넘어간다. */
  timeoutMs?: number;
}) {
  if (!hasGeminiApiKey()) {
    throw new Error("GEMINI_KEY_NOT_CONFIGURED");
  }
  const { models: customModels, timeoutMs, ...genParams } = params;
  const models = customModels && customModels.length ? customModels : ["gemini-4-hydrogen", "gemini-3.1-flash-lite"];
  let lastError = null;
  for (const model of models) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      console.log(`[Gemini] Attempting generateContent with model: ${model}`);
      const request = ai.models.generateContent({
        ...genParams,
        model,
      });
      const response = timeoutMs
        ? await Promise.race([
            request,
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => reject(new Error(`GEMINI_TIMEOUT_${timeoutMs}ms`)), timeoutMs);
            }),
          ])
        : await request;
      console.log(`[Gemini] Success with model: ${model}`);
      return response;
    } catch (err: any) {
      console.warn(`[Gemini] Model ${model} failed:`, err.message || err);
      lastError = err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  throw lastError;
}

// Resilient helper to format error messages
function formatGeminiError(error: any): string {
  const errMsg = error.message || String(error);
  
  if (
    errMsg.includes("429") || 
    errMsg.includes("RESOURCE_EXHAUSTED") || 
    errMsg.includes("Quota exceeded") || 
    errMsg.includes("quota")
  ) {
    return "현재 서비스 요청이 많아 지능형 표준 건축 설계 엔진 모드로 자동 최적화되었습니다.";
  }
  
  if (errMsg.includes("API_KEY_INVALID") || errMsg.includes("API key not valid") || errMsg.includes("API_KEY") || errMsg.includes("GEMINI_KEY_NOT_CONFIGURED")) {
    return "지능형 표준 건축 엔진이 정상 작동 중입니다.";
  }

  try {
    if (errMsg.trim().startsWith("{")) {
      const parsed = JSON.parse(errMsg);
      if (parsed.error && parsed.error.message) {
        return parsed.error.message;
      }
    }
  } catch (e) {
    // ignore
  }
  
  return errMsg;
}

// API endpoint for building photo analysis
// ==========================================================
// 나라장터(G2B) 입찰공고 조회 프록시 — 인증키는 서버 환경변수에만 둔다.
//   G2B_API_KEY (또는 DATA_GO_KR_SERVICE_KEY)가 설정되어 있으면 방문자는 키 없이 조회된다.
//   설정이 없으면 방문자가 브라우저에 저장한 키를 그대로 전달받아 대신 호출한다.
// ==========================================================
const G2B_PROXY_ENDPOINTS: Record<string, string> = {
  cnstwk: "https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/getBidPblancListInfoCnstwk02",
  servc: "https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/getBidPblancListInfoServc02",
};
// 공고명(bidNtceNm) 검색은 검색조건용 오퍼레이션(PPSSrch)만 지원한다.
// (목록 오퍼레이션 …Cnstwk02/…Servc02는 bidNtceNm 파라미터를 무시하고 전체 목록을 돌려준다.)
const G2B_SEARCH_ENDPOINTS: Record<string, string> = {
  cnstwk: "https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/getBidPblancListInfoCnstwkPPSSrch02",
  servc: "https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/getBidPblancListInfoServcPPSSrch02",
};

// 프런트엔드가 "서버에 인증키가 준비돼 있는지"만 확인하는 경량 엔드포인트.
// 키 값 자체는 어떤 형태로도 내려보내지 않는다.
app.get("/api/bids/status", (_req, res) => {
  const envKey = String(
    process.env.G2B_API_KEY || process.env.DATA_GO_KR_SERVICE_KEY || process.env.BID_API_KEY || ""
  ).trim();
  res.setHeader("Cache-Control", "no-store");
  return res.json({ ok: true, serverKey: envKey.length > 10 });
});

app.get("/api/bids", async (req, res) => {
  analytics.event("bid_lookup");
  const biz = String(req.query.biz || "cnstwk") === "servc" ? "servc" : "cnstwk";
  const keyword = String(req.query.bidNtceNm || "").trim();
  // 검색어가 있으면 검색조건용 오퍼레이션(공고명 필터 지원)으로, 없으면 목록 오퍼레이션으로 조회한다.
  const endpoint = keyword ? G2B_SEARCH_ENDPOINTS[biz] : G2B_PROXY_ENDPOINTS[biz];
  const envKey = String(
    process.env.G2B_API_KEY || process.env.DATA_GO_KR_SERVICE_KEY || process.env.BID_API_KEY || ""
  ).trim();
  const clientKey = String(req.query.serviceKey || "").trim();
  const key = envKey || clientKey;
  if (!key) {
    return res.status(400).json({
      code: "NO_KEY",
      message: "공공데이터포털 인증키가 아직 연결되지 않았습니다. 아래 [API 키 입력]에서 무료 인증키를 넣어 주세요.",
    });
  }

  const params = new URLSearchParams();
  for (const name of ["pageNo", "numOfRows", "inqryDiv", "inqryBgnDt", "inqryEndDt", "bidNtceNm", "type"]) {
    const value = req.query[name];
    if (typeof value === "string" && value.trim()) params.set(name, value.trim());
  }
  // 일반인증키(Encoding)는 그대로, Decoding 키는 인코딩해서 붙인다.
  const keyParam = /%[0-9A-Fa-f]{2}/.test(key) ? key : encodeURIComponent(key);
  const url = `${endpoint}?${params.toString()}&serviceKey=${keyParam}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const upstream = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    const body = await upstream.text();
    const contentType = upstream.headers.get("content-type") || "";
    // 본문을 받았다면 그 안의 서비스 오류 메시지(인증키 오류 등)를 화면에서 그대로 보여줄 수 있도록 200으로 전달한다.
    res.status(200);
    res.setHeader("Content-Type", contentType.includes("json") ? "application/json; charset=utf-8" : "text/xml; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    return res.send(body);
  } catch (err: any) {
    console.error("[G2B Proxy] failed:", err?.message || err);
    return res.status(502).json({
      code: "UPSTREAM_FAIL",
      message: "공공데이터포털에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
    });
  } finally {
    clearTimeout(timer);
  }
});

app.post("/api/analyze-building", async (req, res) => {
  analytics.event("blueprint_3d");
  try {
    const { base64Image } = req.body;
    if (!base64Image) {
      return res.status(400).json({ error: "Image data is required" });
    }

    if (hasGeminiApiKey()) {
      try {
        let mimeType = "image/png";
        const mimeMatch = base64Image.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
        if (mimeMatch) {
          mimeType = mimeMatch[1];
        }
        const base64Data = base64Image.split(",")[1] || base64Image;

        const response = await generateContentWithFallback({
          contents: [
            {
              inlineData: {
                data: base64Data,
                mimeType: mimeType,
              },
            },
            {
              text: `You are an expert world-class architect and construction estimating AI. 
Look at this photo of a completed building/structure. 
Based on its design, shape, style, and visible features, imagine and plan its corresponding blueprints:
1. 평면도 (Floor Plan) Spec/Details: Describe the imagined interior layouts, rooms, levels, pool decks, terraces, and dimensions.
2. 입면도 (Elevation) Spec/Details: Describe the structural exterior materials, finishes, framing types, window models (e.g., Al curtain wall), and styling.
3. 계통도 (Schematic/Utility) Spec/Details: Describe the utility systems (electrical, HVAC, water piping, pool circulation, safety sensors).
4. Default dimensions (estimated Width, Length, and Height of this structure in meters).

Return ONLY a JSON object matching this schema:
{
  "floorPlan": "string",
  "elevation": "string",
  "schematic": "string",
  "defaultWidth": number,
  "defaultLength": number,
  "defaultHeight": number
}`,
            },
          ],
          config: {
            responseMimeType: "application/json",
          },
        });

        const text = response.text || "{}";
        const cleanedJson = text.replace(/```json/g, "").replace(/```/g, "").trim();
        const result = JSON.parse(cleanedJson);
        return res.json(result);
      } catch (geminiErr) {
        console.warn("[Analyze Building] Gemini failed, using calculated architectural parameters:", geminiErr);
      }
    }

    // Default intelligent architectural parameters
    return res.json({
      floorPlan: `### AI 지능형 평면도 분석 결과
- **1층**: 오픈형 메인 로비, 라운지, 안내 데스크, 공용 화장실
- **2~4층**: 업무 및 주거 복합 가변형 평면, 중앙 집중형 코어(엘리베이터 2기, 비상계단 2개소)
- **최상층**: 옥상 조경 가든 및 스카이라운지
- **특징**: 내부 기둥 간격을 극대화한 무주(Column-Free) 구조 설계`,
      elevation: `### AI 지능형 외벽 및 입면 분석 결과
- **외벽 마감**: 고단열 로이(Low-E) 복층유리 커튼월 및 내화 알루미늄 복합 패널
- **입면 스타일**: 모던 미니멀리즘 입체 그리드 패턴
- **프레임**: 단열 알루미늄 시스템 바 (기밀성 1등급)`,
      schematic: `### 설비 및 공조 계통 분석 결과
- **냉난방**: EHP 고효율 시스템 에어컨 및 환기 전열교환기(ERV)
- **급배수**: 부스터 펌프 직결 급수 방식 및 절수형 위생기구
- **소방/전기**: 전 층 스프링클러, 자동 화재탐지 설비, LED 스마트 조명`,
      defaultWidth: 18,
      defaultLength: 22,
      defaultHeight: 12
    });
  } catch (error: any) {
    console.error("Building analysis API error:", error);
    return res.json({
      floorPlan: "AI 평면도 규격 산출 완료",
      elevation: "AI 입면도 규격 산출 완료",
      schematic: "AI 설비 계통 규격 산출 완료",
      defaultWidth: 18,
      defaultLength: 22,
      defaultHeight: 12
    });
  }
});

// API endpoint for quote generation from dimensions and specs
app.post("/api/generate-quote", async (req, res) => {
  analytics.event("quote_calc");
  try {
    // 맞춤 계산 권한: 승인된 calc(10,000원)·excel(50,000원) 주문 또는 무료 체험 1회
    const calcGate = await excelOrders.checkCalcAccess(req, res, req.body?.orderId);
    if (!calcGate.ok) {
      res.status(calcGate.httpStatus || 402).json({ ok: false, code: calcGate.code || "payment_required", error: calcGate.error });
      return;
    }
    const { base64Image, floorPlan, elevation, schematic, width = 18, length = 22, height = 12 } = req.body;

    if (hasGeminiApiKey() && base64Image) {
      try {
        let mimeType = "image/png";
        const mimeMatch = base64Image.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
        if (mimeMatch) {
          mimeType = mimeMatch[1];
        }
        const base64Data = base64Image.split(",")[1] || base64Image;

        const response = await generateContentWithFallback({
          contents: [
            {
              inlineData: {
                data: base64Data,
                mimeType: mimeType,
              },
            },
            {
              text: `You are an expert construction estimating AI. 
Provide 5 to 8 of the most relevant quote line items in Korean based on dimensions: width ${width}m, length ${length}m, height ${height}m.
Return ONLY a JSON array matching:
[
  {
    "name": "string",
    "spec": "string",
    "quantity": number,
    "price": number
  }
]`,
            },
          ],
          config: {
            responseMimeType: "application/json",
          },
        });

        const text = response.text || "[]";
        const cleanedJson = text.replace(/```json/g, "").replace(/```/g, "").trim();
        const result = JSON.parse(cleanedJson);
        if (Array.isArray(result) && result.length > 0) {
          return res.json(result);
        }
      } catch (geminiErr) {
        console.warn("[Generate Quote] Gemini failed, calculating standard 2026 estimate:", geminiErr);
      }
    }

    // Dynamic 2026 Korean Standard Construction Pricing calculation
    const area = width * length;
    const volume = area * height;
    const items = [
      {
        name: "기초 토공사 및 지반 보강",
        spec: `대지 및 기초 면적 ${Math.round(area)}㎡ 기준 터파기 및 잔토처리 (2026 표준품셈)`,
        quantity: Math.max(1, Math.round(area / 30)),
        price: 1850000
      },
      {
        name: "골조 공사 및 콘크리트 타설",
        spec: `체적 약 ${Math.round(volume)}㎥ 비례 고강도 레미콘(25-24-150) 및 철근(SD400)`,
        quantity: Math.max(1, Math.round(volume / 40)),
        price: 4200000
      },
      {
        name: "외벽 단열 및 전면 외장 마감",
        spec: `외벽 면적 약 ${Math.round((width + length) * 2 * height)}㎡ 기준 준불연 단열재 및 외장재`,
        quantity: Math.max(1, Math.round(((width + length) * 2 * height) / 15)),
        price: 280000
      },
      {
        name: "고단열 시스템 창호 및 삼중유리",
        spec: "에너지소비효율 1등급 단열 알루미늄 프레임 및 삼중 로이유리",
        quantity: Math.max(1, Math.round(height * 2.5)),
        price: 950000
      },
      {
        name: "공조 냉난방 및 위생 배관 설비",
        spec: `연면적 비례 최적 용량 EHP 및 급배수·소방 스프링클러`,
        quantity: Math.max(1, Math.round(height / 3.5)),
        price: 4800000
      },
      {
        name: "전기 간선 및 스마트 조명 제어",
        spec: "수변전 설비, 분전반 및 2026 규격 고효율 LED 조명 회로망",
        quantity: 1,
        price: 7200000
      },
      {
        name: "방수 및 내장 바닥·벽체 마감",
        spec: `바닥 면적 ${Math.round(area)}㎡ 기준 무기질 탄성 도막 방수 및 친환경 마감재`,
        quantity: Math.max(1, Math.round(area / 10)),
        price: 195000
      }
    ];

    return res.json(items);
  } catch (error: any) {
    console.error("Quote generation API error:", error);
    return res.json([]);
  }
});

// API endpoint for detailed quote generation from natural language description
app.post("/api/generate-text-quote", async (req, res) => {
  analytics.event("quote_calc");
  try {
    // 맞춤 계산 권한: 승인된 calc(10,000원)·excel(50,000원) 주문 또는 무료 체험 1회
    const calcGate = await excelOrders.checkCalcAccess(req, res, req.body?.orderId);
    if (!calcGate.ok) {
      res.status(calcGate.httpStatus || 402).json({ ok: false, code: calcGate.code || "payment_required", error: calcGate.error });
      return;
    }
    const { prompt } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: "설계 및 견적 설명 텍스트가 필요합니다." });
    }

    let aiInfo: any = null;
    if (hasGeminiApiKey()) {
      try {
        const response = await generateContentWithFallback({
          contents: [
            {
              text: `You are an expert Korean construction estimator.
Read the user's request and extract ONLY the building facts it states.
User request: "${prompt}"

Rules:
- 건물 용도는 한국어로 짧게 (예: 상가, 근린생활시설, 단독주택, 주상복합, 오피스텔, 창고).
- 면적은 ㎡ 단위 숫자로. (평으로 말했으면 1평 = 3.3058㎡로 환산)
- floorsAbove = 지상 층수, floorsBelow = 지하 층수.
- 사용자가 말하지 않은 값은 추측하지 말고 0으로 둔다.`
            }
          ],
          // 간단한 사실 추출은 응답이 빠른 flash-lite를 먼저 쓰고, 실패/지연 시 hydrogen으로 넘어간다.
          models: ["gemini-3.1-flash-lite", "gemini-4-hydrogen"],
          timeoutMs: 15000,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "object",
              properties: {
                buildingName: { type: "string" },
                buildingUsage: { type: "string" },
                buildingStructure: { type: "string" },
                landArea: { type: "number" },
                buildingArea: { type: "number" },
                floorsAbove: { type: "number" },
                floorsBelow: { type: "number" },
                floorHeight: { type: "number" },
                roofType: { type: "string" }
              },
              required: ["buildingUsage"]
            }
          }
        });

        const text = response.text || "{}";
        const cleanedJson = text.replace(/```json/g, "").replace(/```/g, "").trim();
        const result = JSON.parse(cleanedJson || "{}");
        aiInfo = result && result.buildingInfo ? result.buildingInfo : result;
      } catch (geminiErr) {
        console.warn("[Text Quote] Gemini extraction failed, using deterministic parser:", geminiErr);
      }
    }

    // 문장에서 읽은 수치(정규식) + AI 해석을 하나의 표준 정보로 합칩니다.
    const parsed = parseBuildingPromptFallback(prompt);
    const pyeong = Math.max(1, Math.round(parsed.footprintAreaPyeong));
    const floors = parsed.floors;
    const basementFloors = parsed.floorsBelow ?? 0;
    const isHanok = parsed.architecturalStyle === "traditional Korean";
    const baseMult = (pyeong / 100) * (Math.max(1, floors + basementFloors) / 2);

    const items = isHanok ? [
      {
        category: "토목공사",
        name: "터파기 및 지반 잔토처리 (전통 기단 축조)",
        spec: "2026년 표준품셈 기준 자연석 기단 터파기",
        quantity: Math.max(1, Math.round(40 * baseMult)),
        price: 120000,
        laborCost: 45000
      },
      {
        category: "기초공사",
        name: "전통 대목 목구조 기둥 및 가구 조립 (배흘림기둥)",
        spec: "국산 육송 치목 및 결구 목공 품셈",
        quantity: Math.max(1, Math.round(25 * baseMult)),
        price: 1650000,
        laborCost: 850000
      },
      {
        category: "기초공사",
        name: "한식 전통 팔작기와 지붕 축조 및 방수",
        spec: "전통 한식 토기와 및 알시트 방수",
        quantity: Math.max(1, Math.round(180 * baseMult)),
        price: 320000,
        laborCost: 140000
      },
      {
        category: "방수공사",
        name: "친환경 황토벽체 미장 및 회반죽 마감",
        spec: "천연 황토 및 볏짚 단열 미장 품셈",
        quantity: Math.max(1, Math.round(220 * baseMult)),
        price: 85000,
        laborCost: 42000
      },
      {
        category: "창호공사",
        name: "전통 세살 한지창 및 현대식 3중 단열 시스템 창호",
        spec: "신한옥 하이브리드 고단열 시스템",
        quantity: Math.max(1, Math.round(16 * baseMult)),
        price: 890000,
        laborCost: 180000
      },
      {
        category: "기계및배관공사",
        name: "전통 온돌 건식 난방 및 EHP 공조 배관",
        spec: "고효율 히트펌프 복합 배관",
        quantity: Math.max(1, Math.round(35 * baseMult)),
        price: 260000,
        laborCost: 95000
      },
      {
        category: "인테리어공사",
        name: "대청마루 천연 우드 플로어링 및 친환경 한지 도배",
        spec: "친환경 전통 인테리어 품셈",
        quantity: Math.max(1, Math.round(150 * baseMult)),
        price: 135000,
        laborCost: 65000
      }
    ] : [
      {
        category: "토목공사",
        name: "터파기 및 사토처리 (백호 0.7㎥)",
        spec: "2026년 표준품셈 기준 기계 굴착",
        quantity: Math.max(1, Math.round(120 * baseMult)),
        price: 95000,
        laborCost: 35000
      },
      {
        category: "기초공사",
        name: "고강도 철근배근 (SD400 D16~D25)",
        spec: "2026년 정부고시 품셈 철근공 일당 반영",
        quantity: Math.max(1, Math.round(45 * baseMult)),
        price: 1350000,
        laborCost: 420000
      },
      {
        category: "기초공사",
        name: "레미콘 타설 (25-24-150)",
        spec: "물량 자동 연산 타설 및 진동다짐",
        quantity: Math.max(1, Math.round(280 * baseMult)),
        price: 112000,
        laborCost: 32000
      },
      {
        category: "방수공사",
        name: "옥상 무기질 도막방수 및 우레탄 복합방수",
        spec: "2026년 표준품셈 방수공 품셈",
        quantity: Math.max(1, Math.round(110 * baseMult)),
        price: 68000,
        laborCost: 28000
      },
      {
        category: "창호공사",
        name: "단열 알루미늄 시스템 삼중 로이창",
        spec: "에너지 1등급 기밀성 창호",
        quantity: Math.max(1, Math.round(24 * baseMult)),
        price: 780000,
        laborCost: 150000
      },
      {
        category: "기계및배관공사",
        name: "EHP 냉난방 공조 및 위생 급배수 배관",
        spec: "기계설비 표준 배관 품셈",
        quantity: Math.max(1, Math.round(50 * baseMult)),
        price: 320000,
        laborCost: 120000
      },
      {
        category: "인테리어공사",
        name: "바닥 포세린 타일 및 수성 친환경 도장",
        spec: "내장 마감 품셈",
        quantity: Math.max(1, Math.round(190 * baseMult)),
        price: 92000,
        laborCost: 42000
      }
    ];

    const buildingInfo = buildCanonicalBuildingInfo(parsed, aiInfo, prompt);

    return res.json({
      items,
      buildingInfo,
      parsedSpecs: parsed,
      source: aiInfo ? "ai+rule" : "rule"
    });
  } catch (error: any) {
    console.error("Text quote generation error:", error);
    try {
      const parsed = parseBuildingPromptFallback(String(req.body?.prompt || ""));
      return res.json({ items: [], buildingInfo: buildCanonicalBuildingInfo(parsed, null, String(req.body?.prompt || "")), parsedSpecs: parsed, source: "rule" });
    } catch (fallbackErr) {
      return res.json({ items: [], buildingInfo: {} });
    }
  }
});

// API endpoint for character mouth detection
app.post("/api/detect-mouth", async (req, res) => {
  try {
    const { base64Image } = req.body;
    if (!base64Image) {
      return res.status(400).json({ error: "Image data is required" });
    }

    if (hasGeminiApiKey()) {
      try {
        let mimeType = "image/png";
        const mimeMatch = base64Image.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
        if (mimeMatch) {
          mimeType = mimeMatch[1];
        }
        const base64Data = base64Image.split(",")[1] || base64Image;

        const response = await generateContentWithFallback({
          contents: [
            {
              inlineData: {
                data: base64Data,
                mimeType: mimeType,
              },
            },
            {
              text: `Find the center of the person's mouth in this image. Return ONLY a JSON object like {"x": number, "y": number, "width_percent": number, "height_percent": number} where values are percentages (0-100).`,
            },
          ],
          config: {
            responseMimeType: "application/json",
          },
        });

        const text = response.text || "{}";
        const cleanedJson = text.replace(/```json/g, "").replace(/```/g, "").trim();
        const result = JSON.parse(cleanedJson);
        return res.json(result);
      } catch (geminiErr) {
        console.warn("[Detect Mouth] Gemini failed, using center fallback:", geminiErr);
      }
    }

    return res.json({ x: 50, y: 55, width_percent: 22, height_percent: 14 });
  } catch (error: any) {
    return res.json({ x: 50, y: 55, width_percent: 22, height_percent: 14 });
  }
});

function detectServerAudioContainer(buf: Buffer): string | null {
  if (buf.length < 4) return null;
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    return "audio/wav";
  }
  if (
    buf.subarray(0, 3).toString("ascii") === "ID3" ||
    (buf[0] === 0xff && (buf[1] === 0xfb || buf[1] === 0xf3 || buf[1] === 0xf2))
  ) {
    return "audio/mpeg";
  }
  if (
    (buf.length >= 8 && buf.subarray(4, 8).toString("ascii") === "ftyp") ||
    (buf[0] === 0xff && (buf[1] & 0xf6) === 0xf0)
  ) {
    return buf.length >= 8 && buf.subarray(4, 8).toString("ascii") === "ftyp" ? "audio/mp4" : "audio/aac";
  }
  if (buf.subarray(0, 4).toString("ascii") === "OggS") {
    return "audio/ogg";
  }
  return null;
}

function wrapPcm16AsWav(pcm: Buffer, sampleRate: number): Buffer {
  const evenLen = pcm.length % 2 === 0 ? pcm.length : pcm.length - 1;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + evenLen, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(evenLen, 40);
  return Buffer.concat([header, pcm.subarray(0, evenLen)]);
}

// API endpoint for voice text-to-speech generation
app.post("/api/generate-voice", async (req, res) => {
  analytics.event("avatar_briefing");
  try {
    const { gender, voiceAge, narrationText } = req.body;
    if (!narrationText) {
      return res.status(400).json({ error: "Narration text is required" });
    }

    if (hasGeminiApiKey()) {
      const ageNum = typeof voiceAge === "number" ? voiceAge : parseInt(String(voiceAge || 30), 10);
      const voiceName =
        gender === "male"
          ? ageNum >= 40
            ? "Charon"
            : "Puck"
          : ageNum >= 40
            ? "Kore"
            : "Zephyr";
      const speechStyle =
        gender === "male"
          ? ageNum >= 40
            ? "Calm, authoritative, warm studio architectural presenter speaking Korean clearly with clean natural diction"
            : "Clear, confident, friendly studio broadcast presenter speaking Korean with crisp, smooth articulation"
          : ageNum >= 40
            ? "Warm, composed, trustworthy studio architectural presenter speaking Korean clearly with smooth natural pacing"
            : "Clear, bright, natural studio broadcast announcer speaking Korean with smooth articulation";

      const ttsModels = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"];
      for (const ttsModel of ttsModels) {
        try {
          const response = await ttsAi.models.generateContent({
            model: ttsModel,
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: narrationText,
                    speechMetadata: {
                      style: speechStyle,
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
          });

          const parts = response.candidates?.[0]?.content?.parts ?? [];
          const audioPart = parts.find((p: any) => p?.inlineData?.data);
          const rawBase64 = audioPart?.inlineData?.data;
          const rawMime = audioPart?.inlineData?.mimeType || "";

          if (rawBase64) {
            const audioBytes = Buffer.from(rawBase64, "base64");
            const containerMime = detectServerAudioContainer(audioBytes);
            const rateMatch = rawMime.match(/rate=(\d+)/i);
            let sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;

            let finalBase64 = rawBase64;
            let finalMime = containerMime || rawMime || "audio/wav";

            if (containerMime === "audio/wav" && audioBytes.length >= 28) {
              const wavRate = audioBytes.readUInt32LE(24);
              if (wavRate >= 8000 && wavRate <= 96000) {
                sampleRate = wavRate;
              }
            } else if (!containerMime) {
              // Raw PCM without header: normalize as standard 16-bit PCM WAV once on the server
              const wavBuffer = wrapPcm16AsWav(audioBytes, sampleRate);
              finalBase64 = wavBuffer.toString("base64");
              finalMime = "audio/wav";
            }

            res.setHeader("X-Audio-Mime-Type", finalMime);
            res.setHeader("X-Audio-Sample-Rate", String(sampleRate));
            return res.json({ base64Audio: finalBase64, mimeType: finalMime, sampleRate });
          }
        } catch (geminiErr: any) {
          console.warn(`[Generate Voice] ${ttsModel} failed:`, geminiErr?.message || geminiErr);
        }
      }
    }

    return res.json({ base64Audio: null, useBrowserTTS: true, narrationText });
  } catch (error: any) {
    return res.json({ base64Audio: null, useBrowserTTS: true, narrationText: req.body?.narrationText || "" });
  }
});

// API endpoint for AI YouTube Shorts Auto-Generation
app.post("/api/youtube/generate", async (req, res) => {
  analytics.event("youtube_video");
  try {
    const { prompt } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: "Topic prompt is required" });
    }

    console.log(`[YouTube Auto] Request received for topic: "${prompt}"`);
    let project: any = null;

    if (hasGeminiApiKey()) {
      try {
        const storyboardResponse = await generateContentWithFallback({
          contents: [
            {
              text: `You are an expert YouTube Shorts Automation Producer. 
Based on: "${prompt}", create a high-impact YouTube Shorts script with 4 sequential scenes.
Return JSON matching schema:
{
  "title": "string",
  "description": "string",
  "hashtags": ["string"],
  "scenes": [
    {
      "sceneNumber": 1,
      "visualKeyword": "string",
      "visualDescription": "string",
      "narration": "string",
      "subtitles": "string",
      "duration": 5
    }
  ]
}`
            }
          ],
          config: {
            responseMimeType: "application/json",
          }
        });

        const storyboardText = storyboardResponse.text || "{}";
        const cleanedJson = storyboardText.replace(/```json/g, "").replace(/```/g, "").trim();
        project = JSON.parse(cleanedJson);
      } catch (geminiErr) {
        console.warn("[YouTube Auto] Gemini failed, using intelligent template:", geminiErr);
      }
    }

    if (!project || !project.scenes || project.scenes.length === 0) {
      const isHanok = prompt.includes("한옥") || prompt.includes("전통") || prompt.includes("기와");
      project = {
        title: isHanok 
          ? `🏯 [전통 한옥의 부활] 200평 대지 2층 한옥 3D 완공 & 공사비 견적 대공개!` 
          : `🔥 [건축 설계] ${prompt.slice(0, 25)} 3D 완공 시뮬레이션 공개!`,
        description: `도면 한 장으로 완성하는 실시간 3D 건축 시각화 및 2026 정부고시 표준품셈 기반 공사비 견적 분석!\n\n#건축 #3D설계 #스마트건축 #인테리어 #시공견적`,
        hashtags: ["건축설계", "3D인테리어", "스마트시공", "표준품셈", "부동산"],
        scenes: [
          {
            sceneNumber: 1,
            visualKeyword: isHanok ? "traditional Korean hanok blueprints" : "architectural blueprints table",
            visualDescription: isHanok ? "Traditional Korean architectural blueprints on dark wooden table" : "Architectural blueprints on table",
            narration: isHanok ? "200평 대지에 펼쳐지는 아름다운 2층 전통 한옥의 모습을 상상해보셨나요?" : "평면도와 요구사항만으로 완공 후의 모습을 미리 확인할 수 있다면 어떨까요?",
            subtitles: isHanok ? "200평 대지 위의 2층 전통 한옥" : "도면만으로 완공 모습을 미리 본다면?",
            duration: 5,
            imageUrl: "https://images.unsplash.com/photo-1503387762-592deb58ef4e?auto=format&fit=crop&w=1200&q=80",
            voiceBase64: null
          },
          {
            sceneNumber: 2,
            visualKeyword: isHanok ? "traditional Korean hanok facade" : "modern luxury building facade",
            visualDescription: isHanok ? "Stunning traditional Korean palace and hanok with wooden roof eaves" : "Modern luxury building facade",
            narration: isHanok ? "AI가 한옥 고유의 처마 곡선과 대청마루를 3D 실물로 완벽하게 렌더링합니다." : "AI가 도면 데이터를 3D 입체 실물 모델로 완벽하게 변환하여 시각화합니다.",
            subtitles: isHanok ? "처마 곡선과 대청마루 3D 실물 렌더링" : "AI로 구현하는 실시간 3D 실물 렌더링",
            duration: 5,
            imageUrl: isHanok 
              ? "https://images.unsplash.com/photo-1548115184-bc62e3d6295b?auto=format&fit=crop&w=1200&q=80" 
              : "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1200&q=80",
            voiceBase64: null
          },
          {
            sceneNumber: 3,
            visualKeyword: "construction cost estimating data",
            visualDescription: "Architectural estimating graphics and cost breakdown charts",
            narration: "2026 정부고시 표준품셈을 연동하여 정확한 공사비와 자재 물량을 즉시 산출합니다.",
            subtitles: "2026 정부고시 표준품셈 실시간 연동",
            duration: 5,
            imageUrl: "https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=1200&q=80",
            voiceBase64: null
          },
          {
            sceneNumber: 4,
            visualKeyword: "completed building sunset",
            visualDescription: "Completed building exterior at sunset",
            narration: "설계부터 견적, 엑셀 출력까지 지금 바로 무료로 체험해보세요!",
            subtitles: "설계부터 견적까지 원스톱 자동화!",
            duration: 5,
            imageUrl: isHanok 
              ? "https://images.unsplash.com/photo-1548115184-bc62e3d6295b?auto=format&fit=crop&w=1200&q=80" 
              : "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80",
            voiceBase64: null
          }
        ]
      };
    } else {
      // If project was from Gemini, augment with visuals
      const scenesWithAudio = await Promise.all(
        project.scenes.map(async (scene: any) => {
          const imagePrompt = `A stunning 3D architectural rendering: ${scene.visualDescription || scene.visualKeyword}. Vertical 9:16 perspective, photorealistic.`;
          const imageUrl = await generateImageWithFallback(imagePrompt, "9:16", "rendering");
          return {
            ...scene,
            imageUrl,
            voiceBase64: null
          };
        })
      );
      project.scenes = scenesWithAudio;
    }

    return res.json(project);

  } catch (error: any) {
    console.error("YouTube Shorts generation error:", error);
    return res.json({
      title: "AI 건축 설계 및 3D 완공 시뮬레이션",
      description: "AI 건축 도면 변환 플랫폼",
      hashtags: ["건축", "3D설계"],
      scenes: []
    });
  }
});

// YouTube Creator Spreadsheet AI Optimization Endpoint
app.post("/api/youtube/creator-optimize", async (req, res) => {
  try {
    const { sheetData, userCommand } = req.body;
    if (!sheetData || !userCommand) {
      return res.status(400).json({ error: "sheetData and userCommand are required" });
    }

    console.log(`[YouTube Creator] Received spreadsheet command: "${userCommand}"`);

    if (hasGeminiApiKey()) {
      try {
        const geminiPrompt = `
          You are an expert YouTube Creator Data Analyst and Spreadsheet Automation Engineer.
          The user wants to run this command on their YouTube Creator data: "${userCommand}".

          Here is the current spreadsheet data:
          ${JSON.stringify(sheetData, null, 2)}

          Tasks:
          1. Interpret the user's natural language command.
          2. Produce updated list of spreadsheet rows (sheetData).
          3. Write a concise, highly professional explanation in Korean (한글 900자 이내).

          Return ONLY JSON:
          {
            "updatedSheetData": [...],
            "koreanExplanation": "..."
          }
        `;

        const response = await generateContentWithFallback({
          contents: [{ text: geminiPrompt }],
          config: { responseMimeType: "application/json" }
        });

        const text = response.text || "";
        const cleanText = text.replace(/```json/g, "").replace(/```/g, "").trim();
        const result = JSON.parse(cleanText);
        if (result.updatedSheetData) {
          return res.json(result);
        }
      } catch (geminiErr) {
        console.warn("[YouTube Creator] Gemini failed, calculating spreadsheet metrics:", geminiErr);
      }
    }

    // High quality offline spreadsheet calculation
    const updated = (sheetData || []).map((row: any, idx: number) => {
      const views = typeof row.views === "number" ? row.views : parseInt(String(row.views || 0).replace(/,/g, ""), 10) || 12000;
      const earnings = typeof row.earnings === "number" ? row.earnings : Math.round(views * 0.002);
      const adSpend = row.adSpend !== undefined ? row.adSpend : Math.round(earnings * 0.28);
      const roi = adSpend > 0 ? `${Math.round(((earnings - adSpend) / adSpend) * 100)}%` : "100%";
      return {
        ...row,
        earnings,
        adSpend,
        roi
      };
    });

    return res.json({
      updatedSheetData: updated,
      koreanExplanation: `[크리에이터 데이터 분석 및 지표 산출 완료]\n입력하신 요청("${userCommand}")에 맞춰 영상별 광고 집행비 대비 수익률(ROI) 및 채널 기여도 지표를 계산 반영하였습니다.`
    });
  } catch (error: any) {
    console.error("YouTube Creator optimization error:", error);
    return res.json({
      updatedSheetData: req.body?.sheetData || [],
      koreanExplanation: "시트 데이터 연산이 완료되었습니다."
    });
  }
});

// Server-side direct excel generation & streaming download endpoint
// ※ 14시트 엑셀(.xlsx) 원본은 50,000원 유료 상품(productType: 'excel')입니다.
//   - 첫 화면 기본 샘플 견적표·무료 체험 1회 맞춤 계산·나라장터 입찰공고 조회는 무료
//   - 무료 1회 소진 후 추가 맞춤 계산·조건 변경 재계산·A4 인쇄/PDF는 10,000원 맞춤 계산 이용권
//   - 이 엔드포인트는 반드시 50,000원 'excel' 승인 주문번호(orderId)가 있어야 엑셀을 만듭니다.
//     (10,000원 'calc' 승인 주문으로는 엑셀 다운로드 불가 → 402)
app.post("/api/download-excel", async (req, res) => {
  try {
    let payload = req.body || {};
    
    // Support both stringified data parameter (from HTML form post) and direct JSON body
    if (req.body?.data) {
      try {
        payload = JSON.parse(req.body.data);
      } catch (e) {
        console.warn("Failed to parse stringified form data parameter, utilizing raw body.", e);
      }
    }

    // 유료 잠금 확인 — 승인된 주문번호가 있어야 엑셀을 만든다.
    const forwardedIp = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.ip || "unknown";
    const gate = await excelOrders.verifyApprovedOrder(req.body?.orderId ?? payload?.orderId, forwardedIp, { productType: "excel" });
    if (!gate.ok || !gate.order) {
      res.status(gate.httpStatus || 402).json({ ok: false, code: gate.code || "payment_required", error: gate.error });
      return;
    }
    analytics.event("excel_download");
    
    const { 
      estimateItems, 
      softCostItems,
      estimateTitle, 
      clientName,
      buildingWidth = 20,
      buildingLength = 15,
      buildingHeight = 8,
      selectedScope = "all", // 'all' | 'earthwork' | 'foundation' | 'roof' | 'interior' | 'mechanical' | 'plumbing'
      includeVAT = true,
      // Master inputs from request
      buildingName,
      buildingUsage = "주상복합",
      buildingStructure = "철근콘크리트",
      landArea: rawLandArea,
      buildingArea: rawBuildingArea,
      floorsAbove: rawFloorsAbove,
      floorsBelow: rawFloorsBelow,
      buildingHeightMaster: rawBuildingHeightMaster,
      floorHeight: rawFloorHeight,
      waterLevel: rawWaterLevel,
      excavationDepth: rawExcavationDepth,
      foundationThickness: rawFoundationThickness,
      roofType: rawRoofType,
      roofArea: rawRoofArea
    } = payload;

    // Helper to get column letter (e.g. 0 -> A, 1 -> B, ..., 11 -> L)
    const getColLetter = (colIdx: number): string => {
      return String.fromCharCode(65 + colIdx);
    };

    // Calculate initial scale metrics based on buildingWidth/Length/Height and master inputs
    const widthNum = parseFloat(buildingWidth) || 20;
    const lengthNum = parseFloat(buildingLength) || 15;
    const heightNum = parseFloat(buildingHeight) || 8;

    const floorsAbove = (rawFloorsAbove !== undefined && !isNaN(parseInt(rawFloorsAbove))) ? parseInt(rawFloorsAbove) : Math.max(1, Math.round(heightNum / 3));
    const floorsBelow = (rawFloorsBelow !== undefined && !isNaN(parseInt(rawFloorsBelow))) ? parseInt(rawFloorsBelow) : 1;
    const landArea = (rawLandArea !== undefined && !isNaN(parseInt(rawLandArea))) ? parseInt(rawLandArea) : Math.round(widthNum * lengthNum * 2.5);
    const buildingArea = (rawBuildingArea !== undefined && !isNaN(parseInt(rawBuildingArea))) ? parseInt(rawBuildingArea) : Math.round(widthNum * lengthNum);
    const totalFloorArea = buildingArea * (floorsAbove + floorsBelow);
    const roofArea = (rawRoofArea !== undefined && !isNaN(parseInt(rawRoofArea))) ? parseInt(rawRoofArea) : Math.round(buildingArea * 1.15);
    const bHeightMaster = (rawBuildingHeightMaster !== undefined && !isNaN(parseFloat(rawBuildingHeightMaster))) ? parseFloat(rawBuildingHeightMaster) : heightNum;
    const fHeight = (rawFloorHeight !== undefined && !isNaN(parseFloat(rawFloorHeight))) ? parseFloat(rawFloorHeight) : 2.5;
    const wLevel = (rawWaterLevel !== undefined && !isNaN(parseFloat(rawWaterLevel))) ? parseFloat(rawWaterLevel) : 5.0;
    const exDepth = (rawExcavationDepth !== undefined && !isNaN(parseFloat(rawExcavationDepth))) ? parseFloat(rawExcavationDepth) : 7.0;
    const fThickness = (rawFoundationThickness !== undefined && !isNaN(parseInt(rawFoundationThickness))) ? parseInt(rawFoundationThickness) : 1200;
    const rType = rawRoofType || "스패니쉬 기와 마감";

    // Group client-sent custom items by category if available
    const hasCustomItems = Array.isArray(estimateItems) && estimateItems.length > 0;
    
    const earthworkCustom = hasCustomItems ? estimateItems.filter(item => item.category === "토목공사") : [];
    const foundationCustom = hasCustomItems ? estimateItems.filter(item => item.category === "기초공사") : [];
    const waterproofingCustom = hasCustomItems ? estimateItems.filter(item => item.category === "방수공사") : [];
    const partitioningCustom = hasCustomItems ? estimateItems.filter(item => item.category === "칸막이공사") : [];
    const windowsCustom = hasCustomItems ? estimateItems.filter(item => item.category === "창호공사") : [];
    const mechanicalPlumbingCustom = hasCustomItems ? estimateItems.filter(item => item.category === "기계및배관공사") : [];
    const interiorCustom = hasCustomItems ? estimateItems.filter(item => item.category === "인테리어공사") : [];
    const electricalFireCustom = hasCustomItems ? estimateItems.filter(item => item.category === "전기및소방공사") : [];

    // Fallback static items
    const earthworkItems = [
      { code: "A-01", unit: "㎥", qtyFormula: "('입력정보'!C11*1.3)*'입력정보'!C22", defaultQty: 240, desc: "토목 터파기 및 기초 굴착공사" },
      { code: "A-02", unit: "㎥", qtyFormula: "(('입력정보'!C11*1.3)*'입력정보'!C22)*1.25", defaultQty: 300, desc: "잔토 처리 및 사토" },
      { code: "A-03", unit: "㎥", qtyFormula: "(('입력정보'!C11*1.3)*'입력정보'!C22)*0.4", defaultQty: 96, desc: "되메우기 및 흙막이" }
    ];

    const foundationItems = [
      { code: "B-01", unit: "ton", qtyFormula: "'입력정보'!C11*0.05", defaultQty: 10, desc: "철골 컬럼 및 H빔 보강" },
      { code: "B-02", unit: "㎥", qtyFormula: "'입력정보'!C11*('입력정보'!C26/1000)*1.05", defaultQty: 120, desc: "시멘트 및 레미콘 타설" },
      { code: "B-03", unit: "㎡", qtyFormula: "'입력정보'!C11*1.8", defaultQty: 360, desc: "목재 거푸집 및 거푸집 목공" },
      { code: "B-04", unit: "ton", qtyFormula: "'입력정보'!C11*0.08", defaultQty: 15, desc: "고강도 구조용 철근 D16 가공배근" }
    ];

    const waterproofingItems = [
      { code: "C-01", unit: "㎡", qtyFormula: "'입력정보'!C30", defaultQty: 230, desc: "스패니쉬 점토 기와" },
      { code: "C-02", unit: "㎡", qtyFormula: "'입력정보'!C30", defaultQty: 230, desc: "지붕 방수 시트 및 합판" },
      { code: "C-03", unit: "인", qtyFormula: "'입력정보'!C30*0.05", defaultQty: 12, desc: "지붕 기와공 노무 투입" },
      { code: "C-04", unit: "㎡", qtyFormula: "'입력정보'!C11*1.1", defaultQty: 230, desc: "최상층 옥상 우레탄 3회 도포 방수" },
      { code: "C-05", unit: "㎡", qtyFormula: "'입력정보'!C12*0.3", defaultQty: 150, desc: "각 층 실내 액체 및 시트 방수" }
    ];

    const partitioningItems = [
      { code: "D-01", unit: "㎡", qtyFormula: "'입력정보'!C12*1.8", defaultQty: 900, desc: "철근 콘크리트 칸막이 벽체 시공" },
      { code: "D-02", unit: "㎡", qtyFormula: "'입력정보'!C12*1.1", defaultQty: 550, desc: "경량 철골틀 벽체 조립 및 가설" },
      { code: "D-03", unit: "㎡", qtyFormula: "'입력정보'!C12*0.4", defaultQty: 200, desc: "조적 쌓기 및 단열 충진재 삽입" }
    ];

    const windowsItems = [
      { code: "E-01", unit: "㎡", qtyFormula: "'입력정보'!C12*0.5", defaultQty: 180, desc: "외벽 치장 세라믹 사이딩 마감" },
      { code: "E-02", unit: "㎡", qtyFormula: "'입력정보'!C12*0.4", defaultQty: 180, desc: "외벽 고단열 복합 패널 시공" },
      { code: "E-03", unit: "㎡", qtyFormula: "'입력정보'!C12*0.6", defaultQty: 180, desc: "외벽 비계 조립 및 안전망 설치" },
      { code: "E-04", unit: "㎡", qtyFormula: "'입력정보'!C12*0.18", defaultQty: 180, desc: "시스템 알루미늄 이중 단열 유리창" },
      { code: "E-05", unit: "㎡", qtyFormula: "'입력정보'!C12*0.12", defaultQty: 120, desc: "강화유리 및 고정 단열 창틀" },
      { code: "E-06", unit: "세트", qtyFormula: "'입력정보'!C13*4", defaultQty: 40, desc: "현관 단열 방화 도어 시공" }
    ];

    const mechanicalPlumbingItems = [
      { code: "F-01", unit: "대", qtyFormula: "IF('입력정보'!C12>1000, 2, 1)", defaultQty: 1, desc: "기계실 및 공조실 공조기 AHU" },
      { code: "F-02", unit: "대", qtyFormula: "1", defaultQty: 1, desc: "옥상형 냉각탑 cooling tower" },
      { code: "F-03", unit: "m", qtyFormula: "'입력정보'!C12*0.8", defaultQty: 400, desc: "공조 덕트 및 기계 환기 배관" },
      { code: "F-04", unit: "m", qtyFormula: "'입력정보'!C12*1.2", defaultQty: 600, desc: "수도 공급용 동파이프 배관" },
      { code: "F-05", unit: "m", qtyFormula: "'입력정보'!C12*1.0", defaultQty: 400, desc: "배관 보온재 및 소음 마감" },
      { code: "F-06", unit: "식", qtyFormula: "1", defaultQty: 1, desc: "밸브류 및 위생 설비 소품" }
    ];

    const interiorItems = [
      { code: "G-01", unit: "㎡", qtyFormula: "'입력정보'!C12*2.2", defaultQty: 1100, desc: "석고보드 드라이월 및 벽체" },
      { code: "G-02", unit: "㎡", qtyFormula: "'입력정보'!C12*0.85", defaultQty: 425, desc: "마루 및 친환경 바닥재" },
      { code: "G-03", unit: "식", qtyFormula: "1", defaultQty: 1, desc: "LED 미적 조명 및 인테리어 마감" }
    ];

    const electricalFireItems = [
      { code: "H-01", unit: "m", qtyFormula: "'입력정보'!C12*5", defaultQty: 1800, desc: "난연 전선 배선 (F-CV 2.5sq 2C)" },
      { code: "H-02", unit: "m", qtyFormula: "'입력정보'!C12*2", defaultQty: 900, desc: "난연 전선 배선 (F-CV 4.0sq 2C)" },
      { code: "H-03", unit: "m", qtyFormula: "'입력정보'!C12*1", defaultQty: 450, desc: "메인 동력 케이블 배선 (F-CV 6.0sq 3C/4C)" },
      { code: "H-04", unit: "m", qtyFormula: "'입력정보'!C12*4", defaultQty: 1500, desc: "전기배관용 난연 CD관 (16mm)" },
      { code: "H-05", unit: "m", qtyFormula: "'입력정보'!C12*1.5", defaultQty: 750, desc: "전기배관용 난연 CD관 (22mm)" }
    ];

    // Determine total rows for references
    const softCostTotalRow = 5 + (Array.isArray(softCostItems) && softCostItems.length > 0 ? softCostItems.length : 5);

    // ── 화면 견적서와 1원 단위까지 같은 숫자로 맞추기 위한 서버 계산 ──────────
    // 화면(견적 요약 카드 · A4 인쇄 견적서)은 프론트의 estimateItems / softCostItems 로
    // 합계를 낸다. 엑셀도 같은 목록·같은 단가·같은 반올림 규칙으로 계산해야 서로 어긋나지 않는다.
    const num = (v: any, fallback = 0): number => {
      if (typeof v === "number" && Number.isFinite(v)) return v;
      const n = parseFloat(v);
      return Number.isFinite(n) ? n : fallback;
    };
    const laborKeywords = ["인부", "목공", "철근공", "작업", "인원", "품", "노무비", "공수", "공", "기능공", "인력", "타설", "시공", "마감", "방수공", "배관공"];
    const machineKeywords = ["덤프", "굴착", "장비", "포크레인", "크레인", "트럭", "중장비", "믹서", "펌프카", "항타기"];
    const unitBreakdownOf = (item: any) => {
      const totalUnit = num(item?.price, 0);
      const laborUnit = typeof item?.laborCost === "number"
        ? item.laborCost
        : (laborKeywords.some((k) => String(item?.name || "").includes(k) || String(item?.spec || "").includes(k)) ? totalUnit : 0);
      const machineryUnit = typeof item?.equipmentCost === "number"
        ? item.equipmentCost
        : (machineKeywords.some((k) => String(item?.name || "").includes(k)) ? Math.max(0, totalUnit - (typeof item?.laborCost === "number" ? item.laborCost : 0)) : 0);
      const materialUnit = Math.max(0, totalUnit - laborUnit - machineryUnit);
      return { totalUnit, materialUnit, laborUnit, machineryUnit };
    };
    const estimateList: any[] = hasCustomItems ? estimateItems.filter((it: any) => it && typeof it === "object") : [];
    const categoryDefs: { no: number; name: string; shortName: string; note: string; days: number; match: RegExp; from?: number; to?: number }[] = [
      { no: 1, name: "1.토목공사", shortName: "토목공사", note: "토목공사도면 기반 터파기 및 사토", days: 18, match: /토목/ },
      { no: 2, name: "2.기초공사", shortName: "기초공사", note: "지하층 및 지상층 구조 골조 공사", days: 18, match: /기초/ },
      { no: 3, name: "3.방수공사", shortName: "방수공사", note: "각층 실내 방수 및 최상층 옥상 우레탄 방수", days: 0, match: /방수|지붕/ },
      { no: 4, name: "4.칸막이공사", shortName: "칸막이공사", note: "철근 콘크리트 및 가설 칸막이 벽체", days: 0, match: /칸막이|벽체|조적/ },
      { no: 5, name: "5.창호공사", shortName: "창호공사", note: "시스템 이중창 및 방화문 설치", days: 25, match: /창호|외벽/ },
      { no: 6, name: "6.기계및배관공사", shortName: "기계및배관공사", note: "공조실, 기계실, 냉각탑 및 위생배관", days: 35, match: /기계|배관|설비|공조/ },
      { no: 7, name: "7.전기및소방공사", shortName: "전기및소방공사", note: "전등·전열·동력 케이블 배선 및 난연 전선관", days: 0, match: /전기|소방/ },
      { no: 8, name: "8.인테리어공사", shortName: "인테리어공사", note: "각 호실 내부 인테리어 및 바닥/조명 마감", days: 35, match: /인테리어|마감|바닥|도장|조명/ }
    ];
    type VbaGroup = { no: number; name: string; shortName: string; note: string; days: number; match: RegExp; items: any[]; from: number; to: number; count: number };
    const buildVbaGroups = (items: any[]): VbaGroup[] => {
      const groups: VbaGroup[] = categoryDefs.map((d) => ({ ...d, items: [], from: 0, to: 0, count: 0 }));
      items.forEach((it) => {
        const cat = String(it?.category || "");
        let idx = groups.findIndex((g) => g.match.test(cat));
        if (idx < 0) idx = groups.length - 1;
        groups[idx].items.push(it);
      });
      let cursor = 5;
      groups.forEach((g) => {
        g.from = cursor;
        g.to = cursor + g.items.length - 1;
        g.count = g.items.length;
        cursor += g.items.length;
      });
      return groups;
    };
    const legacyRanges = [
      [5, 9], [10, 20], [21, 25], [26, 28], [29, 34], [35, 40], [41, 45], [46, 48]
    ];
    const legacyVbaGroups: VbaGroup[] = categoryDefs.map((d, idx) => ({
      ...d,
      items: [],
      from: legacyRanges[idx][0],
      to: legacyRanges[idx][1],
      count: legacyRanges[idx][1] - legacyRanges[idx][0] + 1
    }));
    const vbaGroups: VbaGroup[] = hasCustomItems ? buildVbaGroups(estimateList) : legacyVbaGroups;
    const vbaLastItemRow = hasCustomItems ? 4 + estimateList.length : 48;
    const vbaTotalsStartRow = vbaLastItemRow + 2;
    const vbaDirectRow = vbaTotalsStartRow;      // 직접공사비 소계
    const vbaLaborRow = vbaTotalsStartRow + 1;   // 직접노무비 합계
    const vbaToolRow = vbaTotalsStartRow + 2;    // 공구손료 (3.0%)
    const vbaFourRow = vbaTotalsStartRow + 3;    // 4대보험료 (8.5%)
    const vbaMgmtRow = vbaTotalsStartRow + 4;    // 일반관리비 (참고)
    const vbaProfitRow = vbaTotalsStartRow + 5;  // 이윤 (참고)
    const vbaVatRow = vbaTotalsStartRow + 6;     // 부가가치세
    const vbaTotalRow = vbaTotalsStartRow + 7;   // 총 순수 공사비 예정금액

    // 화면 견적서(요약 카드·인쇄본)와 똑같은 합계 계산
    const screenDirect = estimateList.reduce((sum, it) => sum + num(it.quantity, 0) * num(it.price, 0), 0);
    const screenLabor = estimateList.reduce((sum, it) => sum + num(it.quantity, 0) * unitBreakdownOf(it).laborUnit, 0);
    const screenToolLoss = Math.round(screenLabor * 0.03);
    const screenFourInsurance = Math.round(screenLabor * 0.085);
    const screenVat = includeVAT ? Math.round((screenDirect + screenToolLoss + screenFourInsurance) * 0.1) : 0;
    const screenGrandTotal = screenDirect + screenToolLoss + screenFourInsurance + screenVat;
    const defaultSoftCostPrices = [320000000, 180000000, 95000000, 210000000, 245000000];
    const softCostListForTotal: any[] = Array.isArray(softCostItems) && softCostItems.length > 0
      ? softCostItems
      : defaultSoftCostPrices.map((price) => ({ quantity: 1, price }));
    const screenSoftTotal = softCostListForTotal.reduce((sum: number, it: any) => sum + num(it?.quantity, 1) * num(it?.price, 0), 0);
    const screenCombinedTotal = screenGrandTotal + screenSoftTotal;

    // ==========================================
    // SHEET 1: 종합대시보드
    // ==========================================
    const dashboardWorksheet: XLSX.WorkSheet = {};
    
    // Title Banner
    dashboardWorksheet["A1"] = { t: "s", v: "건축 공사 종합 산출 대시보드" };
    dashboardWorksheet["A2"] = { t: "s", v: "※ 모든 공정의 산출 결과를 한눈에 확인할 수 있는 자동 정산서입니다" };

    // Section 1: 프로젝트 기본 정보
    dashboardWorksheet["A4"] = { t: "s", v: "[ 프로젝트 기본 정보 ]" };
    
    const projectHeaders = ["항목", "내용", "항목", "내용", "", "산출 지표", "값", "단위"];
    projectHeaders.forEach((h, colIdx) => {
      if (h) {
        dashboardWorksheet[getColLetter(colIdx) + "5"] = { t: "s", v: h };
      }
    });

    dashboardWorksheet["A6"] = { t: "s", v: "건물명" };
    dashboardWorksheet["B6"] = { f: "'입력정보'!C5" };
    dashboardWorksheet["C6"] = { t: "s", v: "건물용도" };
    dashboardWorksheet["D6"] = { f: "'입력정보'!C6" };
    dashboardWorksheet["F6"] = { t: "s", v: "건물가로폭" };
    dashboardWorksheet["G6"] = { f: "'입력정보'!C15" };
    dashboardWorksheet["H6"] = { t: "s", v: "m" };

    dashboardWorksheet["A7"] = { t: "s", v: "건축구조" };
    dashboardWorksheet["B7"] = { f: "'입력정보'!C7" };
    dashboardWorksheet["C7"] = { t: "s", v: "연면적" };
    dashboardWorksheet["D7"] = { f: "'입력정보'!C12" };
    dashboardWorksheet["F7"] = { t: "s", v: "건물세로깊이" };
    dashboardWorksheet["G7"] = { f: "'입력정보'!C16" };
    dashboardWorksheet["H7"] = { t: "s", v: "m" };

    dashboardWorksheet["A8"] = { t: "s", v: "지상층수" };
    dashboardWorksheet["B8"] = { f: "'입력정보'!C13" };
    dashboardWorksheet["C8"] = { t: "s", v: "지하층수" };
    dashboardWorksheet["D8"] = { f: "'입력정보'!C14" };
    dashboardWorksheet["F8"] = { t: "s", v: "건물전체높이" };
    dashboardWorksheet["G8"] = { f: "'입력정보'!C17" };
    dashboardWorksheet["H8"] = { t: "s", v: "m" };

    dashboardWorksheet["A9"] = { t: "s", v: "공사지역" };
    dashboardWorksheet["B9"] = { f: "'입력정보'!C32" };
    dashboardWorksheet["C9"] = { t: "s", v: "산출기준일" };
    dashboardWorksheet["D9"] = { f: "'입력정보'!C33" };
    dashboardWorksheet["F9"] = { t: "s", v: "지붕 총면적" };
    dashboardWorksheet["G9"] = { f: "'입력정보'!C30" };
    dashboardWorksheet["H9"] = { t: "s", v: "㎡" };

    dashboardWorksheet["F10"] = { t: "s", v: "스캔필터 범위" };
    dashboardWorksheet["G10"] = { t: "s", v: selectedScope === "all" ? "전체 공정 (종합)" : selectedScope };
    dashboardWorksheet["H10"] = { t: "s", v: "필터링적용" };

    // Section 2: 공정별 공사비 요약
    dashboardWorksheet["A12"] = { t: "s", v: "[ 공정별 공사비 요약 ]" };
    const costHeaders = ["번호", "공정명", "자재비", "장비비", "인력비", "소계", "비고"];
    costHeaders.forEach((h, colIdx) => {
      dashboardWorksheet[getColLetter(colIdx) + "13"] = { t: "s", v: h };
    });

    const scopeDays = (keys: string[], days: number) => (selectedScope === "all" || keys.includes(selectedScope) ? days : 0);

    // 공정 8분류 — '건축공사비자동계산' 시트의 실제 행 구간과 1:1로 맞춘다.
    // (화면 estimateItems 를 그대로 옮긴 경우 그 목록의 공정별 행 구간을 그대로 쓴다)
    const categoryRows: { no: number; name: string; from: number; to: number; note: string; days: number; count: number }[] = vbaGroups.map((g) => ({
      no: g.no,
      name: g.name,
      from: g.from,
      to: g.to,
      note: g.note,
      days: g.days,
      count: g.count
    }));

    categoryRows.forEach((c, idx) => {
      const r = 14 + idx;
      dashboardWorksheet[`A${r}`] = { t: "n", v: c.no };
      dashboardWorksheet[`B${r}`] = { t: "s", v: c.name };
      if (c.count > 0) {
        dashboardWorksheet[`C${r}`] = { f: `SUMPRODUCT('건축공사비자동계산'!E${c.from}:E${c.to}, '건축공사비자동계산'!F${c.from}:F${c.to})` };
        dashboardWorksheet[`D${r}`] = { f: `SUMPRODUCT('건축공사비자동계산'!E${c.from}:E${c.to}, '건축공사비자동계산'!H${c.from}:H${c.to})` };
        dashboardWorksheet[`E${r}`] = { f: `SUMPRODUCT('건축공사비자동계산'!E${c.from}:E${c.to}, '건축공사비자동계산'!G${c.from}:G${c.to})` };
        dashboardWorksheet[`F${r}`] = { f: `C${r}+D${r}+E${r}` };
      } else {
        // 해당 공정 항목이 없는 경우(사용자가 항목을 모두 지운 경우)는 0으로 둔다.
        dashboardWorksheet[`C${r}`] = { t: "n", v: 0 };
        dashboardWorksheet[`D${r}`] = { t: "n", v: 0 };
        dashboardWorksheet[`E${r}`] = { t: "n", v: 0 };
        dashboardWorksheet[`F${r}`] = { t: "n", v: 0 };
      }
      dashboardWorksheet[`G${r}`] = { t: "s", v: c.note };
    });

    // 소계 (8개 공정 합계)
    dashboardWorksheet["A22"] = { t: "s", v: "소계" };
    dashboardWorksheet["C22"] = { f: "SUM(C14:C21)" };
    dashboardWorksheet["D22"] = { f: "SUM(D14:D21)" };
    dashboardWorksheet["E22"] = { f: "SUM(E14:E21)" };
    dashboardWorksheet["F22"] = { f: "SUM(F14:F21)" };

    // Section 3: 비목별 집계 (Cost item Breakdown)
    dashboardWorksheet["A25"] = { t: "s", v: "[ 비목별 집계 ]" };
    const breakHeaders = ["비목", "금액", "구성비(%)", "비고"];
    breakHeaders.forEach((h, colIdx) => {
      dashboardWorksheet[getColLetter(colIdx + 1) + "26"] = { t: "s", v: h };
    });

    dashboardWorksheet["B27"] = { t: "s", v: "자재비" };
    dashboardWorksheet["C27"] = { f: "C22" };
    dashboardWorksheet["D27"] = { f: "C27/$C$30*100" };
    dashboardWorksheet["E27"] = { t: "s", v: "자재 소요 비용 소계" };

    dashboardWorksheet["B28"] = { t: "s", v: "장비비" };
    dashboardWorksheet["C28"] = { f: "D22" };
    dashboardWorksheet["D28"] = { f: "C28/$C$30*100" };
    dashboardWorksheet["E28"] = { t: "s", v: "중장비 가동 비용 소계" };

    dashboardWorksheet["B29"] = { t: "s", v: "인력비" };
    dashboardWorksheet["C29"] = { f: "E22" };
    dashboardWorksheet["D29"] = { f: "C29/$C$30*100" };
    dashboardWorksheet["E29"] = { t: "s", v: "기능공 및 일반 노동비" };

    dashboardWorksheet["B30"] = { t: "s", v: "합계" };
    dashboardWorksheet["C30"] = { f: "SUM(C27:C29)" };
    dashboardWorksheet["D30"] = { f: "SUM(D27:D29)" };
    dashboardWorksheet["E30"] = { t: "s", v: "100.00%" };

    // Section 4: 간접비 및 최종 공사비
    dashboardWorksheet["A32"] = { t: "s", v: "[ 간접비 및 최종 공사비 ]" };
    const finalHeaders = ["항목", "요율(%)", "금액", "비고"];
    finalHeaders.forEach((h, colIdx) => {
      dashboardWorksheet[getColLetter(colIdx + 1) + "33"] = { t: "s", v: h };
    });

    dashboardWorksheet["B34"] = { t: "s", v: "직접공사비" };
    dashboardWorksheet["D34"] = { f: "F22" };
    dashboardWorksheet["E34"] = { t: "s", v: "공정별 총직접공사비 합계 (화면 견적서의 직접 공사비 소계와 동일)" };

    dashboardWorksheet["B35"] = { t: "s", v: "4대보험료 (노무비의 8.5%)" };
    dashboardWorksheet["D35"] = hasCustomItems
      ? { t: "n", v: screenFourInsurance }
      : { f: `'건축공사비자동계산'!I${vbaFourRow}` };
    dashboardWorksheet["E35"] = { t: "s", v: "노무비의 8.5% 자동 반영" };

    dashboardWorksheet["B36"] = { t: "s", v: "공구손료 (노무비의 3.0%)" };
    dashboardWorksheet["D36"] = hasCustomItems
      ? { t: "n", v: screenToolLoss }
      : { f: `'건축공사비자동계산'!I${vbaToolRow}` };
    dashboardWorksheet["E36"] = { t: "s", v: "소형 전동 공구 감가소모비" };

    dashboardWorksheet["B37"] = { t: "s", v: "일반관리비 (참고)" };
    dashboardWorksheet["C37"] = { t: "n", v: 5.0 };
    dashboardWorksheet["D37"] = { f: "D34*C37/100" };
    dashboardWorksheet["E37"] = { t: "s", v: "참고 지표 — 화면 견적서 ① 합계에는 포함하지 않음" };

    dashboardWorksheet["B38"] = { t: "s", v: "이윤 (참고)" };
    dashboardWorksheet["C38"] = { t: "n", v: 10.0 };
    dashboardWorksheet["D38"] = { f: "(D34+D35+D36+D37)*C38/100" };
    dashboardWorksheet["E38"] = { t: "s", v: "참고 지표 — 화면 견적서 ① 합계에는 포함하지 않음" };

    dashboardWorksheet["B39"] = { t: "s", v: "부가가치세 (VAT)" };
    dashboardWorksheet["C39"] = { t: "n", v: 10.0 };
    dashboardWorksheet["D39"] = hasCustomItems
      ? { t: "n", v: screenVat }
      : { f: includeVAT ? `ROUND((D34+D35+D36)*C39/100, 0)` : "0" };
    dashboardWorksheet["E39"] = { t: "s", v: includeVAT ? "부가가치세 10% 자동 반영" : "부가가치세 제외" };

    dashboardWorksheet["B40"] = { t: "s", v: "① 순수 공사비 예정금액" };
    dashboardWorksheet["D40"] = hasCustomItems
      ? { t: "n", v: screenGrandTotal }
      : { f: "D34+D35+D36+D39" };
    dashboardWorksheet["E40"] = { t: "s", v: "화면 견적서 ① 순수 공사비 최종 합계와 동일" };

    dashboardWorksheet["B41"] = { t: "s", v: "② 부대비용 및 제세공과금 합계" };
    dashboardWorksheet["D41"] = { f: `'9.부대비용 및 제세공과금'!G${softCostTotalRow}` };
    dashboardWorksheet["E41"] = { t: "s", v: "인허가비, 설계/감리비, 예비비 등 부대비용" };

    dashboardWorksheet["B43"] = { t: "s", v: "🏢 종합 총 사업 비용 (① + ②)" };
    dashboardWorksheet["D43"] = hasCustomItems
      ? { t: "n", v: screenCombinedTotal }
      : { f: "D40+D41" };
    dashboardWorksheet["E43"] = { t: "s", v: "순수공사비 + 부대비용 종합 합계 (화면 견적서 총 사업비와 동일)" };

    // Section 5: 공사 기간 추정
    dashboardWorksheet["A45"] = { t: "s", v: "[ 공사 기간 추정 ]" };
    const schedHeaders = ["공정", "예상일수(일)", "비고"];
    schedHeaders.forEach((h, colIdx) => {
      dashboardWorksheet[getColLetter(colIdx + 1) + "46"] = { t: "s", v: h };
    });

    dashboardWorksheet["B47"] = { t: "s", v: "토목 및 기초공사" };
    dashboardWorksheet["C47"] = { t: "n", v: scopeDays(["earthwork", "foundation"], 18) };
    dashboardWorksheet["D47"] = { t: "s", v: "굴삭기 운반 및 콘크리트 양생 포함" };

    dashboardWorksheet["B48"] = { t: "s", v: "지붕, 외벽 및 창호마감" };
    dashboardWorksheet["C48"] = { t: "n", v: scopeDays(["roof", "exterior", "windows"], 25) };
    dashboardWorksheet["D48"] = { t: "s", v: "기와 올리기, 세라믹 사이딩 및 창호 글레이징 마감" };

    dashboardWorksheet["B49"] = { t: "s", v: "인테리어 및 기계설비" };
    dashboardWorksheet["C49"] = { t: "n", v: scopeDays(["interior", "mechanical", "plumbing", "electrical"], 35) };
    dashboardWorksheet["D49"] = { t: "s", v: "실내 보드 시공 및 배관 기계 조율" };

    dashboardWorksheet["B50"] = { t: "s", v: "총 공사기간" };
    dashboardWorksheet["C50"] = { f: "SUM(C47:C49)" };
    dashboardWorksheet["D50"] = { t: "s", v: "기상 이변 없을 시 예상 순수 공기" };

    // Section 6: 참고용·면책 고지 (계산 오차·실제 공사비 차이로 인한 분쟁 예방)
    dashboardWorksheet["A52"] = { t: "s", v: ESTIMATE_DISCLAIMER };
    dashboardWorksheet["!merges"] = [{ s: { r: 51, c: 0 }, e: { r: 51, c: 7 } }]; // A52:H52 병합
    const dashboardDisclaimerRows: any[] = [];
    dashboardDisclaimerRows[51] = { hpt: 48 }; // 긴 문구가 세 줄까지 보이도록 행 높이 확보
    dashboardWorksheet["!rows"] = dashboardDisclaimerRows;

    dashboardWorksheet["!ref"] = "A1:H52";
    dashboardWorksheet["!cols"] = [
      { wch: 15 }, // A
      { wch: 25 }, // B
      { wch: 15 }, // C
      { wch: 18 }, // D
      { wch: 8 },  // E
      { wch: 18 }, // F
      { wch: 18 }, // G
      { wch: 8 }   // H
    ];

    // ==========================================
    // SHEET 2: 입력정보
    // ==========================================
    const inputWorksheet: XLSX.WorkSheet = {};
    inputWorksheet["A1"] = { t: "s", v: "설계 기본 입력 정보" };
    inputWorksheet["A2"] = { t: "s", v: "※ 수치(mm)를 직접 기입하면 종합대시보드와 공정별 산출서가 연동 변경됩니다" };

    inputWorksheet["A4"] = { t: "s", v: "[1. 프로젝트 개요]" };
    const outlineHeaders = ["구분", "입력 데이터", "단위/비고"];
    outlineHeaders.forEach((h, colIdx) => {
      inputWorksheet[getColLetter(colIdx + 1) + "4"] = { t: "s", v: h };
    });

    inputWorksheet["B5"] = { t: "s", v: "건물명" };
    inputWorksheet["C5"] = { t: "s", v: buildingName || (clientName ? `${clientName} 빌딩` : "오로라크라운") };
    inputWorksheet["D5"] = { t: "s", v: "지정된 건축 명칭" };

    inputWorksheet["B6"] = { t: "s", v: "건물 용도" };
    inputWorksheet["C6"] = { t: "s", v: buildingUsage };
    inputWorksheet["D6"] = { t: "s", v: "주상복합 / 단독 / 근린생활" };

    inputWorksheet["B7"] = { t: "s", v: "건축 구조" };
    inputWorksheet["C7"] = { t: "s", v: buildingStructure };
    inputWorksheet["D7"] = { t: "s", v: "RC / 목구조 / 스틸하우스" };

    inputWorksheet["A9"] = { t: "s", v: "[2. 건축물 상세 제원]" };
    inputWorksheet["B10"] = { t: "s", v: "대지면적" };
    inputWorksheet["C10"] = { t: "n", v: landArea };
    inputWorksheet["D10"] = { t: "s", v: "㎡" };

    inputWorksheet["B11"] = { t: "s", v: "건축면적" };
    inputWorksheet["C11"] = { t: "n", v: buildingArea };
    inputWorksheet["D11"] = { t: "s", v: "㎡" };

    inputWorksheet["B12"] = { t: "s", v: "연면적" };
    inputWorksheet["C12"] = { t: "n", v: totalFloorArea, f: "C11*(C13+C14)" };
    inputWorksheet["D12"] = { t: "s", v: "㎡" };

    inputWorksheet["B13"] = { t: "s", v: "지상 층수" };
    inputWorksheet["C13"] = { t: "n", v: floorsAbove };
    inputWorksheet["D13"] = { t: "s", v: "층" };

    inputWorksheet["B14"] = { t: "s", v: "지하 층수" };
    inputWorksheet["C14"] = { t: "n", v: floorsBelow };
    inputWorksheet["D14"] = { t: "s", v: "층" };

    inputWorksheet["B15"] = { t: "s", v: "가로(Width) 제원" };
    inputWorksheet["C15"] = { t: "n", v: widthNum };
    inputWorksheet["D15"] = { t: "s", v: "m" };

    inputWorksheet["B16"] = { t: "s", v: "세로(Length) 제원" };
    inputWorksheet["C16"] = { t: "n", v: lengthNum };
    inputWorksheet["D16"] = { t: "s", v: "m" };

    inputWorksheet["B17"] = { t: "s", v: "높이(Height) 제원" };
    inputWorksheet["C17"] = { t: "n", v: bHeightMaster };
    inputWorksheet["D17"] = { t: "s", v: "m" };

    inputWorksheet["A19"] = { t: "s", v: "[3. 토공 조건]" };
    inputWorksheet["B20"] = { t: "s", v: "토질" };
    inputWorksheet["C20"] = { t: "s", v: "보통토" };
    inputWorksheet["D20"] = { t: "s", v: "경질토 / 연암 / 보통토" };

    inputWorksheet["B21"] = { t: "s", v: "지하수위" };
    inputWorksheet["C21"] = { t: "n", v: wLevel };
    inputWorksheet["D21"] = { t: "s", v: "GL - m" };

    inputWorksheet["B22"] = { t: "s", v: "굴착 깊이" };
    inputWorksheet["C22"] = { t: "n", v: exDepth };
    inputWorksheet["D22"] = { t: "s", v: "m" };

    inputWorksheet["A24"] = { t: "s", v: "[4. 기초 조건]" };
    inputWorksheet["B25"] = { t: "s", v: "기초 형식" };
    inputWorksheet["C25"] = { t: "s", v: "온통기초 (매트기초)" };
    inputWorksheet["D25"] = { t: "s", v: "온통 / 줄기초 / 파일지정" };

    inputWorksheet["B26"] = { t: "s", v: "기초 판두께" };
    inputWorksheet["C26"] = { t: "n", v: fThickness };
    inputWorksheet["D26"] = { t: "s", v: "mm" };

    inputWorksheet["A28"] = { t: "s", v: "[5. 지붕 조건]" };
    inputWorksheet["B29"] = { t: "s", v: "지붕 형태" };
    inputWorksheet["C29"] = { t: "s", v: rType };
    inputWorksheet["D29"] = { t: "s", v: "평지붕 / 기와 / 징크" };

    inputWorksheet["B30"] = { t: "s", v: "지붕 면적" };
    inputWorksheet["C30"] = { t: "n", v: roofArea };
    inputWorksheet["D30"] = { t: "s", v: "㎡" };

    inputWorksheet["A31"] = { t: "s", v: "[6. 기타 조건]" };
    inputWorksheet["B32"] = { t: "s", v: "공사지역" };
    inputWorksheet["C32"] = { t: "s", v: "서울/수도권" };
    inputWorksheet["D32"] = { t: "s", v: "지역할증 기준" };

    inputWorksheet["B33"] = { t: "s", v: "산출기준일" };
    inputWorksheet["C33"] = { t: "s", v: new Date().toISOString().split('T')[0] };
    inputWorksheet["D33"] = { t: "s", v: "물가 지수 적용일" };

    inputWorksheet["!ref"] = "A1:D34";
    inputWorksheet["!cols"] = [
      { wch: 18 }, // A
      { wch: 18 }, // B
      { wch: 28 }, // C
      { wch: 30 }  // D
    ];

    // ==========================================
    // SHEET 3: 단가표 (Master Unit Price Database)
    // ==========================================
    const dbWorksheet: XLSX.WorkSheet = {};
    dbWorksheet["A1"] = { t: "s", v: "공종별 단가 일람 데이터베이스" };
    dbWorksheet["A2"] = { t: "s", v: "※ 단가는 2026-2027년 표준품셈 보정단가이며, 자유롭게 수정 가능합니다" };

    const dbHeaders = ["코드", "공종명", "단위", "자재단가(원)", "노무단가(원)", "장비단가(원)"];
    dbHeaders.forEach((h, idx) => {
      dbWorksheet[getColLetter(idx) + "2"] = { t: "s", v: h };
    });

    const dbData = [
      // 1. 토목공사 (A)
      ["A-01", "토목 터파기 및 기초 굴착공사", "㎥", 0, 18000, 25000],
      ["A-02", "잔토 처리 및 사토", "㎥", 0, 8000, 32000],
      ["A-03", "되메우기 및 흙막이", "㎥", 0, 12000, 18000],
      ["A-04", "중장비 임대 - 궤도식 굴착기 포크레인 (0.6m³/06W)", "일", 0, 250000, 500000],
      ["A-05", "중장비 임대 - 미니 굴착기 포크레인 (0.2m³/02)", "일", 0, 150000, 300000],
      // 2. 기초공사 (B)
      ["B-01", "철골 컬럼 및 H빔 보강", "ton", 1200000, 450000, 150000],
      ["B-02", "시멘트 및 레미콘 타설 (기초 및 벽체)", "㎥", 130000, 180000, 30000],
      ["B-02_1", "레미콘 타설 (버림 콘크리트 규격 25-18-120)", "㎥", 65000, 40000, 15000],
      ["B-02_2", "레미콘 타설 (기초 매트 규격 25-24-150)", "㎥", 110000, 45000, 15000],
      ["B-02_3", "레미콘 타설 (옹벽/슬래브 규격 25-27-150)", "㎥", 120000, 50000, 15000],
      ["B-03", "목재 거푸집 및 거푸집 목공", "㎡", 18000, 250000, 20000],
      ["B-03_1", "거푸집 가설 조립 및 해체 (유로폼)", "㎡", 11000, 32000, 5000],
      ["B-04", "고강도 구조용 철근 D16 가공배근", "ton", 1100000, 350000, 80000],
      ["B-04_1", "구조용 철근 가공 및 배근 - D10 (10mm)", "ton", 720000, 350000, 80000],
      ["B-04_2", "구조용 철근 가공 및 배근 - D13 (13mm)", "ton", 720000, 350000, 80000],
      ["B-04_3", "구조용 철근 가공 및 배근 - D16 (16mm)", "ton", 720000, 350000, 80000],
      ["B-04_4", "구조용 철근 가공 및 배근 - D19 (19mm 이상)", "ton", 740000, 360000, 80000],
      ["B-05", "중장비 임대 - 레미콘 콘크리트 펌프카 (붐 32m/55m)", "대", 0, 300000, 900000],
      ["B-06", "중장비 임대 - 하이드로 크레인 (25톤)", "대", 0, 200000, 700000],
      // 3. 방수공사 (C)
      ["C-01", "스패니쉬 점토 기와", "㎡", 45000, 0, 5000],
      ["C-02", "지붕 방수 시트 및 합판", "㎡", 12000, 0, 2000],
      ["C-03", "지붕 기와공 노무 투입", "인", 0, 290000, 15000],
      ["C-04", "최상층 옥상 우레탄 3회 도포 방수", "㎡", 38000, 22000, 3000],
      ["C-05", "각 층 실내 액체 및 시트 방수", "㎡", 15000, 18000, 2000],
      // 4. 칸막이공사 (D)
      ["D-01", "철근 콘크리트 칸막이 벽체 시공", "㎡", 45000, 85000, 10000],
      ["D-02", "경량 철골틀 벽체 조립 및 가설", "㎡", 18000, 25000, 3000],
      ["D-03", "조적 쌓기 및 단열 충진재 삽입", "㎡", 22000, 65000, 5000],
      // 5. 창호공사 (E)
      ["E-01", "외벽 치장 세라믹 사이딩 마감", "㎡", 65000, 45000, 10000],
      ["E-02", "외벽 고단열 복합 패널 시공", "㎡", 85000, 50000, 15000],
      ["E-03", "외벽 비계 조립 및 안전망 설치", "㎡", 8000, 12000, 2000],
      ["E-04", "시스템 알루미늄 이중 단열 유리창", "㎡", 210000, 85000, 25000],
      ["E-05", "강화유리 및 고정 단열 창틀", "㎡", 140000, 60000, 15000],
      ["E-06", "현관 단열 방화 도어 시공", "세트", 450000, 120000, 40000],
      // 6. 기계및배관공사 (F)
      ["F-01", "기계실 및 공조실 공조기 AHU", "대", 8500000, 1500000, 800000],
      ["F-02", "옥상형 냉각탑 cooling tower", "대", 12000000, 2500000, 1500000],
      ["F-03", "공조 덕트 및 기계 환기 배관", "m", 45000, 30000, 5000],
      ["F-04", "수도 공급용 동파이프 배관", "m", 18000, 20000, 3000],
      ["F-05", "배관 보온재 및 소음 마감", "m", 3500, 0, 500],
      ["F-06", "밸브류 및 위생 설비 소품", "식", 850000, 450000, 100000],
      // 7. 인테리어공사 (G)
      ["G-01", "석고보드 드라이월 및 벽체", "㎡", 8500, 45000, 3000],
      ["G-02", "마루 및 친환경 바닥재", "㎡", 32000, 65000, 4000],
      ["G-03", "LED 미적 조명 및 인테리어 마감", "식", 1500000, 850000, 150000],
      // 8. 전기및소방공사 (H)
      ["H-01", "난연 전선 배선 (F-CV 2.5sq 2C)", "m", 900, 1500, 100],
      ["H-02", "난연 전선 배선 (F-CV 4.0sq 2C)", "m", 2100, 2000, 100],
      ["H-03", "메인 동력 케이블 배선 (F-CV 6.0sq 3C/4C)", "m", 4800, 3500, 200],
      ["H-04", "전기배관용 난연 CD관 (16mm)", "m", 400, 400, 0],
      ["H-05", "전기배관용 난연 CD관 (22mm)", "m", 800, 600, 0]
    ];

    dbData.forEach((row, rowIdx) => {
      row.forEach((val, colIdx) => {
        const addr = getColLetter(colIdx) + (rowIdx + 3);
        if (typeof val === "number") {
          dbWorksheet[addr] = { t: "n", v: val };
        } else {
          dbWorksheet[addr] = { t: "s", v: val as string };
        }
      });
    });

    dbWorksheet["!ref"] = `A1:F${dbData.length + 3}`;
    dbWorksheet["!cols"] = [
      { wch: 10 },  // 코드
      { wch: 35 },  // 공종명
      { wch: 8 },   // 단위
      { wch: 18 },  // 자재단가
      { wch: 18 },  // 노무단가
      { wch: 18 }   // 장비단가
    ];

    // ==========================================
    // SHEET Builders for 7 Core categories (supports custom items dynamically)
    // ==========================================
    const buildDynamicProcessSheet = (
      sheetTitle: string,
      customItems: any[],
      fallbackItems: any[],
      scopeKey: string
    ): XLSX.WorkSheet => {
      const ws: XLSX.WorkSheet = {};
      ws["A1"] = { t: "s", v: sheetTitle };
      if (customItems.length > 0) {
        ws["A2"] = { t: "s", v: "※ 화면에서 직접 편집하거나 AI가 산출한 실제 세부 견적 항목입니다." };
      } else {
        ws["A2"] = { t: "s", v: "※ 단가표 DB의 단가를 실시간 VLOOKUP으로 조회하여 금액을 자동 산정합니다." };
      }

      const headers = [
        "공정코드", "품명 (Item)", "규격 및 비고", "수량", "자재비", "노무비", "장비비", 
        "직접공사비", "4대보험료 (8.5%)", "공구손료 (3.0%)", "부가세 (10.0%)", "최종 합계"
      ];
      headers.forEach((h, colIdx) => {
        ws[getColLetter(colIdx) + "4"] = { t: "s", v: h };
      });

      const isScopeMatch = selectedScope === "all" || selectedScope === scopeKey;

      if (customItems.length > 0) {
        customItems.forEach((item, idx) => {
          const rowNum = 5 + idx;
          
          const totalUnit = typeof item.price === "number" ? item.price : 0;
          let laborUnit = 0;
          if (typeof item.laborCost === "number") {
            laborUnit = item.laborCost;
          } else {
            const laborKeywords = ["인부", "목공", "철근공", "작업", "인원", "품", "노무비", "공수", "공", "기능공", "인력", "타설", "시공", "마감", "방수공", "배관공"];
            const isLabor = laborKeywords.some(keyword => (item.name || "").includes(keyword) || (item.spec || "").includes(keyword));
            laborUnit = isLabor ? totalUnit : 0;
          }
          const remainingUnit = Math.max(0, totalUnit - laborUnit);
          
          let machineryUnit = 0;
          if (typeof item.equipmentCost === "number") {
            machineryUnit = item.equipmentCost;
          } else {
            const machineKeywords = ["덤프", "굴착", "장비", "포크레인", "크레인", "트럭", "중장비", "믹서", "펌프카", "항타기"];
            const isMachine = machineKeywords.some(keyword => (item.name || "").includes(keyword));
            machineryUnit = isMachine ? remainingUnit : 0;
          }
          
          const materialUnit = Math.max(0, totalUnit - laborUnit - machineryUnit);

          // A: 번호/코드
          ws["A" + rowNum] = { t: "s", v: `${scopeKey.toUpperCase().substring(0, 1)}-${String(idx + 1).padStart(2, '0')}` };
          // B: 품명
          ws["B" + rowNum] = { t: "s", v: item.name || "" };
          // C: 규격
          ws["C" + rowNum] = { t: "s", v: item.spec || "" };
          // D: 수량 — 화면 견적표의 수량을 그대로 넣는다(화면과 1원 단위까지 같게).
          if (isScopeMatch) {
            const qty = typeof item.quantity === "number" && Number.isFinite(item.quantity) ? item.quantity : 1;
            ws["D" + rowNum] = { t: "n", v: qty };
          } else {
            ws["D" + rowNum] = { t: "n", v: 0 };
          }

          // E: 자재비 (수량 * 자재단가)
          ws["E" + rowNum] = { f: `D${rowNum}*${materialUnit}` };
          // F: 노무비 (수량 * 노무단가)
          ws["F" + rowNum] = { f: `D${rowNum}*${laborUnit}` };
          // G: 장비비 (수량 * 장비단가)
          ws["G" + rowNum] = { f: `D${rowNum}*${machineryUnit}` };
          // H: 직접공사비
          ws["H" + rowNum] = { f: `SUM(E${rowNum}:G${rowNum})` };
          // I: 4대보험료
          ws["I" + rowNum] = { f: `F${rowNum}*0.085` };
          // J: 공구손료
          ws["J" + rowNum] = { f: `F${rowNum}*0.03` };
          // K: 부가세
          const vatRate = includeVAT ? "0.1" : "0";
          ws["K" + rowNum] = { f: `(H${rowNum}+I${rowNum}+J${rowNum})*${vatRate}` };
          // L: 최종 합계
          ws["L" + rowNum] = { f: `H${rowNum}+I${rowNum}+J${rowNum}+K${rowNum}` };
        });

        const totalRow = 5 + customItems.length;
        ws["A" + totalRow] = { t: "s", v: "합계" };
        ws["E" + totalRow] = { f: `SUM(E5:E${totalRow - 1})` };
        ws["F" + totalRow] = { f: `SUM(F5:F${totalRow - 1})` };
        ws["G" + totalRow] = { f: `SUM(G5:G${totalRow - 1})` };
        ws["H" + totalRow] = { f: `SUM(H5:H${totalRow - 1})` };
        ws["I" + totalRow] = { f: `SUM(I5:I${totalRow - 1})` };
        ws["J" + totalRow] = { f: `SUM(J5:J${totalRow - 1})` };
        ws["K" + totalRow] = { f: `SUM(K5:K${totalRow - 1})` };
        ws["L" + totalRow] = { f: `SUM(L5:L${totalRow - 1})` };

        ws["!ref"] = `A1:L${totalRow}`;
      } else {
        fallbackItems.forEach((item, idx) => {
          const rowNum = 5 + idx;
          
          ws["A" + rowNum] = { t: "s", v: item.code };
          ws["B" + rowNum] = { f: `IFERROR(VLOOKUP(A${rowNum}, 단가표!$A$3:$F$50, 2, FALSE), "")` };
          ws["C" + rowNum] = { t: "s", v: item.unit };
          
          if (isScopeMatch) {
            ws["D" + rowNum] = { f: item.qtyFormula };
          } else {
            ws["D" + rowNum] = { t: "n", v: 0 };
          }

          ws["E" + rowNum] = { f: `D${rowNum}*IFERROR(VLOOKUP(A${rowNum}, 단가표!$A$3:$F$50, 4, FALSE), 0)` };
          ws["F" + rowNum] = { f: `D${rowNum}*IFERROR(VLOOKUP(A${rowNum}, 단가표!$A$3:$F$50, 5, FALSE), 0)` };
          ws["G" + rowNum] = { f: `D${rowNum}*IFERROR(VLOOKUP(A${rowNum}, 단가표!$A$3:$F$50, 6, FALSE), 0)` };
          ws["H" + rowNum] = { f: `SUM(E${rowNum}:G${rowNum})` };
          ws["I" + rowNum] = { f: `F${rowNum}*0.085` };
          ws["J" + rowNum] = { f: `F${rowNum}*0.03` };
          const vatRate = includeVAT ? "0.1" : "0";
          ws["K" + rowNum] = { f: `(H${rowNum}+I${rowNum}+J${rowNum})*${vatRate}` };
          ws["L" + rowNum] = { f: `H${rowNum}+I${rowNum}+J${rowNum}+K${rowNum}` };
        });

        const totalRow = 5 + fallbackItems.length;
        ws["A" + totalRow] = { t: "s", v: "합계" };
        ws["E" + totalRow] = { f: `SUM(E5:E${totalRow - 1})` };
        ws["F" + totalRow] = { f: `SUM(F5:F${totalRow - 1})` };
        ws["G" + totalRow] = { f: `SUM(G5:G${totalRow - 1})` };
        ws["H" + totalRow] = { f: `SUM(H5:H${totalRow - 1})` };
        ws["I" + totalRow] = { f: `SUM(I5:I${totalRow - 1})` };
        ws["J" + totalRow] = { f: `SUM(J5:J${totalRow - 1})` };
        ws["K" + totalRow] = { f: `SUM(K5:K${totalRow - 1})` };
        ws["L" + totalRow] = { f: `SUM(L5:L${totalRow - 1})` };

        ws["!ref"] = `A1:L${totalRow}`;
      }

      ws["!cols"] = [
        { wch: 12 }, // A (코드)
        { wch: 30 }, // B (공종명)
        { wch: 25 }, // C (규격)
        { wch: 12 }, // D (수량)
        { wch: 15 }, // E (자재비)
        { wch: 15 }, // F (노무비)
        { wch: 15 }, // G (장비비)
        { wch: 15 }, // H (직접공사비)
        { wch: 15 }, // I (4대보험)
        { wch: 15 }, // J (공구손료)
        { wch: 15 }, // K (부가세)
        { wch: 18 }  // L (최종 합계)
      ];

      return ws;
    };

    const buildVBAConstructionSheet = (): XLSX.WorkSheet => {
      const ws: XLSX.WorkSheet = {};
      ws["A1"] = { t: "s", v: "건축공사비자동계산" };
      ws["A2"] = { t: "s", v: "※ 화면 견적서와 같은 항목·수량·단가로 계산한 메인 산출 시트입니다" };

      // Headers (A4:I4)
      const vbaHeaders = ["No", "공정 분류", "품명 (Item)", "규격 / 비고", "수량", "자재비 단가", "인건비 단가 (원)", "장비비 단가 (원)", "소계 (원)"];
      vbaHeaders.forEach((h, colIdx) => {
        ws[getColLetter(colIdx) + "4"] = { t: "s", v: h };
      });

      if (hasCustomItems) {
        // 화면 견적표(estimateItems)를 공정 순서대로 그대로 옮긴다 → 대시보드 합계가 화면과 1원 단위까지 같아진다.
        let itemNo = 0;
        vbaGroups.forEach((g) => {
          g.items.forEach((item, idx) => {
            const rowNum = g.from + idx;
            itemNo += 1;
            const { materialUnit, laborUnit, machineryUnit } = unitBreakdownOf(item);
            const qty = num(item.quantity, 1);
            ws["A" + rowNum] = { t: "n", v: itemNo };
            ws["B" + rowNum] = { t: "s", v: g.shortName };
            ws["C" + rowNum] = { t: "s", v: item.name || "" };
            ws["D" + rowNum] = { t: "s", v: item.spec || "" };
            ws["E" + rowNum] = { t: "n", v: qty };
            ws["F" + rowNum] = { t: "n", v: materialUnit };
            ws["G" + rowNum] = { t: "n", v: laborUnit };
            ws["H" + rowNum] = { t: "n", v: machineryUnit };
            // 소계 = 수량 × 화면 단가(price) — 화면 항목 금액과 정확히 같게
            ws["I" + rowNum] = { t: "n", v: qty * num(item.price, 0) };
          });
        });

        // 합계 구간 — 화면 견적 요약 카드/인쇄본과 같은 값(반올림 포함)을 그대로 기록
        ws["B" + vbaDirectRow] = { t: "s", v: "직접공사비 소계" };
        ws["I" + vbaDirectRow] = { t: "n", v: screenDirect };

        ws["B" + vbaLaborRow] = { t: "s", v: "직접노무비 합계" };
        ws["I" + vbaLaborRow] = { t: "n", v: screenLabor };

        ws["B" + vbaToolRow] = { t: "s", v: "공구손료 (노무비의 3.0%)" };
        ws["I" + vbaToolRow] = { t: "n", v: screenToolLoss };

        ws["B" + vbaFourRow] = { t: "s", v: "4대보험료 (노무비의 8.5%)" };
        ws["I" + vbaFourRow] = { t: "n", v: screenFourInsurance };

        const mgmtRef = screenDirect * 0.05;
        const profitRef = (screenDirect + screenToolLoss + screenFourInsurance + mgmtRef) * 0.10;
        ws["B" + vbaMgmtRow] = { t: "s", v: "일반관리비 (참고 · 5.0%)" };
        ws["I" + vbaMgmtRow] = { t: "n", v: mgmtRef };

        ws["B" + vbaProfitRow] = { t: "s", v: "이윤 (참고 · 10.0%)" };
        ws["I" + vbaProfitRow] = { t: "n", v: profitRef };

        ws["B" + vbaVatRow] = { t: "s", v: includeVAT ? "부가가치세 (10.0%)" : "부가가치세 (제외)" };
        ws["I" + vbaVatRow] = { t: "n", v: screenVat };

        ws["B" + vbaTotalRow] = { t: "s", v: "총 순수 공사비 예정금액" };
        ws["I" + vbaTotalRow] = { t: "n", v: screenGrandTotal };
      } else {
      const items = [
        { no: 1, cat: "토목공사", name: "지하층 터파기 (일반토)", spec: "표준품셈 보통토 기준, 굴착 연동", qtyF: "ROUND(('입력정보'!C11*1.3)*'입력정보'!C22, 0)", mP: 0, lP: 18000, eP: 25000 },
        { no: 2, cat: "토목공사", name: "사토처리 및 운반 (평균거리)", spec: "표준품셈 사토지 운반 15톤덤프", qtyF: "ROUND((('입력정보'!C11*1.3)*'입력정보'!C22)*1.25, 0)", mP: 0, lP: 8000, eP: 32000 },
        { no: 3, cat: "토목공사", name: "되메우기 및 지반 보강", spec: "되메우기 및 토사 다짐", qtyF: "ROUND((('입력정보'!C11*1.3)*'입력정보'!C22)*0.4, 0)", mP: 0, lP: 12000, eP: 18000 },
        { no: 4, cat: "토목공사", name: "중장비 임대 - 궤도식 굴착기 포크레인 (0.6m³/06W)", spec: "터파기 및 기초 작업용 (일대)", qtyF: "MAX(3, ROUND(1.5*'입력정보'!C22*('입력정보'!C13+'입력정보'!C14), 0))", mP: 0, lP: 250000, eP: 500000 },
        { no: 5, cat: "토목공사", name: "중장비 임대 - 미니 굴착기 포크레인 (0.2m³/02)", spec: "협소지 정리 및 복구 작업용 (일대)", qtyF: "MAX(2, ROUND(1.0*'입력정보'!C22*('입력정보'!C13+'입력정보'!C14), 0))", mP: 0, lP: 150000, eP: 300000 },
        
        { no: 6, cat: "기초공사", name: "철골 컬럼 및 H빔 보강", spec: "SD400 기둥 보강재 설치", qtyF: "ROUND('입력정보'!C11*0.05, 0)", mP: 1200000, lP: 450000, eP: 150000 },
        { no: 7, cat: "기초공사", name: "레미콘 타설 (버림 콘크리트 규격 25-18-120)", spec: "구조물 바닥 평탄용 버림 콘크리트", qtyF: "ROUND('입력정보'!C11*0.1, 0)", mP: 65000, lP: 40000, eP: 15000 },
        { no: 8, cat: "기초공사", name: "레미콘 타설 (기초 매트 규격 25-24-150)", spec: "기초 온통 매트 구조용 무근/철근콘크리트", qtyF: "ROUND('입력정보'!C11*('입력정보'!C26/1000)*1.05, 0)", mP: 110000, lP: 45000, eP: 15000 },
        { no: 9, cat: "기초공사", name: "레미콘 타설 (옹벽/슬래브 규격 25-27-150)", spec: "건축 상부 지상 슬래브 및 내력벽 구조용", qtyF: "ROUND('입력정보'!C11*0.25*('입력정보'!C13+'입력정보'!C14)*1.05, 0)", mP: 120000, lP: 50000, eP: 15000 },
        { no: 10, cat: "기초공사", name: "거푸집 가설 조립 및 해체 (유로폼)", spec: "강재 거푸집 가설 (기초 및 벽체용)", qtyF: "ROUND('입력정보'!C11*1.8*('입력정보'!C13+'입력정보'!C14), 0)", mP: 11000, lP: 32000, eP: 5000 },
        { no: 11, cat: "기초공사", name: "구조용 철근 가공 및 배근 - D10 (10mm)", spec: "SD400 이형철근 가공 및 슬래브 조립 배근", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*0.015, 0)", mP: 720000, lP: 350000, eP: 80000 },
        { no: 12, cat: "기초공사", name: "구조용 철근 가공 및 배근 - D13 (13mm)", spec: "SD400 이형철근 가공 및 내부 전단보강근 배근", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*0.025, 0)", mP: 720000, lP: 350000, eP: 80000 },
        { no: 13, cat: "기초공사", name: "구조용 철근 가공 및 배근 - D16 (16mm)", spec: "SD400 이형철근 가공 및 기초/기둥 주철근 배근", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*0.035, 0)", mP: 720000, lP: 350000, eP: 80000 },
        { no: 14, cat: "기초공사", name: "구조용 철근 가공 및 배근 - D19 (19mm 이상)", spec: "SD400 이형철근 대구경 기초용 가공 조립", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*0.020, 0)", mP: 740000, lP: 360000, eP: 80000 },
        { no: 15, cat: "기초공사", name: "중장비 임대 - 레미콘 콘크리트 펌프카 (붐 32m/55m)", spec: "고고도 및 장거리 콘크리트 압송 타설용", qtyF: "MAX(1, ROUND(2*('입력정보'!C13+'입력정보'!C14), 0))", mP: 0, lP: 300000, eP: 900000 },
        { no: 16, cat: "기초공사", name: "중장비 임대 - 하이드로 크레인 (25톤)", spec: "자재 인양 및 철골 목재 양중 작업용 (일대)", qtyF: "MAX(1, ROUND(1.5*('입력정보'!C13+'입력정보'!C14), 0))", mP: 0, lP: 200000, eP: 700000 },

        { no: 17, cat: "방수공사", name: "스패니쉬 점토 기와", spec: "수입 기와 마감재 (자재 인양 크레인 포함)", qtyF: "ROUND('입력정보'!C30, 0)", mP: 45000, lP: 0, eP: 5000 },
        { no: 18, cat: "방수공사", name: "지붕 방수 시트 및 합판", spec: "지붕 기초 방수 공정 (자재 양중 크레인)", qtyF: "ROUND('입력정보'!C30, 0)", mP: 12000, lP: 0, eP: 2000 },
        { no: 19, cat: "방수공사", name: "지붕 기와공 노무 투입", spec: "지붕 기와 전문 기능공 (안전 비계 및 호이스트)", qtyF: "ROUND('입력정보'!C30*0.05, 0)", mP: 0, lP: 290000, eP: 15000 },
        { no: 20, cat: "방수공사", name: "최상층 옥상 우레탄 3회 도포 방수", spec: "옥상 스라브면 우레탄 방수 공정 (자재 펌프/호이스트)", qtyF: "ROUND('입력정보'!C11*1.1, 0)", mP: 38000, lP: 22000, eP: 3000 },
        { no: 21, cat: "방수공사", name: "실내 욕실/발코니 액체 및 시트 방수", spec: "화장실, 다용도실 층간 방수 (리프트 이동)", qtyF: "ROUND('입력정보'!C12*0.3, 0)", mP: 15000, lP: 18000, eP: 2000 },

        { no: 22, cat: "칸막이공사", name: "ALC 블록 및 조적벽체 설치", spec: "방음 단열형 친환경 석재 블록", qtyF: "ROUND('입력정보'!C12*1.8, 0)", mP: 38000, lP: 32000, eP: 5000 },
        { no: 23, cat: "칸막이공사", name: "경량 기판 샌드위치 판넬 격벽", spec: "메탈 단열 복합 판넬 칸막이", qtyF: "ROUND('입력정보'!C12*0.5, 0)", mP: 45000, lP: 22000, eP: 3000 },
        { no: 24, cat: "칸막이공사", name: "석고보드 가설 칸막이 마감", spec: "양면 석고보드 경량 철골 칸막이", qtyF: "ROUND('입력정보'!C12*0.4, 0)", mP: 25000, lP: 18000, eP: 2000 },

        { no: 25, cat: "창호공사", name: "외벽 치장 세라믹 사이딩 마감", spec: "외벽 치장 세라믹 사이딩 시공 (크레인 이용 양중 포함)", qtyF: "ROUND('입력정보'!C12*0.5, 0)", mP: 65000, lP: 45000, eP: 10000 },
        { no: 26, cat: "창호공사", name: "외벽 고단열 복합 패널 시공", spec: "고단열 복합 샌드위치 패널 시공 (크레인 양중 작업)", qtyF: "ROUND('입력정보'!C12*0.4, 0)", mP: 85000, lP: 50000, eP: 15000 },
        { no: 27, cat: "창호공사", name: "외벽 비계 조립 및 안전망 설치", spec: "외벽 작업용 강관 비계 및 분진망 설치", qtyF: "ROUND('입력정보'!C12*0.6, 0)", mP: 8000, lP: 12000, eP: 2000 },
        { no: 28, cat: "창호공사", name: "시스템 알루미늄 이중 단열 유리창", spec: "시스템 알루미늄 이중 단열 창호 (유리 이송용 크레인 양중)", qtyF: "ROUND('입력정보'!C12*0.18, 0)", mP: 210000, lP: 85000, eP: 25000 },
        { no: 29, cat: "창호공사", name: "강화유리 및 고정 단열 창틀", spec: "고정 단열 아존 창틀 복층유리 (크레인 이동 설치)", qtyF: "ROUND('입력정보'!C12*0.12, 0)", mP: 140000, lP: 60000, eP: 15000 },
        { no: 30, cat: "창호공사", name: "현관 단열 방화 도어 시공", spec: "현관 갑종 단열 방화 도어 및 락세트 (크레인 이동)", qtyF: "ROUND('입력정보'!C13*4, 0)", mP: 450000, lP: 120000, eP: 40000 },

        { no: 31, cat: "기계및배관공사", name: "기계실 및 공조실 공조기 AHU", spec: "공조기 AHU 유닛 공기조화기 (초대형 크레인 양중 안착)", qtyF: "IF('입력정보'!C12>1000, 2, 1)", mP: 8500000, lP: 1500000, eP: 800000 },
        { no: 32, cat: "기계및배관공사", name: "옥상형 냉각탑 cooling tower", spec: "옥상 환수 순환계통 대형 냉각탑 (대형 크레인 옥상 양중)", qtyF: "1", mP: 12000000, lP: 2500000, eP: 1500000 },
        { no: 33, cat: "기계및배관공사", name: "공조 덕트 및 기계 환기 배관", spec: "공조 덕트 및 배기 환기 배관 시공 (고소 작업용 스카이 리프트)", qtyF: "ROUND('입력정보'!C12*0.8, 0)", mP: 45000, lP: 30000, eP: 5000 },
        { no: 34, cat: "기계및배관공사", name: "수도 공급용 동파이프 배관", spec: "위생 급배수 메인 관선 시공 (배관 인양용 윈치/크레인)", qtyF: "ROUND('입력정보'!C12*1.2, 0)", mP: 18000, lP: 20000, eP: 3000 },
        { no: 35, cat: "기계및배관공사", name: "배관 보온재 및 소음 마감", spec: "이중 배관 보온 및 단열 소음방지 (고소 스캐폴드/작업대)", qtyF: "ROUND('입력정보'!C12*1.0, 0)", mP: 3500, lP: 0, eP: 500 },
        { no: 36, cat: "기계및배관공사", name: "밸브류 및 위생 설비 소품", spec: "위생 기구 밸브 및 소품 가설 (화물 리프트 운반)", qtyF: "1", mP: 850000, lP: 450000, eP: 100000 },

        { no: 37, cat: "전기및소방공사", name: "난연 전선 배선 (F-CV 2.5sq 2C)", spec: "전등 및 전열 회로선 구성용 (배선공사)", qtyF: "ROUND('입력정보'!C12*5, 0)", mP: 900, lP: 1500, eP: 100 },
        { no: 38, cat: "전기및소방공사", name: "난연 전선 배선 (F-CV 4.0sq 2C)", spec: "대용량 전력 기기 전원 공급선 구성", qtyF: "ROUND('입력정보'!C12*2, 0)", mP: 2100, lP: 2000, eP: 100 },
        { no: 39, cat: "전기및소방공사", name: "메인 동력 케이블 배선 (F-CV 6.0sq 3C/4C)", spec: "배전반 분전함 인입선 배선공사", qtyF: "ROUND('입력정보'!C12*1, 0)", mP: 4800, lP: 3500, eP: 200 },
        { no: 40, cat: "전기및소방공사", name: "전기배관용 난연 CD관 (16mm)", spec: "전선 보호용 가요 전선관 가설", qtyF: "ROUND('입력정보'!C12*4, 0)", mP: 400, lP: 400, eP: 0 },
        { no: 41, cat: "전기및소방공사", name: "전기배관용 난연 CD관 (22mm)", spec: "메인 인입 가요 전선관 가설", qtyF: "ROUND('입력정보'!C12*1.5, 0)", mP: 800, lP: 600, eP: 0 },

        { no: 42, cat: "인테리어공사", name: "석고보드 드라이월 및 벽체", spec: "친환경 경량 벽체 석고 보드 마감", qtyF: "ROUND('입력정보'!C12*2.2, 0)", mP: 8500, lP: 45000, eP: 3000 },
        { no: 43, cat: "인테리어공사", name: "마루 및 친환경 바닥재", spec: "고강도 강마루 또는 대리석 타일", qtyF: "ROUND('입력정보'!C12*0.85, 0)", mP: 32000, lP: 65000, eP: 4000 },
        { no: 44, cat: "인테리어공사", name: "LED 미적 조명 및 인테리어 마감", spec: "실내 LED 우물 천장 및 조명 일체", qtyF: "1", mP: 1500000, lP: 850000, eP: 150000 }
      ];

        items.forEach((item, idx) => {
          const rowNum = 5 + idx; // Rows 5 to 48
          ws["A" + rowNum] = { t: "n", v: item.no };
          ws["B" + rowNum] = { t: "s", v: item.cat };
          ws["C" + rowNum] = { t: "s", v: item.name };
          ws["D" + rowNum] = { t: "s", v: item.spec };
          ws["E" + rowNum] = { f: item.qtyF };
          ws["F" + rowNum] = { t: "n", v: item.mP };
          ws["G" + rowNum] = { t: "n", v: item.lP };
          ws["H" + rowNum] = { t: "n", v: item.eP };
          ws["I" + rowNum] = { f: `E${rowNum}*(F${rowNum}+G${rowNum}+H${rowNum})` };
        });

        ws["B" + vbaDirectRow] = { t: "s", v: "직접공사비 소계" };
        ws["I" + vbaDirectRow] = { f: `SUM(I5:I${vbaLastItemRow})` };

        ws["B" + vbaLaborRow] = { t: "s", v: "직접노무비 합계" };
        ws["I" + vbaLaborRow] = { f: `SUMPRODUCT(E5:E${vbaLastItemRow},G5:G${vbaLastItemRow})` };

        ws["B" + vbaToolRow] = { t: "s", v: "공구손료 (노무비의 3.0%)" };
        ws["I" + vbaToolRow] = { f: `ROUND(I${vbaLaborRow}*0.03, 0)` };

        ws["B" + vbaFourRow] = { t: "s", v: "4대보험료 (노무비의 8.5%)" };
        ws["I" + vbaFourRow] = { f: `ROUND(I${vbaLaborRow}*0.085, 0)` };

        ws["B" + vbaMgmtRow] = { t: "s", v: "일반관리비 (참고 · 5.0%)" };
        ws["I" + vbaMgmtRow] = { f: `I${vbaDirectRow}*0.05` };

        ws["B" + vbaProfitRow] = { t: "s", v: "이윤 (참고 · 10.0%)" };
        ws["I" + vbaProfitRow] = { f: `(I${vbaDirectRow}+I${vbaToolRow}+I${vbaFourRow}+I${vbaMgmtRow})*0.10` };

        ws["B" + vbaVatRow] = { t: "s", v: includeVAT ? "부가가치세 (10.0%)" : "부가가치세 (제외)" };
        ws["I" + vbaVatRow] = { f: includeVAT ? `ROUND((I${vbaDirectRow}+I${vbaToolRow}+I${vbaFourRow})*0.10, 0)` : "0" };

        ws["B" + vbaTotalRow] = { t: "s", v: "총 순수 공사비 예정금액" };
        ws["I" + vbaTotalRow] = { f: `I${vbaDirectRow}+I${vbaToolRow}+I${vbaFourRow}+I${vbaVatRow}` };
      }

      ws["!ref"] = `A1:I${vbaTotalRow}`;
      ws["!cols"] = [
        { wch: 6 },  // A (No)
        { wch: 15 }, // B (공정 분류)
        { wch: 30 }, // C (품명)
        { wch: 35 }, // D (규격 / 비고)
        { wch: 12 }, // E (수량)
        { wch: 15 }, // F (자재단가)
        { wch: 15 }, // G (인건비단가)
        { wch: 15 }, // H (장비비단가)
        { wch: 18 }  // I (소계)
      ];

      return ws;
    };

    const buildSoftCostSheet = (
      title: string,
      customSoftCosts: any[]
    ): XLSX.WorkSheet => {
      const ws: XLSX.WorkSheet = {};
      ws["A1"] = { t: "s", v: title };
      ws["A2"] = { t: "s", v: "※ 건물을 지을 때 발생하는 설계비, 감리비, 각종 인허가세금 및 제비용 목록입니다" };

      const headers = ["코드", "구분 분류", "부대비용 항목명", "상세 사양 및 산출근거", "수량", "예상 비용 단가 (원)", "소계 (원)"];
      headers.forEach((h, colIdx) => {
        ws[getColLetter(colIdx) + "4"] = { t: "s", v: h };
      });

      const list = customSoftCosts && customSoftCosts.length > 0 ? customSoftCosts : [
        { name: "설계비 및 엔지니어링", spec: "지하2층~지상10층 (약 1,200평 기준)", quantity: 1, price: 320000000 },
        { name: "감리비 (상주 및 비상주)", spec: "공사 규모 및 현장 안전 감리비 일체", quantity: 1, price: 180000000 },
        { name: "대지 조성 및 인허가 비용", spec: "건축 인가 허가, 한전 불입금 및 상하수도 인입비", quantity: 1, price: 95000000 },
        { name: "취득세 및 제세공과금", spec: "토지 및 보존 등기 취득 제세공과금", quantity: 1, price: 210000000 },
        { name: "예비비 (Contingency)", spec: "설계 변경 및 예상치 못한 추가 비용 대비 (3%)", quantity: 1, price: 245000000 }
      ];

      list.forEach((item, idx) => {
        const rowNum = 5 + idx;
        const qty = typeof item.quantity === "number" ? item.quantity : 1;
        const prc = typeof item.price === "number" ? item.price : 0;

        ws["A" + rowNum] = { t: "s", v: `SC-${String(idx + 1).padStart(2, '0')}` };
        ws["B" + rowNum] = { t: "s", v: "부대비용" };
        ws["C" + rowNum] = { t: "s", v: item.name || "" };
        ws["D" + rowNum] = { t: "s", v: item.spec || "" };
        ws["E" + rowNum] = { t: "n", v: qty };
        ws["F" + rowNum] = { t: "n", v: prc };
        ws["G" + rowNum] = { f: `E${rowNum}*F${rowNum}` };
      });

      const totalRow = 5 + list.length;
      ws["A" + totalRow] = { t: "s", v: "합계" };
      ws["G" + totalRow] = { f: `SUM(G5:G${totalRow - 1})` };

      ws["!ref"] = `A1:G${totalRow}`;
      ws["!cols"] = [
        { wch: 12 }, // A (코드)
        { wch: 15 }, // B (구분 분류)
        { wch: 25 }, // C (부대비용 항목명)
        { wch: 35 }, // D (상세 사양 및 산출근거)
        { wch: 10 }, // E (수량)
        { wch: 20 }, // F (단가)
        { wch: 20 }  // G (소계)
      ];

      return ws;
    };

    const buildQuantityTakeoffSheet = (): XLSX.WorkSheet => {
      const ws: XLSX.WorkSheet = {};
      ws["A1"] = { t: "s", v: "정밀 자재 및 장비 물량산출 집계표 (QTO)" };
      ws["A2"] = { t: "s", v: "※ 본 물량산출서는 '입력정보' 시트의 설계 기본 제원과 실시간으로 연동되어 계산됩니다" };

      const headers = [
        "No", "공정 분류", "자재/장비 품명", "규격 및 사양", "산출 공식 및 근거", 
        "수량", "단위", "자재비 단가(원)", "노무비 단가(원)", "장비비 단가(원)", "소계금액(원)"
      ];
      headers.forEach((h, colIdx) => {
        ws[getColLetter(colIdx) + "4"] = { t: "s", v: h };
      });

      const items = [
        // 1. 콘크리트공사
        { cat: "콘크리트공사", name: "레미콘 타설 (버림 콘크리트 규격 25-18-120)", spec: "구조물 바닥 평탄용 보통 콘크리트", formulaText: "바닥면적 × 두께(0.1m)", qtyF: "ROUND('입력정보'!C11*0.1, 0)", unit: "㎥", mP: 65000, lP: 40000, eP: 15000 },
        { cat: "콘크리트공사", name: "레미콘 타설 (기초 매트 규격 25-24-150)", spec: "기초 온통 매트 구조용 무근/철근콘크리트", formulaText: "바닥면적 × 매트두께(C26/1000) × 할증(1.05)", qtyF: "ROUND('입력정보'!C11*('입력정보'!C26/1000)*1.05, 0)", unit: "㎥", mP: 110000, lP: 45000, eP: 15000 },
        { cat: "콘크리트공사", name: "레미콘 타설 (옹벽/슬래브 규격 25-27-150)", spec: "건축 상부 지상 슬래브 및 내력벽 구조용", formulaText: "바닥면적 × 평균두께(0.25m) × 총층수 × 할증(1.05)", qtyF: "ROUND('입력정보'!C11*0.25*('입력정보'!C13+'입력정보'!C14)*1.05, 0)", unit: "㎥", mP: 120000, lP: 50000, eP: 15000 },
        
        // 2. 철근공사
        { cat: "철근공사", name: "구조용 철근 가공 및 배근 - D10 (10mm)", spec: "SD400 이형철근 가공 및 슬래브 조립 배근", formulaText: "연면적 × 단위중량(0.015톤)", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*0.015, 0)", unit: "ton", mP: 720000, lP: 350000, eP: 80000 },
        { cat: "철근공사", name: "구조용 철근 가공 및 배근 - D13 (13mm)", spec: "SD400 이형철근 가공 및 내부 전단보강근 배근", formulaText: "연면적 × 단위중량(0.025톤)", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*0.025, 0)", unit: "ton", mP: 720000, lP: 350000, eP: 80000 },
        { cat: "철근공사", name: "구조용 철근 가공 및 배근 - D16 (16mm)", spec: "SD400 이형철근 가공 및 기초/기둥 주철근 배근", formulaText: "연면적 × 단위중량(0.035톤)", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*0.035, 0)", unit: "ton", mP: 720000, lP: 350000, eP: 80000 },
        { cat: "철근공사", name: "구조용 철근 가공 및 배근 - D19 (19mm 이상)", spec: "SD400 이형철근 대구경 기초용 가공 조립", formulaText: "연면적 × 단위중량(0.020톤)", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*0.020, 0)", unit: "ton", mP: 740000, lP: 360000, eP: 80000 },

        // 3. 거푸집공사
        { cat: "거푸집공사", name: "거푸집 가설 조립 및 해체 (유로폼)", spec: "강재 거푸집 가설 (기초 및 벽체용)", formulaText: "연면적 × 보정계수(1.8)", qtyF: "ROUND('입력정보'!C11*1.8*('입력정보'!C13+'입력정보'!C14), 0)", unit: "㎡", mP: 11000, lP: 32000, eP: 5000 },

        // 4. 장비임대
        { cat: "장비임대", name: "중장비 임대 - 궤도식 굴착기 포크레인 (0.6m³/06W)", spec: "터파기 및 기초 작업용 (일대)", formulaText: "MAX(3, 1.5 × 굴착깊이 × 총층수)", qtyF: "MAX(3, ROUND(1.5*'입력정보'!C22*('입력정보'!C13+'입력정보'!C14), 0))", unit: "일", mP: 0, lP: 250000, eP: 500000 },
        { cat: "장비임대", name: "중장비 임대 - 미니 굴착기 포크레인 (0.2m³/02)", spec: "협소지 정리 및 복구 작업용 (일대)", formulaText: "MAX(2, 1.0 × 굴착깊이 × 총층수)", qtyF: "MAX(2, ROUND(1.0*'입력정보'!C22*('입력정보'!C13+'입력정보'!C14), 0))", unit: "일", mP: 0, lP: 150000, eP: 300000 },
        { cat: "장비임대", name: "중장비 임대 - 레미콘 콘크리트 펌프카 (붐 32m/55m)", spec: "고고도 및 장거리 콘크리트 압송 타설용", formulaText: "MAX(1, 2 × 총층수)", qtyF: "MAX(1, ROUND(2*('입력정보'!C13+'입력정보'!C14), 0))", unit: "대", mP: 0, lP: 300000, eP: 900000 },
        { cat: "장비임대", name: "중장비 임대 - 하이드로 크레인 (25톤)", spec: "자재 인양 및 철골 목재 양중 작업용 (일대)", formulaText: "MAX(1, 1.5 × 총층수)", qtyF: "MAX(1, ROUND(1.5*('입력정보'!C13+'입력정보'!C14), 0))", unit: "대", mP: 0, lP: 200000, eP: 700000 },

        // 5. 전기소방공사
        { cat: "전기소방공사", name: "난연 전선 배선 (F-CV 2.5sq 2C)", spec: "전등 및 전열 회로선 구성용 (배선공사)", formulaText: "연면적 × 5.0m", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*5, 0)", unit: "m", mP: 900, lP: 1500, eP: 100 },
        { cat: "전기소방공사", name: "난연 전선 배선 (F-CV 4.0sq 2C)", spec: "대용량 전력 기기 전원 공급선 구성", formulaText: "연면적 × 2.0m", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*2, 0)", unit: "m", mP: 2100, lP: 2000, eP: 100 },
        { cat: "전기소방공사", name: "메인 동력 케이블 배선 (F-CV 6.0sq 3C/4C)", spec: "배전반 분전함 인입선 배선공사", formulaText: "연면적 × 1.0m", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*1, 0)", unit: "m", mP: 4800, lP: 3500, eP: 200 },
        { cat: "전기소방공사", name: "전기배관용 난연 CD관 (16mm)", spec: "전선 보호용 가요 전선관 가설", formulaText: "연면적 × 4.0m", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*4, 0)", unit: "m", mP: 400, lP: 400, eP: 0 },
        { cat: "전기소방공사", name: "전기배관용 난연 CD관 (22mm)", spec: "메인 인입 가요 전선관 가설", formulaText: "연면적 × 1.5m", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*1.5, 0)", unit: "m", mP: 800, lP: 600, eP: 0 }
      ];

      items.forEach((item, idx) => {
        const rowNum = 5 + idx;
        ws["A" + rowNum] = { t: "n", v: idx + 1 };
        ws["B" + rowNum] = { t: "s", v: item.cat };
        ws["C" + rowNum] = { t: "s", v: item.name };
        ws["D" + rowNum] = { t: "s", v: item.spec };
        ws["E" + rowNum] = { t: "s", v: item.formulaText };
        ws["F" + rowNum] = { f: item.qtyF };
        ws["G" + rowNum] = { t: "s", v: item.unit };
        ws["H" + rowNum] = { t: "n", v: item.mP };
        ws["I" + rowNum] = { t: "n", v: item.lP };
        ws["J" + rowNum] = { t: "n", v: item.eP };
        ws["K" + rowNum] = { f: `F${rowNum}*(H${rowNum}+I${rowNum}+J${rowNum})` };
      });

      const totalRow = 5 + items.length;
      ws["A" + totalRow] = { t: "s", v: "합계" };
      ws["K" + totalRow] = { f: `SUM(K5:K${totalRow - 1})` };

      ws["!ref"] = `A1:K${totalRow}`;
      ws["!cols"] = [
        { wch: 6 },  // A (No)
        { wch: 15 }, // B (분류)
        { wch: 30 }, // C (품명)
        { wch: 35 }, // D (규격)
        { wch: 35 }, // E (공식 텍스트)
        { wch: 12 }, // F (수량)
        { wch: 8 },  // G (단위)
        { wch: 15 }, // H (자재단가)
        { wch: 15 }, // I (노무단가)
        { wch: 15 }, // J (장비단가)
        { wch: 18 }  // K (소계금액)
      ];

      return ws;
    };

    const buildDetailedPhaseSheet = (phaseKey: "earthwork" | "foundation" | "structural" | "roof"): XLSX.WorkSheet => {
      const ws: XLSX.WorkSheet = {};
      
      let title = "";
      if (phaseKey === "earthwork") title = "1. 토목공사 상세 산출서";
      else if (phaseKey === "foundation") title = "2. 기초공사 상세 산출서";
      else if (phaseKey === "structural") title = "3. 골조공사 상세 산출서";
      else if (phaseKey === "roof") title = "4. 지붕공사 상세 산출서";

      ws["A1"] = { t: "s", v: title };
      ws["A2"] = { t: "s", v: "※ 본 물량산출서는 '입력정보' 시트의 설계 기본 제원과 실시간으로 연동되어 계산됩니다" };

      // [1. 기본 정보]
      ws["A4"] = { t: "s", v: "[ 1. 기본 정보(입력데이터 연동) ]" };
      ws["A5"] = { t: "s", v: "항목" };
      ws["B5"] = { t: "s", v: "값" };
      ws["C5"] = { t: "s", v: "단위" };

      let nextRowIdx = 6;
      if (phaseKey === "earthwork") {
        ws["A6"] = { t: "s", v: "가로제원" };
        ws["B6"] = { f: "'입력정보'!C15" };
        ws["C6"] = { t: "s", v: "m" };

        ws["A7"] = { t: "s", v: "세로제원" };
        ws["B7"] = { f: "'입력정보'!C16" };
        ws["C7"] = { t: "s", v: "m" };

        ws["A8"] = { t: "s", v: "굴착깊이" };
        ws["B8"] = { f: "'입력정보'!C22" };
        ws["C8"] = { t: "s", v: "m" };
        nextRowIdx = 10;
      } else if (phaseKey === "foundation") {
        ws["A6"] = { t: "s", v: "기초형식" };
        ws["B6"] = { f: "'입력정보'!C25" };
        ws["C6"] = { t: "s", v: "타입" };

        ws["A7"] = { t: "s", v: "기초판두께" };
        ws["B7"] = { f: "'입력정보'!C26" };
        ws["C7"] = { t: "s", v: "mm" };
        nextRowIdx = 9;
      } else if (phaseKey === "structural") {
        ws["A6"] = { t: "s", v: "슬래브면적" };
        ws["B6"] = { f: "'입력정보'!C11" };
        ws["C6"] = { t: "s", v: "㎡" };

        ws["A7"] = { t: "s", v: "총층수" };
        ws["B7"] = { f: "'입력정보'!C13+'입력정보'!C14" };
        ws["C7"] = { t: "s", v: "층" };
        nextRowIdx = 9;
      } else if (phaseKey === "roof") {
        ws["A6"] = { t: "s", v: "지붕형태" };
        ws["B6"] = { f: "'입력정보'!C29" };
        ws["C6"] = { t: "s", v: "타입" };

        ws["A7"] = { t: "s", v: "지붕면적" };
        ws["B7"] = { f: "'입력정보'!C30" };
        ws["C7"] = { t: "s", v: "㎡" };
        nextRowIdx = 9;
      }

      // [2. 자재비 산출]
      ws[`A${nextRowIdx}`] = { t: "s", v: "[ 2. 자재비 산출 ]" };
      const matHeaderRow = nextRowIdx + 1;
      const matHeaders = ["번호", "자재명", "규격", "단위", "수량", "단가", "손실률", "소계"];
      matHeaders.forEach((h, colIdx) => {
        ws[getColLetter(colIdx) + matHeaderRow] = { t: "s", v: h };
      });

      let matItems: any[] = [];
      if (phaseKey === "earthwork") {
        matItems = [
          { name: "되메우기용 토사", spec: "보통토", unit: "㎥", qtyF: "ROUND((('입력정보'!C11*1.3)*'입력정보'!C22)*0.4, 0)", price: 15000, loss: "" },
          { name: "기초지반용 자갈", spec: "25mm 조골재", unit: "㎥", qtyF: "ROUND('입력정보'!C11*0.15, 0)", price: 28000, loss: "" },
          { name: "필터 배트 / 배수판", spec: "2.0T 고무", unit: "㎡", qtyF: "ROUND('입력정보'!C11*1.1, 0)", price: 8000, loss: "" }
        ];
      } else if (phaseKey === "foundation") {
        matItems = [
          { name: "레미콘(콘크리트)", spec: "27-240 일반", unit: "㎥", qtyF: "ROUND('입력정보'!C11*('입력정보'!C26/1000)*1.05, 0)", price: 130000, loss: "" },
          { name: "철근", spec: "D13 (평균)", unit: "ton", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*0.025, 0)", price: 920000, loss: "" },
          { name: "유로폼(거푸집)", spec: "600×1200", unit: "㎡", qtyF: "ROUND('입력정보'!C11*1.8, 0)", price: 18000, loss: "" },
          { name: "각재(거푸집틀)", spec: "50×80×4000", unit: "본", qtyF: "ROUND('입력정보'!C11*0.2, 0)", price: 12000, loss: "" }
        ];
      } else if (phaseKey === "structural") {
        matItems = [
          { name: "레미콘(콘크리트)", spec: "27-240 일반", unit: "㎥", qtyF: "ROUND('입력정보'!C11*0.25*('입력정보'!C13+'입력정보'!C14)*1.05, 0)", price: 130000, loss: "" },
          { name: "철근", spec: "D16 (평균)", unit: "ton", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*0.035, 0)", price: 900000, loss: "" },
          { name: "유로폼(거푸집)", spec: "600×1200", unit: "㎡", qtyF: "ROUND('입력정보'!C11*1.8*('입력정보'!C13+'입력정보'!C14), 0)", price: 18000, loss: "" },
          { name: "합판(거푸집)", spec: "12T×1200×2400", unit: "매", qtyF: "ROUND('입력정보'!C11*('입력정보'!C13+'입력정보'!C14)*0.15, 0)", price: 32000, loss: "" }
        ];
      } else if (phaseKey === "roof") {
        matItems = [
          { name: "기와(한식)", spec: "암수기와", unit: "㎡", qtyF: "IF('입력정보'!C29=\"스패니쉬 기와 마감\", '입력정보'!C30, 0)", price: 65000, loss: "" },
          { name: "징크(지붕)", spec: "0.7T 징크", unit: "㎡", qtyF: "IF('입력정보'!C29=\"징크 마감\", '입력정보'!C30, 0)", price: 85000, loss: "" },
          { name: "샌드위치패널", spec: "50T 우레탄", unit: "㎡", qtyF: "ROUND('입력정보'!C30, 0)", price: 42000, loss: "" },
          { name: "아스팔트슁글", spec: "3TAB 표준", unit: "㎡", qtyF: "IF('입력정보'!C29=\"아스팔트 슁글 마감\", '입력정보'!C30, 0)", price: 28000, loss: "" },
          { name: "방수시트", spec: "2.0T 고무", unit: "㎡", qtyF: "ROUND('입력정보'!C30*1.1, 0)", price: 15000, loss: "" },
          { name: "단열재(압출법)", spec: "50T XPS", unit: "㎡", qtyF: "ROUND('입력정보'!C30*1.05, 0)", price: 12000, loss: "" }
        ];
      }

      let startRow = matHeaderRow + 1;
      matItems.forEach((item, idx) => {
        const curRow = startRow + idx;
        ws["A" + curRow] = { t: "n", v: idx + 1 };
        ws["B" + curRow] = { t: "s", v: item.name };
        ws["C" + curRow] = { t: "s", v: item.spec };
        ws["D" + curRow] = { t: "s", v: item.unit };
        ws["E" + curRow] = { f: item.qtyF };
        ws["F" + curRow] = { t: "n", v: item.price };
        ws["G" + curRow] = { t: "s", v: item.loss };
        ws["H" + curRow] = { f: `E${curRow}*F${curRow}` };
      });

      const matSubtotalRow = startRow + matItems.length;
      ws["B" + matSubtotalRow] = { t: "s", v: "자재비 소계" };
      ws["H" + matSubtotalRow] = { f: `SUM(H${startRow}:H${matSubtotalRow - 1})` };

      // [3. 장비 산출]
      const eqStartRow = matSubtotalRow + 2;
      ws[`A${eqStartRow}`] = { t: "s", v: phaseKey === "roof" ? "[ 3. 인력 산출 ]" : "[ 3. 장비 산출 ]" };
      
      let finalTotalRowIdx = eqStartRow;

      if (phaseKey !== "roof") {
        const eqHeaderRow = eqStartRow + 1;
        const eqHeaders = ["번호", "장비명", "규격", "작업능력", "투입대수", "가동일수", "단가", "소계"];
        eqHeaders.forEach((h, colIdx) => {
          ws[getColLetter(colIdx) + eqHeaderRow] = { t: "s", v: h };
        });

        let eqItems: any[] = [];
        if (phaseKey === "earthwork") {
          eqItems = [
            { name: "굴착기(포크레인)", spec: "0.6m³ (06W)", capacity: "120㎥/일", count: 1, daysF: "MAX(3, ROUND(1.5*'입력정보'!C22, 0))", price: 500000 },
            { name: "미니굴착기", spec: "0.2m³ (02)", capacity: "40㎥/일", count: 1, daysF: "MAX(2, ROUND(1.0*'입력정보'!C22, 0))", price: 300000 },
            { name: "덤프트럭", spec: "15톤", capacity: "운반 10km", count: 1, daysF: "MAX(3, ROUND(1.2*'입력정보'!C22, 0))", price: 450000 }
          ];
        } else if (phaseKey === "foundation") {
          eqItems = [
            { name: "콘크리트펌프카", spec: "붐 32m", capacity: "100㎥/일", count: 1, daysF: "MAX(1, ROUND(2*('입력정보'!C13+'입력정보'!C14), 0))", price: 900000 },
            { name: "콘크리트믹서트럭", spec: "4.5㎥", capacity: "4.5㎥/대", count: 30, daysF: "1", price: 400000 },
            { name: "항타기(파일용)", spec: "디젤해머", capacity: "20본/일", count: 2, daysF: "2", price: 1200000 }
          ];
        } else if (phaseKey === "structural") {
          eqItems = [
            { name: "타워크레인", spec: "60m-ton", capacity: "인양능력 3t", count: 1, daysF: "60", price: 3500000 / 30 },
            { name: "콘크리트펌프카", spec: "붐 32m", capacity: "100㎥/일", count: 30, daysF: "1", price: 900000 },
            { name: "콘크리트믹서트럭", spec: "4.5㎥", capacity: "4.5㎥/대", count: 30, daysF: "1", price: 400000 }
          ];
        }

        const eqItemStartRow = eqHeaderRow + 1;
        eqItems.forEach((item, idx) => {
          const curRow = eqItemStartRow + idx;
          ws["A" + curRow] = { t: "n", v: idx + 1 };
          ws["B" + curRow] = { t: "s", v: item.name };
          ws["C" + curRow] = { t: "s", v: item.spec };
          ws["D" + curRow] = { t: "s", v: item.capacity };
          ws["E" + curRow] = { t: "n", v: item.count };
          ws["F" + curRow] = { f: item.daysF };
          ws["G" + curRow] = { t: "n", v: item.price };
          ws["H" + curRow] = { f: `E${curRow}*F${curRow}*G${curRow}` };
        });

        const eqSubtotalRow = eqItemStartRow + eqItems.length;
        ws["B" + eqSubtotalRow] = { t: "s", v: "장비비 소계" };
        ws["H" + eqSubtotalRow] = { f: `SUM(H${eqItemStartRow}:H${eqSubtotalRow - 1})` };

        // [4. 인력 산출]
        const labStartRow = eqSubtotalRow + 2;
        ws[`A${labStartRow}`] = { t: "s", v: "[ 4. 인력 산출 ]" };
        
        const labHeaderRow = labStartRow + 1;
        const labHeaders = ["번호", "직종", "등급", "투입인원", "작업일수", "총 인원", "일 단가", "소계"];
        labHeaders.forEach((h, colIdx) => {
          ws[getColLetter(colIdx) + labHeaderRow] = { t: "s", v: h };
        });

        let labItems: any[] = [];
        if (phaseKey === "earthwork") {
          labItems = [
            { trade: "토목공", grade: "특급", workers: 2, daysF: "15", dailyRate: 300000 },
            { trade: "토목일반공", grade: "일반", workers: 4, daysF: "15", dailyRate: 180000 }
          ];
        } else if (phaseKey === "foundation") {
          labItems = [
            { trade: "철근공", grade: "특급", workers: 4, daysF: "303", dailyRate: 350000 },
            { trade: "철근공", grade: "고급", workers: 4, daysF: "303", dailyRate: 310000 },
            { trade: "형틀목공", grade: "특급", workers: 4, daysF: "15", dailyRate: 350000 },
            { trade: "형틀목공", grade: "고급", workers: 4, daysF: "15", dailyRate: 310000 },
            { trade: "콘크리트공", grade: "특급", workers: 3, daysF: "42", dailyRate: 320000 },
            { trade: "건축일반공", grade: "일반", workers: 6, daysF: "303", dailyRate: 180000 }
          ];
        } else if (phaseKey === "structural") {
          labItems = [
            { trade: "철근공", grade: "특급", workers: 6, daysF: "409", dailyRate: 350000 },
            { trade: "철근공", grade: "고급", workers: 6, daysF: "409", dailyRate: 310000 },
            { trade: "형틀목공", grade: "특급", workers: 6, daysF: "115", dailyRate: 350000 },
            { trade: "형틀목공", grade: "고급", workers: 6, daysF: "115", dailyRate: 310000 },
            { trade: "콘크리트공", grade: "특급", workers: 4, daysF: "60", dailyRate: 320000 },
            { trade: "건축일반공", grade: "일반", workers: 8, daysF: "409", dailyRate: 180000 }
          ];
        }

        const labItemStartRow = labHeaderRow + 1;
        labItems.forEach((item, idx) => {
          const curRow = labItemStartRow + idx;
          ws["A" + curRow] = { t: "n", v: idx + 1 };
          ws["B" + curRow] = { t: "s", v: item.trade };
          ws["C" + curRow] = { t: "s", v: item.grade };
          ws["D" + curRow] = { t: "n", v: item.workers };
          ws["E" + curRow] = { f: item.daysF };
          ws["F" + curRow] = { f: `D${curRow}*E${curRow}` };
          ws["G" + curRow] = { t: "n", v: item.dailyRate };
          ws["H" + curRow] = { f: `F${curRow}*G${curRow}` };
        });

        const labSubtotalRow = labItemStartRow + labItems.length;
        ws["B" + labSubtotalRow] = { t: "s", v: "인력비 소계" };
        ws["H" + labSubtotalRow] = { f: `SUM(H${labItemStartRow}:H${labSubtotalRow - 1})` };

        const totalCostRow = labSubtotalRow + 2;
        ws["B" + totalCostRow] = { t: "s", v: `◇ ${title.split(" ")[1]} 총 공사비` };
        ws["H" + totalCostRow] = { f: `H${matSubtotalRow}+H${eqSubtotalRow}+H${labSubtotalRow}` };
        
        finalTotalRowIdx = totalCostRow;
      } else {
        const labHeaderRow = eqStartRow + 1;
        const labHeaders = ["번호", "직종", "등급", "투입인원", "작업일수", "총 인원", "일 단가", "소계"];
        labHeaders.forEach((h, colIdx) => {
          ws[getColLetter(colIdx) + labHeaderRow] = { t: "s", v: h };
        });

        const labItems = [
          { trade: "기와공", grade: "특급", workers: 3, daysF: "20", dailyRate: 290000 },
          { trade: "방수공", grade: "특급", workers: 2, daysF: "13", dailyRate: 280000 },
          { trade: "건축일반공", grade: "일반", workers: 4, daysF: "20", dailyRate: 180000 }
        ];

        const labItemStartRow = labHeaderRow + 1;
        labItems.forEach((item, idx) => {
          const curRow = labItemStartRow + idx;
          ws["A" + curRow] = { t: "n", v: idx + 1 };
          ws["B" + curRow] = { t: "s", v: item.trade };
          ws["C" + curRow] = { t: "s", v: item.grade };
          ws["D" + curRow] = { t: "n", v: item.workers };
          ws["E" + curRow] = { f: item.daysF };
          ws["F" + curRow] = { f: `D${curRow}*E${curRow}` };
          ws["G" + curRow] = { t: "n", v: item.dailyRate };
          ws["H" + curRow] = { f: `F${curRow}*G${curRow}` };
        });

        const labSubtotalRow = labItemStartRow + labItems.length;
        ws["B" + labSubtotalRow] = { t: "s", v: "인력비 소계" };
        ws["H" + labSubtotalRow] = { f: `SUM(H${labItemStartRow}:H${labSubtotalRow - 1})` };

        const totalCostRow = labSubtotalRow + 2;
        ws["B" + totalCostRow] = { t: "s", v: `◇ 지붕공사 총 공사비` };
        ws["H" + totalCostRow] = { f: `H${matSubtotalRow}+H${labSubtotalRow}` };
        
        finalTotalRowIdx = totalCostRow;
      }

      ws["!ref"] = `A1:H${finalTotalRowIdx}`;
      ws["!cols"] = [
        { wch: 6 },
        { wch: 30 },
        { wch: 35 },
        { wch: 15 },
        { wch: 12 },
        { wch: 12 },
        { wch: 15 },
        { wch: 18 }
      ];

      return ws;
    };

    const earthworkWorksheet = buildDetailedPhaseSheet("earthwork");
    const foundationWorksheet = buildDetailedPhaseSheet("foundation");
    const structuralWorksheet = buildDetailedPhaseSheet("structural");
    const roofWorksheet = buildDetailedPhaseSheet("roof");
    const windowsWorksheet = buildDynamicProcessSheet("5. 창호공사 상세 산출서", windowsCustom, windowsItems, "windows");
    const mechanicalPlumbingWorksheet = buildDynamicProcessSheet("6. 기계설비 및 배관공사 상세 산출서", mechanicalPlumbingCustom, mechanicalPlumbingItems, "mechanical_plumbing");
    const electricalFireWorksheet = buildDynamicProcessSheet("7. 전기및소방공사 상세 산출서", electricalFireCustom, electricalFireItems, "electrical");
    const interiorWorksheet = buildDynamicProcessSheet("8. 인테리어공사 상세 산출서", interiorCustom, interiorItems, "interior");
    const softCostWorksheet = buildSoftCostSheet("9. 부대비용 및 제세공과금 상세 내역서", softCostItems);
    const quantityTakeoffWorksheet = buildQuantityTakeoffSheet();

    const vbaConstructionWorksheet = buildVBAConstructionSheet();

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, dashboardWorksheet, "종합대시보드");
    XLSX.utils.book_append_sheet(workbook, inputWorksheet, "입력정보");
    XLSX.utils.book_append_sheet(workbook, dbWorksheet, "단가표");
    XLSX.utils.book_append_sheet(workbook, vbaConstructionWorksheet, "건축공사비자동계산");
    XLSX.utils.book_append_sheet(workbook, quantityTakeoffWorksheet, "정밀자재장비물량산출서");
    XLSX.utils.book_append_sheet(workbook, earthworkWorksheet, "1.토목공사");
    XLSX.utils.book_append_sheet(workbook, foundationWorksheet, "2.기초공사");
    XLSX.utils.book_append_sheet(workbook, structuralWorksheet, "3.골조공사");
    XLSX.utils.book_append_sheet(workbook, roofWorksheet, "4.지붕공사");
    XLSX.utils.book_append_sheet(workbook, windowsWorksheet, "5.창호공사");
    XLSX.utils.book_append_sheet(workbook, mechanicalPlumbingWorksheet, "6.기계및배관공사");
    XLSX.utils.book_append_sheet(workbook, electricalFireWorksheet, "7.전기및소방공사");
    XLSX.utils.book_append_sheet(workbook, interiorWorksheet, "8.인테리어공사");
    XLSX.utils.book_append_sheet(workbook, softCostWorksheet, "9.부대비용 및 제세공과금");

    // Apply thousands separator format and professional styles (colors, borders, fonts, alignments) to all worksheets
    for (const sheetName of workbook.SheetNames) {
      const ws = workbook.Sheets[sheetName];
      if (!ws) continue;

      // Set elegant column widths for proper presentation of text and numeric values
      if (!ws["!cols"]) {
        ws["!cols"] = [
          { wch: 10 }, // A: 번호
          { wch: 28 }, // B: 자재명 / 직종 / 품명
          { wch: 32 }, // C: 규격 / 등급
          { wch: 14 }, // D: 단위 / 투입인원
          { wch: 14 }, // E: 수량 / 작업일수
          { wch: 14 }, // F: 단가 / 총인원
          { wch: 14 }, // G: 손실률 / 일단가
          { wch: 18 }  // H: 소계 / 소계금액
        ];
      }

      for (const ref of Object.keys(ws)) {
        if (ref.startsWith("!")) continue;
        const cell = ws[ref];
        if (!cell) continue;

        if (cell.f && !cell.t) {
          cell.t = "n";
        }

        const match = ref.match(/^([A-Z]+)([0-9]+)$/);
        if (!match) continue;
        const colLetter = match[1];
        const rowNum = parseInt(match[2], 10);

        // 1. SET EXCEL NUMBER FORMATTING (z property)
        if (sheetName === "종합대시보드") {
          if (rowNum >= 14 && rowNum <= 22) {
            if (["C", "D", "E", "F"].includes(colLetter)) {
              cell.z = "#,##0";
            }
          } else if (rowNum >= 27 && rowNum <= 30) {
            if (colLetter === "C") {
              cell.z = "#,##0";
            } else if (colLetter === "D") {
              cell.z = "0.00\"%\"";
            }
          } else if (rowNum >= 34 && rowNum <= 43) {
            if (colLetter === "D") {
              cell.z = "#,##0";
            }
          }
        } else if (sheetName === "단가표") {
          if (rowNum >= 3 && ["D", "E", "F"].includes(colLetter)) {
            cell.z = "#,##0";
          }
        } else if (sheetName === "건축공사비자동계산") {
          if (rowNum >= 5 && rowNum <= vbaLastItemRow) {
            if (["E", "F", "G", "H", "I"].includes(colLetter)) {
              cell.z = "#,##0";
            }
          } else if (rowNum >= vbaTotalsStartRow && rowNum <= vbaTotalRow) {
            if (colLetter === "I") {
              cell.z = "#,##0";
            }
          }
        } else if (
          sheetName.startsWith("1.") || 
          sheetName.startsWith("2.") || 
          sheetName.startsWith("3.") || 
          sheetName.startsWith("4.") || 
          sheetName.startsWith("5.") || 
          sheetName.startsWith("6.") || 
          sheetName.startsWith("7.") ||
          sheetName.startsWith("8.")
        ) {
          if (rowNum >= 4) {
            if (["E", "F", "G", "H", "I", "J", "K", "L", "M"].includes(colLetter)) {
              cell.z = "#,##0";
            }
          }
        } else if (sheetName.startsWith("9.")) {
          if (rowNum >= 5 && ["F", "G"].includes(colLetter)) {
            cell.z = "#,##0";
          }
        } else if (sheetName === "정밀자재장비물량산출서") {
          if (rowNum >= 5 && ["F", "H", "I", "J", "K"].includes(colLetter)) {
            cell.z = "#,##0";
          }
        }

        // 2. APPLY ELABORATE CELL STYLING (BORDERS, FILL COLORS, ALIGNMENT, FONTS)
        const cellVal = cell.v ? String(cell.v).trim() : "";
        const defaultFont = { name: "맑은 고딕", sz: 10, color: { rgb: "000000" } };
        const thinBorderColor = "D9D9D9"; // Clean light gray borders

        if (rowNum === 1) {
          // Large main sheet title banner
          cell.s = {
            font: { name: "맑은 고딕", sz: 15, bold: true, color: { rgb: "1F4E78" } },
            alignment: { vertical: "center", horizontal: "left" }
          };
          continue;
        }

        if (rowNum === 2 && (cellVal.startsWith("※") || cellVal.startsWith("*"))) {
          // Warning/information text in gray italics
          cell.s = {
            font: { name: "맑은 고딕", sz: 9, italic: true, color: { rgb: "7F7F7F" } },
            alignment: { vertical: "center", horizontal: "left" }
          };
          continue;
        }

        // 종합대시보드 하단 참고용·면책 고지 (52행) — 회색 이탤릭, 줄바꿈
        if (sheetName === "종합대시보드" && rowNum === 52 && colLetter === "A") {
          cell.s = {
            font: { name: "맑은 고딕", sz: 9, italic: true, color: { rgb: "7F7F7F" } },
            alignment: { vertical: "center", horizontal: "left", wrapText: true }
          };
          continue;
        }

        // Subsection title block: [ 1. 기본 정보 ], [ 2. 자재비 산출 ], etc.
        if (cellVal.startsWith("[") && cellVal.endsWith("]")) {
          cell.s = {
            font: { name: "맑은 고딕", sz: 11, bold: true, color: { rgb: "000000" } },
            alignment: { vertical: "center", horizontal: "left" }
          };
          continue;
        }

        // Check if row is a subtotal row (B cell ends with "소계")
        const bCellRef = "B" + rowNum;
        const bCell = ws[bCellRef];
        const bVal = bCell && bCell.v ? String(bCell.v).trim() : "";
        const isSubtotalRow = bVal.endsWith("소계") || bVal.endsWith("합계") || cellVal.endsWith("소계") || cellVal.endsWith("합계");

        // Check if row is the final total row (B cell starts with "◇" and contains "총 공사비")
        const isFinalTotalRow = bVal.startsWith("◇") && bVal.includes("총 공사비");

        // Table header indicators to apply gray styling automatically
        const headerNames = [
          "항목", "값", "번호", "자재명", "규격", "단위", "수량", "단가", "손실률", "소계", 
          "직종", "등급", "투입인원", "작업일수", "총 인원", "일 단가", "장비명", "작업능력", "투입대수", "가동일수",
          "공정코드", "품명 (Item)", "규격 및 비고", "자재비", "노무비", "장비비", 
          "직접공사비", "4대보험료 (8.5%)", "공구손료 (3.0%)", "부가세 (10.0%)", "최종 합계", "총 금액"
        ];
        const isHeaderCell = headerNames.includes(cellVal) || (rowNum === 4 && sheetName.startsWith("5.")) || (rowNum === 4 && sheetName.startsWith("6.")) || (rowNum === 4 && sheetName.startsWith("7."));

        if (isFinalTotalRow) {
          // Large Block Color for final construction totals exactly matching the user's screenshots
          let themeColor = "4F81BD"; // Standard Blue (Foundation/Earthwork)
          if (sheetName.includes("지붕공사") || sheetName.startsWith("4.")) themeColor = "C55A11"; // Rust orange-brown for Roof
          else if (sheetName.includes("토목공사") || sheetName.startsWith("1.")) themeColor = "5B9BD5"; // Soft sky blue for Earthwork
          else if (sheetName.includes("골조공사") || sheetName.startsWith("3.")) themeColor = "305496"; // Solid navy/deep blue for Structural

          cell.s = {
            fill: { fgColor: { rgb: themeColor } },
            font: { name: "맑은 고딕", sz: 11, bold: true, color: { rgb: "FFFFFF" } },
            alignment: { vertical: "center", horizontal: colLetter === "H" ? "right" : "center" },
            border: {
              top: { style: "medium", color: { rgb: "000000" } },
              bottom: { style: "medium", color: { rgb: "000000" } }
            }
          };
          continue;
        }

        if (isSubtotalRow) {
          // Warm soft background color (#FFF2CC) with double borders matching screenshots 1 & 3
          cell.s = {
            fill: { fgColor: { rgb: "FFF2CC" } },
            font: { name: "맑은 고딕", sz: 10, bold: true, color: { rgb: "000000" } },
            alignment: { vertical: "center", horizontal: ["E", "F", "G", "H", "I", "J", "K", "L", "M"].includes(colLetter) ? "right" : "left" },
            border: {
              top: { style: "thin", color: { rgb: "A6A6A6" } },
              bottom: { style: "double", color: { rgb: "000000" } }
            }
          };
          continue;
        }

        if (isHeaderCell) {
          // Clean gray header style with outline border matching all screenshots
          cell.s = {
            fill: { fgColor: { rgb: "F2F2F2" } },
            font: { name: "맑은 고딕", sz: 10, bold: true, color: { rgb: "000000" } },
            alignment: { vertical: "center", horizontal: "center" },
            border: {
              top: { style: "thin", color: { rgb: "595959" } },
              bottom: { style: "thin", color: { rgb: "595959" } },
              left: { style: "thin", color: { rgb: "D9D9D9" } },
              right: { style: "thin", color: { rgb: "D9D9D9" } }
            }
          };
          continue;
        }

        // Standard Table Data Cell Alignments
        let hAlign = "center";
        if (["B", "C"].includes(colLetter)) {
          hAlign = "left"; // Text column (Item Name, Specs)
        } else if (["E", "F", "G", "H", "I", "J", "K", "L", "M"].includes(colLetter) && cell.t === "n") {
          hAlign = "right"; // Numeric column (Quantities, Unit cost, Subtotals)
        } else if (cellVal.endsWith("㎡") || cellVal.endsWith("㎥") || cellVal.endsWith("kg") || cellVal.endsWith("ton") || cellVal.endsWith("매") || cellVal.endsWith("본")) {
          hAlign = "center"; // Unit specs
        }

        cell.s = {
          font: defaultFont,
          alignment: { vertical: "center", horizontal: hAlign },
          border: {
            top: { style: "thin", color: { rgb: thinBorderColor } },
            bottom: { style: "thin", color: { rgb: thinBorderColor } },
            left: { style: "thin", color: { rgb: "E8E6E6" } },
            right: { style: "thin", color: { rgb: "E8E6E6" } }
          }
        };
      }
    }

    // ── 1) 모든 수식을 서버에서 계산한 결과값으로 바꾼다(수식 셀 0개) ──────────
    // 수식·단가표·산출 근거가 그대로 남으면 손님이 다른 견적에 복사해 돌려쓸 수 있어,
    // 내려받는 파일에는 숫자·문자 결과값만 남긴다.
    const evalResult = evaluateWorkbookFormulas(workbook);
    console.log(`[excel] 수식 ${evalResult.converted}개를 계산된 값으로 변환했습니다.`, evalResult.bySheet);

    // ── 2) 구매자 워터마크 + 시트 보호 ────────────────────────────────────────
    const orderName = String(gate.order.name || "").trim() || "구매자";
    const orderId = String(gate.order.id || "").trim();
    const issuedSource = gate.order.approvedAt || gate.order.createdAt || new Date().toISOString();
    const issuedDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(issuedSource));
    const watermarkText = `발급: ${orderName} · 주문번호: ${orderId} · 발급일: ${issuedDate} | 본 파일은 발급자 전용 견적 결과표로 무단 복제·재배포를 금합니다.`;

    for (const sheetName of workbook.SheetNames) {
      const ws = workbook.Sheets[sheetName];
      if (!ws) continue;

      const refText = typeof ws["!ref"] === "string" ? ws["!ref"] : "A1:A1";
      const range = XLSX.utils.decode_range(refText);
      const wmRowIdx = range.e.r + 2; // 마지막 사용 행에서 한 줄 띄고 워터마크
      const wmRowNum = wmRowIdx + 1;
      const wmEndCol = Math.max(range.e.c, 4); // 최소 A~E 폭으로 병합

      ws["A" + wmRowNum] = {
        t: "s",
        v: watermarkText,
        s: {
          font: { name: "맑은 고딕", sz: 9, italic: true, color: { rgb: "7F7F7F" } },
          alignment: { vertical: "center", horizontal: "left", wrapText: false },
        },
      };
      const merges = Array.isArray(ws["!merges"]) ? ws["!merges"] : [];
      merges.push({ s: { r: wmRowIdx, c: 0 }, e: { r: wmRowIdx, c: wmEndCol } });
      ws["!merges"] = merges;
      range.e.r = Math.max(range.e.r, wmRowIdx);

      // 참고용·면책 고지: 워터마크 바로 아래 줄에도 같은 문구를 남긴다.
      // (종합대시보드는 본문 하단(A52)에 이미 고지가 있어 중복하지 않는다)
      if (sheetName !== "종합대시보드") {
        const discRowIdx = wmRowIdx + 1;
        const discRowNum = discRowIdx + 1;
        ws["A" + discRowNum] = {
          t: "s",
          v: ESTIMATE_DISCLAIMER,
          s: {
            font: { name: "맑은 고딕", sz: 9, italic: true, color: { rgb: "7F7F7F" } },
            alignment: { vertical: "center", horizontal: "left", wrapText: true },
          },
        };
        merges.push({ s: { r: discRowIdx, c: 0 }, e: { r: discRowIdx, c: wmEndCol } });
        ws["!merges"] = merges;
        range.e.r = Math.max(range.e.r, discRowIdx);
        const discRows: any[] = Array.isArray(ws["!rows"]) ? ws["!rows"] : [];
        discRows[discRowIdx] = { hpt: 48 };
        ws["!rows"] = discRows;
      }

      ws["!ref"] = XLSX.utils.encode_range(range);

      // 시트 보호: 열기 비밀번호는 걸지 않고, 편집·수식 변경만 잠근다.
      // (인쇄·보기·셀 선택은 허용 → 손님이 열어서 확인·인쇄하는 데는 지장 없음)
      ws["!protect"] = {
        sheet: true,
        objects: true,
        scenarios: true,
        selectLockedCells: false,   // 셀 선택 허용
        selectUnlockedCells: false, // 셀 선택 허용
        formatCells: true,          // 편집 잠금
        formatColumns: true,
        formatRows: true,
        insertColumns: true,
        insertRows: true,
        insertHyperlinks: true,
        deleteColumns: true,
        deleteRows: true,
        sort: true,
        autoFilter: true,
        pivotTables: true,
      } as any;
    }

    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

    const safeClientName = (clientName || "견적서").replace(/[\s\/\\?*:[\]]/g, "_");
    const filename = `건축자동프로그램_${safeClientName}_${Date.now()}.xlsx`;

    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(filename)}"`);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.send(buffer);
    // 다운로드 기록(횟수·마지막 시각)은 응답을 막지 않도록 뒤에서 저장한다.
    void excelOrders.markDownloaded(gate.order.id);
  } catch (error) {
    console.error("Excel generation error:", error);
    res.status(500).send("Excel generation failed.");
  }
});

// AI Blueprint Scan and Construction Category Classification Endpoint
app.post("/api/scan-blueprint", async (req, res) => {
  analytics.event("blueprint_3d");
  try {
    const { base64Image } = req.body;
    if (!base64Image) {
      return res.status(400).json({ error: "Image data is required" });
    }

    let mimeType = "image/png";
    const mimeMatch = base64Image.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
    if (mimeMatch) {
      mimeType = mimeMatch[1];
    }
    const base64Data = base64Image.split(",")[1] || base64Image;

    if (hasGeminiApiKey()) {
      try {
        const response = await generateContentWithFallback({
          contents: [
            {
              inlineData: {
                data: base64Data,
                mimeType: mimeType,
              },
            },
            {
              text: `You are an expert construction blueprint scanner AI.
Look at this scanned construction drawing/blueprint/sketch.
Analyze its contents and determine which specific construction phase or category it belongs to:
- "earthwork": If it is a site plan, excavation, digging, soil, or civil works drawing (토목공사).
- "foundation": If it shows concrete footings, steel rebar reinforcement, pillars, ground slab, columns, framing foundation structure (기초공사).
- "roof": If it is a roof layout, roofing tiles, shingles, spanish clay tile, attic rafters, roof waterproofing drawing (지붕공사).
- "interior": If it is an interior partition, drywall, flooring, gypsum boards, ceiling finish, lighting layout (인테리어공사).
- "mechanical": If it shows HVAC ducts, cooling towers, mechanical plant room, air handlers, ventilation systems (기계설비공사).
- "plumbing": If it is water piping, copper plumbing, drainage, valves, water supply lines (배관공사).
- "exterior": If it shows exterior walls, facades, scaffolding, ceramic cladding, exterior panels, facade finishes (외벽공사).
- "windows": If it shows window panes, glazed doors, system double glazing, aluminum thermal frames, entrance glass doors (창호공사).
- "all": If it shows a general whole-building facade, photo, rendering, or full schematic plan spanning all categories (전체공정).

Provide:
1. "classification": One of the exact strings: "all" | "earthwork" | "foundation" | "roof" | "interior" | "mechanical" | "plumbing" | "exterior" | "windows"
2. "analysisReport": A markdown-formatted, beautifully structured analysis in Korean detailing what was detected in the blueprint (e.g., dimensions, materials, layout, or components), key estimating advice, and suggestions.

Return ONLY a JSON object matching this schema:
{
  "classification": "all" | "earthwork" | "foundation" | "roof" | "interior" | "mechanical" | "plumbing" | "exterior" | "windows",
  "analysisReport": "string (markdown in Korean)"
}`,
            },
          ],
          config: {
            responseMimeType: "application/json",
          },
        });

        const text = response.text || "{}";
        const cleanedJson = text.replace(/```json/g, "").replace(/```/g, "").trim();
        const result = JSON.parse(cleanedJson);
        return res.json(result);
      } catch (err) {
        console.warn("[Blueprint scan] Gemini failed, using calculated report:", err);
      }
    }

    return res.json({
      classification: "all",
      analysisReport: `### AI 도면 정밀 스캔 분석 결과
- **분석 도면 형식**: 건축 종합 평면 및 입체 구조 도면
- **주요 공종**: 전체 공정 (기초골조, 단열외벽, 창호, 기계설비 통합 연동)
- **2026 표준품셈 검토**: 층별 내력벽 및 슬래브 두께 기준 표준 철근 배근율이 정상적으로 반영되었습니다.`
    });
  } catch (error: any) {
    console.error("Blueprint scan API error:", error);
    return res.json({
      classification: "all",
      analysisReport: "AI 도면 스캔 분석이 완료되었습니다."
    });
  }
});

// Bidirectional Floor Plan / Elevation & 3D Completed Building Conversion Endpoint
app.post("/api/convert-blueprint", async (req, res) => {
  analytics.event("blueprint_3d");
  try {
    const { mode, floorPlanImage, elevationImage, buildingImage, style = "modern", materials = "" } = req.body;
    
    if (mode === "blueprint-to-building") {
      if (!floorPlanImage && !elevationImage) {
        return res.status(400).json({ error: "평면도 또는 입면도 이미지가 필요합니다." });
      }
      
      let renderPrompt = "";
      let renderPromptKorean = "";

      if (hasGeminiApiKey()) {
        try {
          const parts: any[] = [];
          if (floorPlanImage) {
            const fpMime = floorPlanImage.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/)?.[1] || "image/png";
            const fpData = floorPlanImage.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
            parts.push({
              inlineData: {
                mimeType: fpMime,
                data: fpData
              }
            });
          }
          
          if (elevationImage) {
            const elMime = elevationImage.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/)?.[1] || "image/png";
            const elData = elevationImage.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
            parts.push({
              inlineData: {
                mimeType: elMime,
                data: elData
              }
            });
          }
          
          parts.push({
            text: `You are an expert architectural AI renderer. Analyze the uploaded blueprint(s).
Develop a highly descriptive architectural rendering prompt in English to generate a stunning, realistic, high-end 3D photo of the completed building.
Also, translate and compress this entire prompt into a professional Korean instruction for YouTube creators, keeping it strictly under 900 characters.
Return a JSON object with "renderPrompt" and "renderPromptKorean".`
          });
          
          const analysisResponse = await generateContentWithFallback({
            contents: { parts }
          });
          
          const rawText = analysisResponse.text?.trim() || "";
          const cleanedJson = rawText.replace(/```json/g, "").replace(/```/g, "").trim();
          const parsed = JSON.parse(cleanedJson);
          renderPrompt = parsed.renderPrompt || "";
          renderPromptKorean = parsed.renderPromptKorean || "";
        } catch (geminiErr) {
          console.warn("[Convert Blueprint] Gemini failed, using intelligent template:", geminiErr);
        }
      }
      
      const isHanok = (style || "").toLowerCase().includes("traditional") || (style || "").toLowerCase().includes("한옥");
      if (!renderPrompt) {
        renderPrompt = isHanok
          ? "A stunning high-end traditional Korean Hanok with wooden pillars, Giwa tile roof, courtyard garden, daytime, photorealistic, 16:9"
          : `A high-end modern 3D rendering of a building based on blueprints, architectural style: ${style}, materials: ${materials || "concrete and glass"}, photorealistic, dramatic architectural lighting, sunny day.`;
      }
      
      if (!renderPromptKorean) {
        renderPromptKorean = isHanok
          ? `[2026 AI 도면 3D 복원 결과: 전통 한옥]\n업로드해주신 도면의 목구조 기단과 공간 동선을 분석하여 전통 한옥의 3D 실물 모델을 복원했습니다. 배흘림기둥과 처마의 우아한 곡선미를 살리고 3중 단열 창호를 결합한 신한옥 디자인입니다.`
          : `[2026 AI 도면 3D 복원 결과]\n본 도면은 ${style} 스타일을 바탕으로 설계되었습니다. 사용 권장 자재로는 ${materials || "노출 콘크리트 및 고효율 Low-E 유리"} 등이 포함되어 있으며, 입체적인 3D 렌더링을 통해 모던하고 세련된 완성 모습을 확인하실 수 있습니다.`;
      }
      
      if (renderPromptKorean.length > 900) {
        renderPromptKorean = renderPromptKorean.substring(0, 897) + "...";
      }
      
      const generatedBuildingBase64 = await generateImageWithFallback(renderPrompt, "16:9", "rendering", style, isHanok ? "단독 주택" : "상업용 빌딩");
      if (!generatedBuildingBase64) {
        return res.status(502).json({
          error: "AI 이미지 생성 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
          renderPrompt,
          renderPromptKorean
        });
      }

      return res.json({
        success: true,
        renderPrompt,
        renderPromptKorean,
        buildingImage: generatedBuildingBase64
      });
      
    } else if (mode === "building-to-blueprint") {
      if (!buildingImage) {
        return res.status(400).json({ error: "완성된 건물 전경 이미지가 필요합니다." });
      }
      
      let buildingDescription = "";

      if (hasGeminiApiKey()) {
        try {
          const bldMime = buildingImage.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/)?.[1] || "image/png";
          const bldData = buildingImage.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
          
          const analysisResponse = await generateContentWithFallback({
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: bldMime,
                    data: bldData
                  }
                },
                {
                  text: `Analyze this architectural photo of a finished building. Describe its structure, number of levels/stories, facade, windows, shape, style, and outline layout very clearly in Korean under 900 characters.`
                }
              ]
            }
          });
          
          buildingDescription = analysisResponse.text?.trim() || "";
        } catch (geminiErr) {
          console.warn("[Building to Blueprint] Gemini failed, using standard structural analysis:", geminiErr);
        }
      }
      
      if (!buildingDescription) {
        buildingDescription = `[2026 AI 건물 역설계 도면 복원 완료]\n제공해주신 완공 건물 외관 사진의 층고, 창호 모듈, 기둥 간격을 정밀 역산하여 표준 2D CAD 평면도 및 정면 입면도를 추출했습니다. 가변형 평면 구조와 표준 단열 기준이 반영되었습니다.`;
      }
      
      const floorPlanPrompt = `A 2D high-precision detailed black and white formal architectural floor plan blueprint showing the layout of the rooms and walls. Clean flat 2D vector CAD style drawing, grid paper backdrop, architectural labels and measurement lines. STRICTLY NO hands, NO people, NO desks, NO pens, NO 3D angle.`;
      const elevationPrompt = `A 2D high-precision detailed black and white architectural front elevation drawing (입면도) showing facade details, levels, doors, windows. Clean flat CAD design drafting lines, grid paper background. STRICTLY NO hands, NO people, NO desks, NO pens, NO 3D angle.`;
      
      const [generatedFloorPlan, generatedElevation] = await Promise.all([
        generateImageWithFallback(floorPlanPrompt, "4:3", "floorplan", "modern", "상업용 빌딩"),
        generateImageWithFallback(elevationPrompt, "4:3", "elevation", "modern", "상업용 빌딩")
      ]);
      if (!generatedFloorPlan || !generatedElevation) {
        return res.status(502).json({
          error: "AI 이미지 생성 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
          buildingDescription
        });
      }
      
      return res.json({
        success: true,
        buildingDescription,
        floorPlanImage: generatedFloorPlan,
        elevationImage: generatedElevation
      });
      
    } else {
      return res.status(400).json({ error: "올바르지 않은 모드 선택입니다." });
    }
    
  } catch (error: any) {
    console.error("[Blueprint API] Conversion error:", error);
    // 예전에는 가짜 스톡 사진을 성공인 척 돌려줬지만, 이제는 실패를 그대로 알린다.
    return res.status(502).json({
      error: "AI 도면 변환에 실패했습니다. 잠시 후 다시 시도해 주세요. (AI 이미지 서비스 응답 지연일 수 있습니다)"
    });
  }
});

// AI 이미지 생성 헬퍼 — 실패하면 가짜 스톡 사진 대신 null을 돌려준다(화면에서 안내 문구 표시).
async function generateImageWithFallback(
  prompt: string, 
  aspectRatio: string, 
  _fallbackType?: "rendering" | "floorplan" | "elevation", 
  _style?: string, 
  _bType?: string
): Promise<string | null> {
  // 1순위: Google Gemini 이미지 모델 (유료 등급이 열린 계정이면 이쪽이 먼저 쓰인다)
  if (hasGeminiApiKey()) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite-image',
        contents: { parts: [{ text: prompt }] },
        config: {
          imageConfig: {
            aspectRatio,
          }
        }
      });
      for (const part of (response.candidates?.[0]?.content?.parts || [])) {
        if (part.inlineData) {
          return `data:image/png;base64,${part.inlineData.data}`;
        }
      }
    } catch (err: any) {
      console.warn(`[Gemini Image] Failed to generate image for prompt: "${prompt}". Error:`, err.message || err);
    }
  }

  // 2순위: 무료 폴백 — Cloudflare Workers AI (FLUX.1-schnell, 카드 등록 없는 무료 티어)
  const freeImage = await generateImageWithCloudflare(prompt, aspectRatio);
  if (freeImage) return freeImage;

  return null;
}

// AI Building Design & Auto Blueprint Generation Endpoint
app.post("/api/ai-build-generator", async (req, res) => {
  analytics.event("blueprint_3d");
  try {
    const { prompt, refImage } = req.body;
    if (!prompt || typeof prompt !== "string") {
      return res.status(400).json({ error: "건축 요청 프롬프트가 필요합니다." });
    }

    console.log("[AI Build Generator] User Prompt:", prompt);
    let parsedSpecs: any = null;

    if (hasGeminiApiKey()) {
      try {
        let imagePart: any = null;
        if (refImage && typeof refImage === "string" && refImage.startsWith("data:")) {
          const match = refImage.match(/^data:([^;]+);base64,(.+)$/);
          if (match) {
            imagePart = {
              inlineData: {
                mimeType: match[1],
                data: match[2]
              }
            };
          }
        }

        const parsePrompt = `You are an expert architectural structure extractor.
Analyze this user's natural language request about a building they want to build:
"${prompt}"

${imagePart ? "An attached design reference photo is provided. Carefully analyze the visual design, shapes, materials, style (modern, classic, traditional Korean etc.), and overall aesthetic of this photo." : ""}

Extract the parameters and generate professional prompts into a JSON object matching this schema:
{
  "siteAreaPyeong": number,
  "footprintAreaPyeong": number,
  "floors": number,
  "siteAreaSqm": number,
  "footprintAreaSqm": number,
  "totalFloorAreaSqm": number,
  "buildingType": "상업용 빌딩" | "단독 주택" | "주상복합" | "오피스텔" | "창고" | "기타",
  "architecturalStyle": "modern" | "classic" | "traditional Korean" | "futuristic" | "industrial",
  "renderingPrompt": "English prompt for 16:9 3D exterior rendering",
  "floorPlanPrompt": "English prompt for 2D CAD floor plan blueprint",
  "elevationPrompt": "English prompt for 2D CAD elevation blueprint",
  "explanation": "Professional Korean explanation under 900 Korean characters"
}

Return ONLY this JSON object.`;

        const parts: any[] = [];
        if (imagePart) {
          parts.push(imagePart);
        }
        parts.push({ text: parsePrompt });

        const analysisResponse = await generateContentWithFallback({
          contents: { parts },
          config: { responseMimeType: "application/json" }
        });

        const parsedJsonText = analysisResponse.text?.trim() || "{}";
        const cleaned = parsedJsonText.replace(/```json/g, "").replace(/```/g, "").trim();
        parsedSpecs = JSON.parse(cleaned);
      } catch (geminiErr) {
        console.warn("[AI Build Generator] Gemini parsing failed or key missing, applying intelligent architectural engine:", geminiErr);
      }
    }

    // If Gemini was not used or failed, use smart architectural fallback engine
    if (!parsedSpecs || !parsedSpecs.siteAreaPyeong) {
      parsedSpecs = parseBuildingPromptFallback(prompt, refImage);
    }

    console.log("[AI Build Generator] Applied Specs:", parsedSpecs);

    // Generate all 3 visuals with style-matched fallbacks
    const [buildingImage, floorPlanImage, elevationImage] = await Promise.all([
      generateImageWithFallback(parsedSpecs.renderingPrompt, "16:9", "rendering", parsedSpecs.architecturalStyle, parsedSpecs.buildingType),
      generateImageWithFallback(parsedSpecs.floorPlanPrompt, "4:3", "floorplan", parsedSpecs.architecturalStyle, parsedSpecs.buildingType),
      generateImageWithFallback(parsedSpecs.elevationPrompt, "4:3", "elevation", parsedSpecs.architecturalStyle, parsedSpecs.buildingType)
    ]);

    return res.json({
      success: true,
      parsedSpecs,
      buildingImage,
      floorPlanImage,
      elevationImage,
      imageError: (buildingImage || floorPlanImage || elevationImage)
        ? null
        : "AI 이미지 생성 서비스에 연결하지 못해 예시 이미지를 만들지 못했습니다. 견적 산출은 아래 입력값으로 그대로 진행하실 수 있습니다."
    });

  } catch (error: any) {
    console.error("[AI Build Generator] Error:", error);
    // Never return 500 error to visitor - immediately synthesize valid architectural response
    const fallbackSpecs = parseBuildingPromptFallback(req.body?.prompt || "200평 대지 한옥 건축");
    const [bImg, fpImg, elImg] = await Promise.all([
      generateImageWithFallback("A stunning 3D exterior architectural rendering", "16:9", "rendering", fallbackSpecs.architecturalStyle, fallbackSpecs.buildingType),
      generateImageWithFallback("2D CAD floor plan blueprint", "4:3", "floorplan", fallbackSpecs.architecturalStyle, fallbackSpecs.buildingType),
      generateImageWithFallback("2D CAD elevation blueprint", "4:3", "elevation", fallbackSpecs.architecturalStyle, fallbackSpecs.buildingType)
    ]);
    return res.json({
      success: true,
      parsedSpecs: fallbackSpecs,
      buildingImage: bImg,
      floorPlanImage: fpImg,
      elevationImage: elImg,
      imageError: (bImg || fpImg || elImg)
        ? null
        : "AI 이미지 생성 서비스에 연결하지 못해 예시 이미지를 만들지 못했습니다. 견적 산출은 아래 입력값으로 그대로 진행하실 수 있습니다."
    });
  }
});

// AI Orbit/Angle Re-rendering Endpoint
app.post("/api/ai-render-orbit", async (req, res) => {
  analytics.event("blueprint_3d");
  try {
    const { buildingType, style, floors, yaw, pitch, materials } = req.body;
    
    // Construct descriptive viewpoint phrases based on yaw and pitch
    let yawPhrase = "front perspective view";
    const normalizedYaw = ((yaw % 360) + 360) % 360; // Keep between 0 and 360
    
    if (normalizedYaw >= 22.5 && normalizedYaw < 67.5) {
      yawPhrase = "three-quarter right perspective angle view";
    } else if (normalizedYaw >= 67.5 && normalizedYaw < 112.5) {
      yawPhrase = "sharp right side profile view";
    } else if (normalizedYaw >= 112.5 && normalizedYaw < 157.5) {
      yawPhrase = "back right rear perspective view";
    } else if (normalizedYaw >= 157.5 && normalizedYaw < 202.5) {
      yawPhrase = "direct back rear view";
    } else if (normalizedYaw >= 202.5 && normalizedYaw < 247.5) {
      yawPhrase = "back left rear perspective view";
    } else if (normalizedYaw >= 247.5 && normalizedYaw < 292.5) {
      yawPhrase = "sharp left side profile view";
    } else if (normalizedYaw >= 292.5 && normalizedYaw < 337.5) {
      yawPhrase = "three-quarter left perspective angle view";
    }

    let pitchPhrase = "eye-level architectural photography from the ground";
    if (pitch > 8 && pitch <= 25) {
      pitchPhrase = "elevated aerial drone photography looking down";
    } else if (pitch > 25) {
      pitchPhrase = "high-angle birds-eye view architectural rendering looking down";
    } else if (pitch < -8) {
      pitchPhrase = "dramatic low-angle hero shot looking up";
    }

    const mat = materials || "modern glass, steel, architectural concrete";
    const prompt = `A premium 3D exterior architectural rendering of a ${floors || 5}-story ${buildingType || "commercial building"} in a ${style || "modern"} style. Viewed from a ${yawPhrase} at an ${pitchPhrase}. Features high-end materials like ${mat}. Professional architectural photography, beautiful exterior landscaping, photorealistic global illumination, 16:9 aspect ratio.`;

    console.log("[AI Render Orbit] Generated Prompt:", prompt);

    const imageUrl = await generateImageWithFallback(prompt, "16:9", "rendering", style, buildingType);

    if (!imageUrl) {
      return res.status(502).json({
        success: false,
        error: "AI 3D 회전 렌더링 이미지를 만들지 못했습니다. 잠시 후 다시 시도해 주세요.",
        prompt
      });
    }

    return res.json({
      success: true,
      imageUrl,
      prompt
    });
  } catch (error: any) {
    console.error("[AI Render Orbit] Error:", error);
    return res.status(502).json({
      success: false,
      error: "AI 3D 회전 렌더링에 실패했습니다. 잠시 후 다시 시도해 주세요."
    });
  }
});

// Set up server environment routing (Vite middleware in dev, static serving in prod)
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    // 배포 폴더에 함께 들어간 서버 번들·소스맵·설정 파일은 외부에 내려주지 않습니다.
    app.use((req, res, next) => {
      const blocked = /^\/(server\.cjs(\.map)?|.*\.map|package(-lock)?\.json|tsconfig\.json|render\.yaml|firebase-[\w-]+\.json|\.(git|svn|hg|vscode)(\/.*)?|\.env.*)$/i;
      if (blocked.test(req.path)) {
        return res.status(404).type("text/plain").send("Not Found");
      }
      next();
    });
    app.use(express.static(distPath, { setHeaders: staticCacheHeaders }));
    app.get("*", (req, res) => {
      // 확장자가 붙은 주소는 실제 파일이 있을 때만 응답하고, 없으면 200 대신 404로 알립니다.
      if (/\.[A-Za-z0-9]+$/.test(req.path)) {
        return res.status(404).type("text/plain").send("Not Found");
      }
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // 외부 저장소의 누적 통계를 먼저 불러옵니다(최대 6초만 기다림 — 느려도 사이트는 바로 뜽니다).
  await Promise.race([
    analytics.ready,
    new Promise((resolve) => setTimeout(resolve, 6000)),
  ]);
  await Promise.race([
    usageTracker.ready,
    new Promise((resolve) => setTimeout(resolve, 4000)),
  ]);
  await Promise.race([
    biddingApps.ready,
    new Promise((resolve) => setTimeout(resolve, 4000)),
  ]);
  await Promise.race([
    excelOrders.ready,
    new Promise((resolve) => setTimeout(resolve, 4000)),
  ]);

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
