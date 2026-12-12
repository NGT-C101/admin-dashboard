import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BRAND } from "@/lib/brand";
import { boardData, getBoardSettings, type BoardData } from "@/lib/board";
import { txNumber } from "@/lib/format";
import Celebrate from "./Celebrate";
import { Bars, C, Donut, Heatmap, Ring, Trend } from "./charts";
import Clock from "./Clock";
import CountUp from "./CountUp";
import Slides from "./Slides";
import Ticker from "./Ticker";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "شاشة المكتب", robots: { index: false, follow: false } };

// شاشة المكتب العامة (تلفزيون): بلا تسجيل دخول، بلا أسماء عملاء ولا مبالغ.
// شرائح تتبدّل تلقائياً، والبيانات تتحدث كل دقيقة. تتكيّف مع الشاشة الأفقية والطولية.
export default async function BoardPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await getBoardSettings();
  if (!s.token || !/^[0-9a-f]{32}$/.test(token) || token !== s.token) notFound();
  const d = await boardData(s);

  const birthdaysToday = d.occasions.filter((o) => o.kind === "birthday" && o.days === 0).map((o) => o.name.split(/\s+/)[0]);
  const ticker = [
    ...d.announcements.map((a) => ({ text: `📢 ${a.title}`, tone: a.urgent ? ("urgent" as const) : undefined })),
    ...birthdaysToday.map((n) => ({ text: `🎂 عيد ميلاد سعيد يا ${n}!`, tone: "gold" as const })),
    ...d.occasions.filter((o) => o.kind === "new").map((o) => ({ text: `👋 مرحباً بـ${o.name} في فريقنا — ${o.title}`, tone: "gold" as const })),
    ...(d.target > 0 ? [{ text: `🎯 أنجزنا ${d.doneMonth} من هدف الشهر (${d.target}) — التوقع حتى نهاية الشهر ${d.projection}` }] : []),
    ...d.recent.map((r) => ({ text: `✅ أُنجزت المعاملة ${txNumber(r.number)} — ${r.service} — بواسطة ${r.who}`, tone: "good" as const })),
  ];

  const titles: string[] = [];
  const slides: React.ReactNode[] = [];
  const add = (t: string, node: React.ReactNode) => { titles.push(t); slides.push(<div key={t} className="h-full">{node}</div>); };
  add("نظرة عامة", <Overview d={d} />);
  add("الأداء", <Performance d={d} />);
  add("الجودة والنشاط", <Quality d={d} />);
  add("الفريق", <Team d={d} />);
  if (s.showLeaderboard || s.showDue) add("لوحة الشرف", <Honor d={d} showTop={s.showLeaderboard} showDue={s.showDue} />);
  if (d.occasions.length || d.recent.length) add("مناسبات وإنجازات", <Moments d={d} />);

  return (
    <main dir="rtl" className="board-bg relative flex h-screen flex-col overflow-hidden p-8 text-white portrait:p-6">
      <style>{CSS}</style>
      <header className="mb-6 flex items-start justify-between gap-6 portrait:flex-col portrait:items-stretch">
        <div className="flex items-center gap-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={BRAND.logoOnDark} alt="" className="h-20 w-auto" />
          <div>
            <h1 className="text-4xl font-bold text-white">{BRAND.company}</h1>
            <p className="mt-1 text-xl text-white/60">{BRAND.slogan} · لوحة العمل اليومية</p>
          </div>
        </div>
        <Clock prayers={d.prayers} />
      </header>

      <Slides titles={titles} seconds={Math.min(120, Math.max(5, s.slideSeconds))}>{slides}</Slides>
      <Ticker items={ticker} />
      <Celebrate day={d.now.slice(0, 10)} month={d.month} doneToday={d.doneToday} doneMonth={d.doneMonth} target={d.target} birthdays={birthdaysToday.join("|")} />
    </main>
  );
}

const card = "rounded-3xl bg-white/[0.06] p-6 ring-1 ring-white/10 backdrop-blur-sm";
const H2 = ({ children }: { children: React.ReactNode }) => <h2 className="mb-4 text-2xl font-semibold text-white">{children}</h2>;

/** سهم مقارنة: الاتجاه بالسهم والنص (لا باللون وحده) */
function Delta({ cur, prev, label, inverse = false }: { cur: number; prev: number; label: string; inverse?: boolean }) {
  const diff = cur - prev;
  if (diff === 0) return <span className="text-base text-white/50">= مثل {label}</span>;
  const good = inverse ? diff < 0 : diff > 0;
  return <span className={`text-base ${good ? "text-emerald-300" : "text-rose-300"}`}>{diff > 0 ? "▲" : "▼"} {Math.abs(diff)} عن {label}</span>;
}

function Kpi({ label, value, tone, children }: { label: string; value: number; tone?: "good" | "bad"; children?: React.ReactNode }) {
  return (
    <div className={`${card} flex flex-col items-center justify-center text-center`}>
      <div className={`text-6xl font-bold ${tone === "bad" ? "text-rose-300" : tone === "good" ? "text-emerald-300" : ""}`}><CountUp value={value} /></div>
      <div className="mt-2 text-xl text-white/75">{label}</div>
      <div className="mt-1 h-6">{children}</div>
    </div>
  );
}

function Overview({ d }: { d: BoardData }) {
  const maxStage = Math.max(1, ...d.stages.map((x) => x.count));
  return (
    <div className="grid h-full grid-cols-3 grid-rows-[auto_1fr] gap-5 portrait:grid-cols-1 portrait:grid-rows-none">
      <div className="col-span-3 grid grid-cols-6 gap-5 portrait:col-span-1 portrait:grid-cols-3">
        <Kpi label="جارية الآن" value={d.open} />
        <Kpi label="جديدة اليوم" value={d.newToday}><Delta cur={d.newToday} prev={d.newYesterday} label="أمس" /></Kpi>
        <Kpi label="أُنجزت اليوم" value={d.doneToday} tone="good"><Delta cur={d.doneToday} prev={d.doneYesterday} label="أمس" /></Kpi>
        <Kpi label="أُنجزت هذا الشهر" value={d.doneMonth} tone="good"><Delta cur={d.doneMonth} prev={d.doneLastMonthToDate} label="الشهر الماضي" /></Kpi>
        <Kpi label="بانتظار العميل" value={d.waiting} />
        <Kpi label="متأخرة" value={d.overdue} tone={d.overdue ? "bad" : "good"}>{d.overdue === 0 && <span className="text-base text-emerald-300">✔ لا تأخير</span>}</Kpi>
      </div>
      <div className={`${card} flex flex-col items-center justify-center`}>
        <H2>🎯 هدف الشهر</H2>
        {d.target > 0 ? (
          <>
            <Ring value={d.doneMonth} max={d.target} size={260} label={`أُنجز ${d.doneMonth} من ${d.target}`}>
              <span className="text-6xl font-bold"><CountUp value={Math.round((d.doneMonth / d.target) * 100)} suffix="٪" /></span>
              <span className="text-lg text-white/70">{d.doneMonth} من {d.target}</span>
            </Ring>
            <p className="mt-4 text-xl text-white/80">التوقع حتى نهاية الشهر: <b className={d.projection >= d.target ? "text-emerald-300" : "text-amber-200"}>{d.projection}</b> {d.projection >= d.target ? "✔ على المسار" : "— نحتاج تسريعاً"}</p>
            {d.targetAuto && <p className="text-sm text-white/45">الهدف = إنجاز الشهر الماضي</p>}
          </>
        ) : <p className="text-xl text-white/60">يُحدَّد الهدف من إعدادات الشاشة.</p>}
      </div>
      <div className={`${card} col-span-2 min-h-0 overflow-hidden portrait:col-span-1`}>
        <H2>المعاملات الجارية حسب المرحلة</H2>
        <div className="grid grid-cols-2 gap-x-10 gap-y-3 portrait:grid-cols-1">
          {d.stages.map((x) => (
            <div key={x.name}>
              <div className="flex justify-between text-lg"><span className="truncate">{x.name}</span><b className="tabular-nums">{x.count}</b></div>
              <div className="mt-1 h-3 rounded-full bg-white/10"><div className="h-3 rounded-full" style={{ width: `${(x.count / maxStage) * 100}%`, background: C.blue, transition: "width 1.2s ease-out" }} /></div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Performance({ d }: { d: BoardData }) {
  return (
    <div className="grid h-full grid-cols-3 grid-rows-2 gap-5 portrait:grid-cols-1 portrait:grid-rows-none">
      <div className={`${card} col-span-2 flex min-h-0 flex-col portrait:col-span-1`}>
        <div className="flex items-center justify-between"><H2>آخر 14 يوماً</H2>
          <div className="mb-4 flex gap-5 text-lg"><span className="flex items-center gap-2"><span className="h-1 w-6 rounded" style={{ background: C.blue }} />جديدة</span><span className="flex items-center gap-2"><span className="h-1 w-6 rounded" style={{ background: C.aqua }} />منجزة</span></div>
        </div>
        <div className="min-h-0 flex-1"><Trend data={d.trend} /></div>
      </div>
      <div className={`${card} row-span-2 flex flex-col items-center portrait:row-span-1`}>
        <H2>الإنجاز في الموعد هذا الشهر</H2>
        {d.onTimeRate === null ? <p className="text-xl text-white/60">لا معاملات منجزة بموعد هذا الشهر بعد.</p> : (
          <Ring value={d.onTimeRate} size={240} color={d.onTimeRate >= 80 ? C.aqua : C.orange} label={`نسبة الإنجاز في الموعد ${d.onTimeRate}٪`}>
            <span className="text-6xl font-bold"><CountUp value={d.onTimeRate} suffix="٪" /></span>
            <span className="text-lg text-white/70">من {d.onTimeN} معاملة</span>
          </Ring>
        )}
        <div className="mt-6 w-full">
          <h3 className="mb-3 text-xl font-semibold text-white">متوسط مدة الإنجاز (90 يوماً)</h3>
          {d.durations.length ? <Bars items={d.durations.map((x) => ({ name: x.name, value: x.avg, note: `${x.count} معاملة` }))} unit="يوم" color={C.aqua} /> : <p className="text-lg text-white/50">لا بيانات بعد.</p>}
        </div>
      </div>
      <div className={`${card} col-span-2 portrait:col-span-1`}>
        <H2>أكثر الخدمات طلباً هذا الشهر</H2>
        <Donut items={d.services} />
      </div>
    </div>
  );
}

function Stars({ v }: { v: number }) {
  return <span className="text-4xl tracking-widest" aria-label={`${v} من 5`}>{[1, 2, 3, 4, 5].map((i) => <span key={i} className={i <= Math.round(v) ? "text-gold-300" : "text-white/15"}>★</span>)}</span>;
}

function Quality({ d }: { d: BoardData }) {
  return (
    <div className="grid h-full grid-cols-3 gap-5 portrait:grid-cols-1">
      <div className="flex flex-col gap-5">
        <div className={`${card} flex flex-1 flex-col items-center justify-center text-center`}>
          <H2>رضا العملاء هذا الشهر</H2>
          {d.csat === null ? <p className="text-xl text-white/60">لا استبيانات مجابة هذا الشهر بعد.</p> : (
            <>
              <div className="text-7xl font-bold">{d.csat}<span className="text-3xl text-white/50"> / 5</span></div>
              <Stars v={d.csat} />
              <p className="mt-2 text-lg text-white/60">من {d.csatN} استبيان</p>
            </>
          )}
        </div>
        {d.collection && (
          <div className={`${card} flex items-center gap-6`}>
            {d.collection.rate === null ? <div className="text-xl text-white/60">نسبة التحصيل: لا فواتير صادرة هذا الشهر بعد.</div> : (
              <>
                <Ring value={d.collection.rate} size={140} stroke={14} color={C.gold} label={`نسبة تحصيل فواتير الشهر ${d.collection.rate}٪`}>
                  <span className="text-3xl font-bold"><CountUp value={d.collection.rate} suffix="٪" /></span>
                </Ring>
                <div><div className="text-2xl font-semibold">نسبة التحصيل</div><div className="text-lg text-white/60">من فواتير هذا الشهر</div></div>
              </>
            )}
          </div>
        )}
      </div>
      <div className="col-span-2 flex flex-col gap-5 portrait:col-span-1">
        {d.comment && (
          <div className={`${card} relative overflow-hidden`}>
            <span className="absolute -top-6 right-4 text-[9rem] leading-none text-gold-300/20">”</span>
            <H2>من عملائنا</H2>
            <p className="relative text-3xl leading-relaxed text-white/90">{d.comment.text}</p>
            <div className="mt-3 text-2xl text-gold-300">{"★".repeat(d.comment.score)}</div>
          </div>
        )}
        <div className={`${card} flex-1`}>
          <H2>أوقات الذروة (آخر 4 أسابيع)</H2>
          <Heatmap heat={d.heat} from={d.hFrom} to={d.hTo} />
        </div>
      </div>
    </div>
  );
}

const GRADS = ["from-sky-500 to-indigo-600", "from-emerald-500 to-teal-700", "from-amber-400 to-orange-600", "from-fuchsia-500 to-purple-700", "from-rose-500 to-red-700", "from-cyan-400 to-blue-700"];
function Avatar({ name, photo, size = "h-16 w-16 text-2xl", ring = "" }: { name: string; photo: string | null; size?: string; ring?: string }) {
  const parts = name.split(/\s+/);
  const ini = (parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "");
  const g = GRADS[[...name].reduce((s, ch) => s + ch.charCodeAt(0), 0) % GRADS.length];
  // eslint-disable-next-line @next/next/no-img-element
  return photo ? <img src={photo} alt="" className={`${size} ${ring} shrink-0 rounded-full object-cover`} />
    : <span className={`${size} ${ring} flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${g} font-bold`}>{ini}</span>;
}

const STATUS = { in: { t: "حاضر", c: "bg-emerald-400" }, left: { t: "انصرف", c: "bg-sky-400" }, leave: { t: "إجازة", c: "bg-amber-400" }, none: { t: "لم يسجّل", c: "bg-white/30" } } as const;

function Team({ d }: { d: BoardData }) {
  const counts = { in: 0, left: 0, leave: 0, none: 0 };
  d.team.forEach((m) => counts[m.status]++);
  return (
    <div className="grid h-full grid-cols-3 gap-5 portrait:grid-cols-1">
      <div className={`${card} relative flex flex-col items-center justify-center overflow-hidden text-center`}>
        <div className="absolute inset-0 bg-gradient-to-b from-gold-300/15 to-transparent" />
        <H2>⭐ موظف الأسبوع</H2>
        {d.star ? (
          <div className="relative flex flex-col items-center">
            <Avatar name={d.star.name} photo={d.star.photo} size="h-40 w-40 text-5xl" ring="ring-4 ring-gold-300 shadow-[0_0_60px_rgba(240,208,138,.35)]" />
            <div className="mt-4 text-4xl font-bold">{d.star.name}</div>
            {d.star.title && <div className="text-xl text-white/60">{d.star.title}</div>}
            <div className="mt-4 flex gap-8 text-center">
              <div><div className="text-4xl font-bold text-gold-300"><CountUp value={d.star.points} /></div><div className="text-base text-white/60">نقطة</div></div>
              <div><div className="text-4xl font-bold"><CountUp value={d.star.done} /></div><div className="text-base text-white/60">منجزة</div></div>
              {d.star.rating !== null && <div><div className="text-4xl font-bold">{d.star.rating}</div><div className="text-base text-white/60">تقييم</div></div>}
            </div>
            <div className="mt-4 flex flex-wrap justify-center gap-2">{d.star.badges.map((b) => <span key={b.label} className="rounded-full bg-white/10 px-3 py-1 text-lg">{b.icon} {b.label}</span>)}</div>
          </div>
        ) : <p className="relative text-xl text-white/60">لا نقاط هذا الأسبوع بعد.</p>}
      </div>
      <div className={`${card} col-span-2 min-h-0 overflow-hidden portrait:col-span-1`}>
        <div className="flex items-center justify-between">
          <H2>الفريق اليوم</H2>
          <div className="mb-4 flex gap-5 text-lg">
            {(Object.keys(STATUS) as (keyof typeof STATUS)[]).map((k) => <span key={k} className="flex items-center gap-2"><span className={`h-3 w-3 rounded-full ${STATUS[k].c}`} />{STATUS[k].t} <b>{counts[k]}</b></span>)}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-4 portrait:grid-cols-2">
          {d.team.slice(0, 18).map((m) => (
            <div key={m.id} className="flex items-center gap-3 rounded-2xl bg-white/[0.04] p-3">
              <div className="relative">
                <Avatar name={m.name} photo={m.photo} size="h-14 w-14 text-xl" />
                <span className={`absolute -bottom-0.5 -left-0.5 h-4 w-4 rounded-full ring-2 ring-[#15293d] ${STATUS[m.status].c}`} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-lg font-semibold">{m.name}</div>
                <div className="flex items-center gap-2 text-sm text-white/60"><span>{STATUS[m.status].t}</span><span>·</span><span>{m.load} جارية</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-white/10"><div className="h-1.5 rounded-full" style={{ width: `${(m.load / d.maxLoad) * 100}%`, background: C.blue }} /></div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Honor({ d, showTop, showDue }: { d: BoardData; showTop: boolean; showDue: boolean }) {
  const podium = d.top.slice(0, 3);
  const order = [1, 0, 2].filter((i) => podium[i]); // الثاني، الأول، الثالث
  const heights = ["h-56", "h-40", "h-32"];
  return (
    <div className={`grid h-full gap-5 ${showTop && showDue ? "grid-cols-3" : "grid-cols-1"} portrait:grid-cols-1`}>
      {showTop && (
        <div className={`${card} col-span-2 flex flex-col portrait:col-span-1`}>
          <H2>🏆 لوحة الشرف — هذا الشهر</H2>
          {podium.length === 0 ? <p className="text-xl text-white/60">لا نقاط بعد هذا الشهر.</p> : (
            <div className="flex flex-1 items-end justify-center gap-8">
              {order.map((i) => {
                const r = podium[i];
                return (
                  <div key={r.name} className="flex w-60 flex-col items-center" style={{ animation: `board-in .8s ${0.2 * (2 - i)}s ease-out both` }}>
                    <div className="text-5xl">{["🥇", "🥈", "🥉"][i]}</div>
                    <Avatar name={r.name} photo={r.photo} size={i === 0 ? "h-28 w-28 text-4xl" : "h-20 w-20 text-3xl"} ring={i === 0 ? "ring-4 ring-gold-300" : "ring-2 ring-white/30"} />
                    <div className="mt-2 text-center text-2xl font-bold">{r.name}</div>
                    <div className="text-lg">{r.badges.map((b) => b.icon).join(" ")}</div>
                    <div className={`mt-3 flex w-full flex-col items-center justify-start rounded-t-2xl pt-4 ${heights[i]} ${i === 0 ? "bg-gradient-to-b from-gold-300/50 to-gold-300/10" : "bg-white/10"}`}>
                      <span className="text-4xl font-bold"><CountUp value={r.points} /></span><span className="text-base text-white/70">نقطة · {r.done} منجزة</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {d.top.length > 3 && (
            <div className="mt-4 flex justify-center gap-8 text-xl">
              {d.top.slice(3).map((r, k) => <span key={r.name} className="flex items-center gap-3"><b className="text-white/60">{k + 4}.</b><Avatar name={r.name} photo={r.photo} size="h-10 w-10 text-base" />{r.name} <b className="text-gold-300">{r.points}</b></span>)}
            </div>
          )}
        </div>
      )}
      {showDue && (
        <div className={`${card} min-h-0 overflow-hidden`}>
          <H2>مستحقة اليوم والمتأخرة</H2>
          {d.due.length === 0 ? <p className="text-2xl text-emerald-300">✔ لا شيء مستحق اليوم 👏</p> : (
            <ul className="space-y-2 text-lg">
              {d.due.map((t) => (
                <li key={t.number} className="rounded-xl bg-white/[0.05] px-4 py-2">
                  <div className="flex justify-between gap-3"><b className="font-mono">{txNumber(t.number)}</b><span className={t.late ? "text-rose-300" : t.waiting ? "text-amber-200" : "text-sky-300"}>{t.late ? "⚠ متأخرة" : t.waiting ? "⏸ بانتظار العميل" : t.stage}</span></div>
                  <div className="truncate text-white/70">{t.service} · {t.who}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

const OCC = { birthday: { icon: "🎂", t: "عيد ميلاد" }, anniversary: { icon: "🎊", t: "ذكرى التعيين" }, new: { icon: "👋", t: "انضم إلينا" } } as const;
const tz = { timeZone: "Asia/Riyadh" } as const;

function Moments({ d }: { d: BoardData }) {
  return (
    <div className="grid h-full grid-cols-2 gap-5 portrait:grid-cols-1">
      <div className={`${card} min-h-0 overflow-hidden`}>
        <H2>🎉 مناسبات الفريق</H2>
        {d.occasions.length === 0 ? <p className="text-xl text-white/60">لا مناسبات هذا الأسبوع.</p> : (
          <ul className="space-y-3">
            {d.occasions.slice(0, 6).map((o, k) => (
              <li key={k} className={`flex items-center gap-4 rounded-2xl p-3 ${o.days === 0 ? "bg-gold-300/20 ring-1 ring-gold-300/50" : "bg-white/[0.04]"}`}>
                <Avatar name={o.name} photo={o.photo} size="h-16 w-16 text-2xl" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-2xl font-semibold">{o.name}</div>
                  <div className="text-lg text-white/65">{OCC[o.kind].icon} {OCC[o.kind].t}{o.kind === "anniversary" && o.years ? ` — ${o.years} ${o.years === 1 ? "سنة" : o.years === 2 ? "سنتان" : o.years <= 10 ? "سنوات" : "سنة"}` : ""}</div>
                </div>
                <span className="shrink-0 text-xl font-semibold text-gold-300">{o.kind === "new" ? (o.days === 0 ? "اليوم" : `منذ ${-o.days} يوم`) : o.days === 0 ? "اليوم 🎉" : o.days === 1 ? "غداً" : `بعد ${o.days} أيام`}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className={`${card} min-h-0 overflow-hidden`}>
        <H2>✅ آخر الإنجازات</H2>
        {d.recent.length === 0 ? <p className="text-xl text-white/60">لا إنجازات خلال آخر يومين.</p> : (
          <ul className="space-y-2">
            {d.recent.slice(0, 8).map((r, k) => (
              <li key={r.number} className="flex items-center gap-4 rounded-2xl bg-white/[0.04] px-4 py-2.5" style={{ animation: `board-in .6s ${k * 0.08}s ease-out both` }}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-400/20 text-xl text-emerald-300">✓</span>
                <div className="min-w-0 flex-1"><div className="truncate text-xl"><b className="font-mono">{txNumber(r.number)}</b> · {r.service}</div><div className="text-base text-white/60">بواسطة {r.who}</div></div>
                <span className="shrink-0 text-base tabular-nums text-white/55">{new Date(r.at).toLocaleTimeString("en-GB", { ...tz, hour: "2-digit", minute: "2-digit" })}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// الحركات والخلفية المتدرجة المتحركة، وتكبير الخط مع حجم الشاشة (1920×1080 = 16px، 4K يتضاعف)
const CSS = `
html{font-size:min(0.8333vw,1.4815vh)}
@media (orientation:portrait){html{font-size:min(1.25vw,0.83vh)}}
body{background:#0b1f33;overflow:hidden}
.board-bg{background:radial-gradient(60rem 40rem at 85% -10%,rgba(51,140,237,.22),transparent 60%),radial-gradient(50rem 36rem at 0% 110%,rgba(240,208,138,.14),transparent 60%),linear-gradient(135deg,#0b1f33,#0e2740 50%,#0a1a2c);background-size:140% 140%,140% 140%,100% 100%;animation:board-bg 30s ease-in-out infinite alternate}
@keyframes board-bg{0%{background-position:0% 0%,100% 100%,0 0}100%{background-position:100% 40%,0% 60%,0 0}}
@keyframes board-in{from{opacity:0;transform:translateY(18px) scale(.985)}to{opacity:1;transform:none}}
@keyframes board-pop{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:scale(1)}}
@keyframes board-progress{from{width:0}to{width:100%}}
@keyframes board-ticker{from{transform:translateX(0)}to{transform:translateX(50%)}}
@media (prefers-reduced-motion:reduce){*{animation-duration:0s!important;transition:none!important}}
`;
