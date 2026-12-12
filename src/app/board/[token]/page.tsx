import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BRAND } from "@/lib/brand";
import { boardData, getBoardSettings } from "@/lib/board";
import { txNumber } from "@/lib/format";
import Clock from "./Clock";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "شاشة المكتب", robots: { index: false, follow: false } };

// شاشة المكتب العامة (تلفزيون): بلا تسجيل دخول، بلا أسماء عملاء ولا مبالغ
export default async function BoardPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await getBoardSettings();
  if (!s.token || !/^[0-9a-f]{32}$/.test(token) || token !== s.token) notFound();
  const d = await boardData(s);
  const maxStage = Math.max(1, ...d.stages.map((x) => x.count));

  return (
    <main dir="rtl" className="min-h-screen bg-[#0b1f33] p-8 text-white">
      <div className="mb-8 flex items-start justify-between gap-6">
        <div>
          <h1 className="text-4xl font-bold text-white">{BRAND.company}</h1>
          <p className="mt-2 text-xl text-white/70">لوحة العمل اليومية</p>
        </div>
        <Clock />
      </div>

      {d.announcements.length > 0 && (
        <div className="mb-6 space-y-2">
          {d.announcements.map((a) => <div key={a.id} className={`rounded-xl px-5 py-3 text-2xl ${a.urgent ? "bg-rose-600" : "bg-white/10"}`}>📢 {a.title}</div>)}
        </div>
      )}

      <div className="mb-6 grid grid-cols-3 gap-4 lg:grid-cols-6">
        <Stat label="جارية الآن" v={d.open} />
        <Stat label="جديدة اليوم" v={d.newToday} />
        <Stat label="أُنجزت اليوم" v={d.doneToday} tone="good" />
        <Stat label="أُنجزت هذا الشهر" v={d.doneMonth} tone="good" />
        <Stat label="بانتظار العميل" v={d.waiting} />
        <Stat label="متأخرة" v={d.overdue} tone={d.overdue ? "bad" : "good"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl bg-white/5 p-5">
          <h2 className="mb-4 text-2xl font-semibold text-white">المعاملات حسب المرحلة</h2>
          <div className="space-y-3">
            {d.stages.map((x) => (
              <div key={x.name}>
                <div className="flex justify-between text-lg"><span>{x.name}</span><b>{x.count}</b></div>
                <div className="mt-1 h-3 rounded-full bg-white/10"><div className="h-3 rounded-full bg-sky-400" style={{ width: `${(x.count / maxStage) * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </section>

        {s.showDue && (
          <section className="rounded-2xl bg-white/5 p-5">
            <h2 className="mb-4 text-2xl font-semibold text-white">مستحقة اليوم والمتأخرة</h2>
            {d.due.length === 0 ? <p className="text-xl text-emerald-300">لا شيء مستحق اليوم 👏</p> : (
              <ul className="space-y-2 text-lg">
                {d.due.map((t) => (
                  <li key={t.number} className="flex items-center justify-between gap-3 rounded-lg bg-white/5 px-3 py-2">
                    <span><b className="font-mono">{txNumber(t.number)}</b> · {t.service}</span>
                    <span className="text-white/70">{t.who} · <span className={t.late ? "text-rose-300" : t.waiting ? "text-amber-300" : "text-sky-300"}>{t.late ? "متأخرة" : t.waiting ? "بانتظار العميل" : t.stage}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {s.showLeaderboard && (
          <section className="rounded-2xl bg-white/5 p-5">
            <h2 className="mb-4 text-2xl font-semibold text-white">لوحة الشرف — هذا الشهر</h2>
            {d.top.length === 0 ? <p className="text-xl text-white/60">لا نقاط بعد هذا الشهر.</p> : (
              <ol className="space-y-3 text-xl">
                {d.top.map((r, i) => (
                  <li key={r.name} className="flex items-center justify-between gap-3">
                    <span>{["🥇", "🥈", "🥉"][i] ?? `${i + 1}.`} {r.name} <span className="text-lg">{r.badges.join(" ")}</span></span>
                    <span className="font-bold text-gold-300">{r.points} نقطة</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}
      </div>
    </main>
  );
}

function Stat({ label, v, tone }: { label: string; v: number; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-2xl bg-white/5 p-5 text-center">
      <div className={`text-5xl font-bold ${tone === "bad" ? "text-rose-300" : tone === "good" ? "text-emerald-300" : ""}`}>{v}</div>
      <div className="mt-2 text-lg text-white/70">{label}</div>
    </div>
  );
}
