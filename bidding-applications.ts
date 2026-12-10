/**
 * 입찰 분석·자문 신청 접수 (제휴 업체 신청 관리)
 *
 * - 방문자는 공고 카드에서 "이 공고 분석·자문 신청"을 눌러 회사명·담당자·연락처 등을 남깁니다.
 *   (POST /api/bidding/apply — 공개)
 * - 신청 목록은 사장님(#admin, ADMIN_PASSWORD 인증)만 읽고 고칠 수 있습니다.
 *   (GET/PATCH/DELETE /api/admin/bidding-applications)
 * - Render 무료 플랜은 재시작 때 파일이 사라지므로 방문 통계와 같은 방식으로
 *   Firebase Firestore 문서(configs/jip1_bidding_apps_v1)에 바로 저장합니다.
 * - 저장하는 개인정보는 신청서에 적힌 회사명·담당자명·연락처·면허/업종·메모뿐입니다.
 *   접속 IP나 브라우저 정보는 저장하지 않습니다.
 */
import crypto from "crypto";
import type { Express, NextFunction, Request, RequestHandler, Response } from "express";

const DEFAULT_PROJECT_ID = "gen-lang-client-0252291188";
const DEFAULT_DATABASE_ID = "ai-studio-43592f94-3fb9-49c8-9989-3d96e7fb1737";
// Firebase 웹 API 키는 공개 값입니다(브라우저 번들에 이미 포함됨). 비밀 키가 아닙니다.
const DEFAULT_WEB_API_KEY = "AIzaSyA5_NFlb1fgePmDS27ZKir0Hz1IXm6W1KI";
const DOC_ID = "jip1_bidding_apps_v1";

export const BIDDING_STATUSES = ["상담대기", "약정완료", "투찰진행", "낙찰·정산", "종료"] as const;
export type BiddingStatus = (typeof BIDDING_STATUSES)[number];

type Application = {
  id: string;
  createdAt: string;
  updatedAt: string;
  company: string;
  manager: string;
  contact: string;
  license: string;
  noticeName: string;
  noticeNo: string;
  memo: string;
  status: BiddingStatus;
  adminMemo: string;
};

type StorageStatus = {
  enabled: boolean;
  state: "idle" | "ok" | "error";
  lastSyncAt: string | null;
  lastError: string | null;
};

const LIMIT = 500;

function cfg() {
  return {
    enabled: String(process.env.STATS_SYNC || "on").toLowerCase() !== "off",
    projectId: String(process.env.STATS_FIREBASE_PROJECT || DEFAULT_PROJECT_ID).trim(),
    databaseId: String(process.env.STATS_FIREBASE_DB || DEFAULT_DATABASE_ID).trim(),
    apiKey: String(process.env.STATS_FIREBASE_KEY || DEFAULT_WEB_API_KEY).trim(),
  };
}

function docUrl(c: ReturnType<typeof cfg>) {
  return (
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(c.projectId)}` +
    `/databases/${encodeURIComponent(c.databaseId)}/documents/configs/${DOC_ID}` +
    `?key=${encodeURIComponent(c.apiKey)}`
  );
}

const clean = (value: unknown, max: number): string => {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
};

export function registerBiddingApplications(
  app: Express,
  options: { requireAdmin: RequestHandler; event?: (name: string) => void },
): { ready: Promise<void> } {
  const c = cfg();
  let items: Application[] = [];
  const storage: StorageStatus = { enabled: c.enabled, state: "idle", lastSyncAt: null, lastError: null };
  let saving: Promise<void> | null = null;
  let dirty = false;

  const readRemote = async (): Promise<Application[] | null> => {
    const res = await fetch(docUrl(c), { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GET ${res.status}`);
    const body: any = await res.json();
    const raw = body?.fields?.payload?.stringValue;
    if (typeof raw !== "string" || !raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Application[]) : null;
  };

  const writeRemote = async () => {
    const payload = JSON.stringify(items);
    const res = await fetch(docUrl(c), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fields: {
          payload: { stringValue: payload },
          updatedAt: { integerValue: String(Date.now()) },
          site: { stringValue: "jip1" },
          version: { integerValue: "1" },
          checksum: { stringValue: crypto.createHash("sha256").update(payload).digest("hex").slice(0, 32) },
        },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`PATCH ${res.status} ${text.slice(0, 160)}`);
    }
    storage.state = "ok";
    storage.lastSyncAt = new Date().toISOString();
  };

  /** 저장은 한 번에 하나만 돌리고, 그 사이 변경은 이어서 한 번 더 저장합니다. */
  const persist = async () => {
    if (!c.enabled) return;
    if (saving) {
      dirty = true;
      return saving;
    }
    saving = (async () => {
      try {
        do {
          dirty = false;
          await writeRemote();
        } while (dirty);
      } catch (err) {
        storage.state = "error";
        storage.lastError = (err as Error)?.message || String(err);
        console.warn("[bidding-apps] 신청 내역 저장 실패:", storage.lastError);
      } finally {
        saving = null;
      }
    })();
    return saving;
  };

  const ready = (async () => {
    if (!c.enabled) {
      console.log("[bidding-apps] STATS_SYNC=off — 신청 내역은 서버 메모리에만 보관합니다.");
      return;
    }
    try {
      const remote = await readRemote();
      if (remote) {
        items = remote
          .filter((row) => row && typeof row.id === "string")
          .slice(-LIMIT)
          .map((row) => ({
            ...row,
            status: (BIDDING_STATUSES as readonly string[]).includes(row.status) ? row.status : "상담대기",
            adminMemo: typeof row.adminMemo === "string" ? row.adminMemo : "",
          }));
        storage.state = "ok";
        storage.lastSyncAt = new Date().toISOString();
        console.log(`[bidding-apps] 저장된 자문 신청 ${items.length}건을 불러왔습니다.`);
      }
    } catch (err) {
      storage.state = "error";
      storage.lastError = (err as Error)?.message || String(err);
      console.warn("[bidding-apps] 신청 내역 불러오기 실패:", storage.lastError);
    }
  })();

  // ── 신청 접수 속도 제한(같은 접속 주소 기준) ─────────────────
  const recent = new Map<string, number[]>();
  const ipOf = (req: Request): string => {
    const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    return forwarded || req.ip || "unknown";
  };
  const tooMany = (req: Request): boolean => {
    const ip = ipOf(req);
    const now = Date.now();
    const list = (recent.get(ip) || []).filter((t) => now - t < 60 * 60 * 1000);
    if (list.length >= 6) {
      recent.set(ip, list);
      return true;
    }
    list.push(now);
    recent.set(ip, list);
    if (recent.size > 2000) recent.delete(recent.keys().next().value as string);
    return false;
  };

  app.post("/api/bidding/apply", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (tooMany(req)) {
      res.status(429).json({ ok: false, error: "짧은 시간에 여러 번 신청되었습니다. 잠시 뒤에 다시 시도해 주세요." });
      return;
    }
    const body = req.body || {};
    const company = clean(body.company, 80);
    const manager = clean(body.manager, 40);
    const contact = clean(body.contact, 60);
    if (company.length < 2 || manager.length < 2 || contact.replace(/[^0-9]/g, "").length < 7) {
      res.status(400).json({ ok: false, error: "회사명·담당자명·연락처를 정확히 적어 주세요." });
      return;
    }
    const now = new Date().toISOString();
    const row: Application = {
      id: crypto.randomBytes(8).toString("hex"),
      createdAt: now,
      updatedAt: now,
      company,
      manager,
      contact,
      license: clean(body.license, 120),
      noticeName: clean(body.noticeName, 200),
      noticeNo: clean(body.noticeNo, 60),
      memo: clean(body.memo, 600),
      status: "상담대기",
      adminMemo: "",
    };
    items.push(row);
    if (items.length > LIMIT) items = items.slice(-LIMIT);
    options.event?.("bidding_apply");
    await persist();
    res.json({ ok: true, id: row.id, createdAt: now });
  });

  app.get("/api/admin/bidding-applications", options.requireAdmin, (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      statuses: BIDDING_STATUSES,
      items: [...items].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
      storage,
    });
  });

  app.patch("/api/admin/bidding-applications/:id", options.requireAdmin, async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const row = items.find((it) => it.id === req.params.id);
    if (!row) {
      res.status(404).json({ ok: false, error: "신청 내역을 찾지 못했습니다." });
      return;
    }
    const status = clean(req.body?.status, 20);
    if (status && !(BIDDING_STATUSES as readonly string[]).includes(status)) {
      res.status(400).json({ ok: false, error: "알 수 없는 진행 상태입니다." });
      return;
    }
    if (status) row.status = status as BiddingStatus;
    if (typeof req.body?.adminMemo === "string") row.adminMemo = clean(req.body.adminMemo, 600);
    row.updatedAt = new Date().toISOString();
    await persist();
    res.json({ ok: true, item: row });
  });

  app.delete("/api/admin/bidding-applications/:id", options.requireAdmin, async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const before = items.length;
    items = items.filter((it) => it.id !== req.params.id);
    if (items.length === before) {
      res.status(404).json({ ok: false, error: "신청 내역을 찾지 못했습니다." });
      return;
    }
    await persist();
    res.json({ ok: true });
  });

  return { ready };
}
