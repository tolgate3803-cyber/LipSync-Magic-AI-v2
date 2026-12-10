import { useCallback, useEffect, useMemo, useState } from "react";

/**
 * 사장님 전용 방문·활동 통계 화면 (#admin)
 *
 * - 주소 끝에 #admin 을 붙여 들어오면 이 화면이 뜹니다. (일반 방문자는 볼 수 없음)
 * - 서버가 process.env.ADMIN_PASSWORD 로 확인하고, 맞으면 12시간짜리 쿠키를 줍니다.
 * - 비밀번호는 화면·메모리 어디에도 저장하지 않습니다.
 */

export type AdminDashboardProps = {
  siteTitle: string;
  siteSubtitle?: string;
  accent?: string; // 예: "#059669"
  eventLabels?: Record<string, string>;
};

type DayRow = { date: string; visitors: number; hits: number; events: Record<string, number> };
type Stats = {
  ok: boolean;
  site: string;
  serverTimeKst: string;
  today: DayRow;
  yesterday: DayRow;
  last7: { visitors: number; hits: number };
  last30: { visitors: number; hits: number };
  allTime: { visitors: number; hits: number; firstRecordDate: string };
  days: DayRow[];
  eventTotals: Record<string, number>;
  note: string;
};

const n = (v: number | undefined) => (typeof v === "number" ? v.toLocaleString("ko-KR") : "-");

const dateLabel = (iso: string) => {
  const [, m, d] = iso.split("-");
  return `${Number(m)}월 ${Number(d)}일`;
};

const weekday = (iso: string) => {
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  const dt = new Date(`${iso}T00:00:00+09:00`);
  return days[dt.getUTCDay()] ?? "";
};

export default function AdminDashboard({
  siteTitle,
  siteSubtitle,
  accent = "#059669",
  eventLabels = {},
}: AdminDashboardProps) {
  const [phase, setPhase] = useState<"checking" | "login" | "stats">("checking");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [configured, setConfigured] = useState(true);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loadedAt, setLoadedAt] = useState("");

  const loadStats = useCallback(async () => {
    const res = await fetch("/api/admin/stats", { credentials: "same-origin", cache: "no-store" });
    if (res.status === 401) {
      setPhase("login");
      return;
    }
    const data = (await res.json()) as Stats;
    if (data?.ok) {
      setStats(data);
      setPhase("stats");
      setLoadedAt(new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/whoami", { credentials: "same-origin", cache: "no-store" });
        const data = await res.json();
        if (cancelled) return;
        if (data?.authenticated) {
          await loadStats();
        } else {
          setPhase("login");
        }
      } catch {
        if (!cancelled) setPhase("login");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadStats]);

  useEffect(() => {
    if (phase !== "stats") return;
    const timer = window.setInterval(() => {
      loadStats().catch(() => {});
    }, 60000);
    return () => window.clearInterval(timer);
  }, [phase, loadStats]);

  const login = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        setPassword("");
        setConfigured(true);
        await loadStats();
      } else {
        setError(data?.error || "비밀번호가 맞지 않습니다.");
        if (res.status === 503) setConfigured(false);
      }
    } catch {
      setError("서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    try {
      await fetch("/api/admin/logout", { method: "POST", credentials: "same-origin" });
    } catch {
      /* ignore */
    }
    setStats(null);
    setPhase("login");
  };

  const eventRows = useMemo(() => {
    const totals: Record<string, number> = stats?.eventTotals || {};
    return Object.entries(totals)
      .map(([key, count]) => ({ key, count, label: eventLabels[key] || key }))
      .sort((a, b) => b.count - a.count);
  }, [stats, eventLabels]);

  const rowActivity = (events: Record<string, number>) =>
    Object.values(events || {}).reduce<number>((a, b) => a + (Number(b) || 0), 0);

  if (phase === "checking") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F4EC] px-6 text-[#1C1917]">
        <p className="text-lg font-semibold text-[#6B6459]">관리자 화면을 준비하고 있습니다…</p>
      </div>
    );
  }

  if (phase === "login") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F4EC] px-4 py-12 text-[#1C1917]">
        <div className="w-full max-w-md rounded-3xl border border-[#E0D6C4] bg-white p-7 shadow-[0_16px_50px_rgba(28,25,23,0.12)] sm:p-9">
          <div className="flex items-center gap-3">
            <span
              className="flex h-12 w-12 items-center justify-center rounded-2xl text-2xl"
              style={{ backgroundColor: `${accent}1A` }}
              aria-hidden="true"
            >
              🔒
            </span>
            <div>
              <p className="text-[13px] font-bold" style={{ color: accent }}>
                사장님 전용
              </p>
              <h1 className="text-xl font-extrabold tracking-tight">{siteTitle} 관리자</h1>
            </div>
          </div>

          <p className="mt-5 text-[15px] leading-relaxed text-[#5B554C]">
            오늘 방문자 수와 손님들이 어떤 기능을 썼는지 볼 수 있는 화면입니다.
            <br />
            비밀번호를 넣으면 열립니다.
          </p>

          <label className="mt-6 block text-sm font-bold text-[#3F3A33]" htmlFor="admin-password">
            관리자 비밀번호
          </label>
          <input
            id="admin-password"
            type="password"
            inputMode="text"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") login();
            }}
            placeholder="비밀번호"
            className="mt-2 w-full rounded-xl border border-[#D8CFC0] bg-[#FBFAF7] px-4 py-3.5 text-lg outline-none focus:border-[#059669]"
          />

          <button
            type="button"
            onClick={login}
            disabled={busy || password.length === 0}
            className="mt-4 w-full rounded-xl px-4 py-3.5 text-base font-extrabold text-white transition-opacity disabled:opacity-50"
            style={{ backgroundColor: accent }}
          >
            {busy ? "확인 중…" : "들어가기"}
          </button>

          {error ? (
            <p className="mt-3 rounded-xl bg-[#FDECEC] px-4 py-3 text-sm font-semibold text-[#B3261E]">{error}</p>
          ) : null}
          {!configured ? (
            <p className="mt-3 rounded-xl bg-[#FFF7E6] px-4 py-3 text-[13px] font-medium text-[#8A5A00]">
              서버에 관리자 비밀번호가 아직 연결되지 않았습니다. (Render 환경변수 ADMIN_PASSWORD)
            </p>
          ) : null}

          <p className="mt-6 text-[12.5px] leading-relaxed text-[#8A8378]">
            이 화면 주소는 <span className="font-semibold">주소 뒤에 #admin</span> 을 붙여야 열립니다.
            일반 방문자에게는 보이지 않습니다.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F4EC] px-4 py-8 text-[#1C1917] sm:px-8 sm:py-10">
      <div className="mx-auto w-full max-w-5xl">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[13px] font-bold" style={{ color: accent }}>
              사장님 전용 · 방문자 현황
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">{siteTitle}</h1>
            {siteSubtitle ? <p className="mt-1 text-sm text-[#6B6459]">{siteSubtitle}</p> : null}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadStats().catch(() => {})}
              className="rounded-xl border border-[#D8CFC0] bg-white px-4 py-2.5 text-sm font-bold text-[#3F3A33]"
            >
              새로고침
            </button>
            <button
              type="button"
              onClick={logout}
              className="rounded-xl border border-[#D8CFC0] bg-white px-4 py-2.5 text-sm font-bold text-[#6B6459]"
            >
              나가기
            </button>
          </div>
        </header>

        {stats ? (
          <>
            <p className="mt-3 text-[13px] text-[#8A8378]">
              오늘({dateLabel(stats.today.date)} {weekday(stats.today.date)}) 기준 · {loadedAt} 새로고침
            </p>

            <section className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-[#E0D6C4] bg-white p-4 sm:p-5">
                <p className="text-[13px] font-bold text-[#6B6459]">오늘 방문자</p>
                <p className="mt-1 text-3xl font-extrabold sm:text-4xl" style={{ color: accent }}>
                  {n(stats.today.visitors)}
                  <span className="ml-1 text-base font-bold text-[#8A8378]">명</span>
                </p>
              </div>
              <div className="rounded-2xl border border-[#E0D6C4] bg-white p-4 sm:p-5">
                <p className="text-[13px] font-bold text-[#6B6459]">오늘 접속 수</p>
                <p className="mt-1 text-3xl font-extrabold sm:text-4xl">
                  {n(stats.today.hits)}
                  <span className="ml-1 text-base font-bold text-[#8A8378]">회</span>
                </p>
              </div>
              <div className="rounded-2xl border border-[#E0D6C4] bg-white p-4 sm:p-5">
                <p className="text-[13px] font-bold text-[#6B6459]">어제 방문자</p>
                <p className="mt-1 text-3xl font-extrabold sm:text-4xl">
                  {n(stats.yesterday.visitors)}
                  <span className="ml-1 text-base font-bold text-[#8A8378]">명</span>
                </p>
              </div>
              <div className="rounded-2xl border border-[#E0D6C4] bg-white p-4 sm:p-5">
                <p className="text-[13px] font-bold text-[#6B6459]">최근 7일 방문자</p>
                <p className="mt-1 text-3xl font-extrabold sm:text-4xl">
                  {n(stats.last7.visitors)}
                  <span className="ml-1 text-base font-bold text-[#8A8378]">명</span>
                </p>
              </div>
            </section>

            <section className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-[#E0D6C4] bg-[#FBF8F1] p-4">
                <p className="text-[12.5px] font-bold text-[#6B6459]">오늘 기능 이용</p>
                <p className="mt-1 text-2xl font-extrabold">{n(rowActivity(stats.today.events))}회</p>
              </div>
              <div className="rounded-2xl border border-[#E0D6C4] bg-[#FBF8F1] p-4">
                <p className="text-[12.5px] font-bold text-[#6B6459]">최근 30일 방문자 합계</p>
                <p className="mt-1 text-2xl font-extrabold">{n(stats.last30.visitors)}명</p>
              </div>
              <div className="rounded-2xl border border-[#E0D6C4] bg-[#FBF8F1] p-4">
                <p className="text-[12.5px] font-bold text-[#6B6459]">기록 시작 이후 누적</p>
                <p className="mt-1 text-2xl font-extrabold">{n(stats.allTime.visitors)}명</p>
              </div>
            </section>

            <section className="mt-8">
              <h2 className="text-lg font-extrabold tracking-tight">손님이 쓴 기능 (최근 30일)</h2>
              {eventRows.length === 0 ? (
                <p className="mt-2 rounded-2xl border border-dashed border-[#D8CFC0] bg-white px-4 py-6 text-center text-sm text-[#8A8378]">
                  아직 기록이 없습니다. 손님이 기능을 쓰면 여기에 숫자가 쌓입니다.
                </p>
              ) : (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {eventRows.map((row) => (
                    <div
                      key={row.key}
                      className="flex items-center justify-between rounded-2xl border border-[#E0D6C4] bg-white px-4 py-3.5"
                    >
                      <span className="text-[15px] font-semibold text-[#3F3A33]">{row.label}</span>
                      <span className="text-xl font-extrabold" style={{ color: accent }}>
                        {n(row.count)}회
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-2 text-[12.5px] leading-relaxed text-[#8A8378]">
                같은 사람이 여러 번 써도 횟수는 그대로 늘어납니다. (사람 수가 아니라 이용 횟수)
              </p>
            </section>

            <section className="mt-8">
              <h2 className="text-lg font-extrabold tracking-tight">최근 14일 방문자</h2>
              <div className="mt-3 overflow-x-auto rounded-2xl border border-[#E0D6C4] bg-white">
                <table className="w-full min-w-[420px] border-collapse text-left">
                  <thead>
                    <tr className="bg-[#F3EEE3] text-[13px] font-bold text-[#5B554C]">
                      <th className="px-4 py-3">날짜</th>
                      <th className="px-4 py-3 text-right">방문자</th>
                      <th className="px-4 py-3 text-right">접속 수</th>
                      <th className="px-4 py-3 text-right">기능 이용</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...stats.days].reverse().map((day, idx) => (
                      <tr
                        key={day.date}
                        className={idx === 0 ? "bg-[#FFFDF7] text-[15px] font-bold" : "text-[15px] text-[#3F3A33]"}
                      >
                        <td className="border-t border-[#EFE8DA] px-4 py-3">
                          {dateLabel(day.date)} ({weekday(day.date)})
                          {idx === 0 ? <span className="ml-2 text-[12px] font-bold" style={{ color: accent }}>오늘</span> : null}
                        </td>
                        <td className="border-t border-[#EFE8DA] px-4 py-3 text-right">{n(day.visitors)}명</td>
                        <td className="border-t border-[#EFE8DA] px-4 py-3 text-right">{n(day.hits)}회</td>
                        <td className="border-t border-[#EFE8DA] px-4 py-3 text-right">{n(rowActivity(day.events))}회</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <p className="mt-6 rounded-2xl border border-[#E6DCC8] bg-[#FFFBF0] px-4 py-3.5 text-[13px] leading-relaxed text-[#7A6A3A]">
              ※ {stats.note}
              <br />※ 방문자는 같은 날 같은 인터넷 주소(IP)를 1명으로 세는 추정치입니다. 기록 시작: {dateLabel(stats.allTime.firstRecordDate)}
            </p>
          </>
        ) : (
          <p className="mt-8 text-[15px] text-[#6B6459]">통계를 불러오는 중입니다…</p>
        )}
      </div>
    </div>
  );
}
