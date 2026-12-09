import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { txNumber } from "@/lib/format";
import { DAY_MS, GREGORIAN_MONTHS, currentMonthKey, dateKey, riyadhToday } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";
import { everyLabel } from "@/lib/tx-finance";

export const metadata = { title: "تقويم مواعيد المعاملات" };
const OFFSET = 3 * 3600000;
type Ev = { day: string; time?: string; title: string; sub: string; href: string; tone: string; done?: boolean };
const TONES = {
  due: "border-s-sky-500", late: "border-s-rose-500", waiting: "border-s-slate-400", ext: "border-s-amber-500", external: "border-s-violet-500", recurring: "border-s-emerald-500",
};
const LEGEND: [keyof typeof TONES, string][] = [
  ["due", "موعد مستهدف"], ["late", "متأخرة"], ["waiting", "بانتظار العميل"], ["ext", "تأجيل مطلوب"], ["external", "رد جهة خارجية"], ["recurring", "معاملة دورية ستُفتح"],
];
const WEEK = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export default async function TxCalendarPage({ searchParams }: { searchParams: Promise<{ m?: string; mine?: string }> }) {
  const user = await requireSection("requests");
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? sp.m! : currentMonthKey();
  const mine = sp.mine !== "0";
  const [y, mo] = month.split("-").map(Number);
  const start = new Date(Date.UTC(y, mo - 1, 1)), end = new Date(Date.UTC(y, mo, 1));
  const range = { gte: new Date(start.getTime() - OFFSET), lt: new Date(end.getTime() - OFFSET) };
  const scope = { AND: [visibleTxWhere(user), mine ? { assigneeId: user.id } : {}] };
  const now = new Date();
  const [dues, exts, externals, recurring] = await Promise.all([
    db.transaction.findMany({ where: { ...scope, stage: { kind: "OPEN" }, dueDate: range }, select: { id: true, number: true, title: true, dueDate: true, waitingSince: true, company: { select: { name: true } }, assignee: { select: { name: true } } } }),
    db.extensionRequest.findMany({ where: { status: "PENDING", requestedDue: range, transaction: scope }, select: { requestedDue: true, transaction: { select: { id: true, number: true, title: true } }, requestedBy: { select: { name: true } } } }),
    db.txExternal.findMany({ where: { status: "OPEN", dueDate: { gte: start, lt: end }, transaction: scope }, select: { party: true, task: true, dueDate: true, transaction: { select: { id: true, number: true } } } }),
    db.txRecurring.findMany({ where: { active: true, nextRunAt: { gte: start, lt: end }, ...(mine ? { assigneeId: user.id } : {}) }, select: { title: true, nextRunAt: true, everyMonths: true, company: { select: { name: true } } } }),
  ]);
  const key = (d: Date) => dateKey(new Date(d.getTime() + OFFSET));
  const evs = ([
    ...dues.map((t) => ({
      day: key(t.dueDate!), title: `${txNumber(t.number)} — ${t.title}`, sub: [t.company.name, t.assignee?.name, t.waitingSince && "بانتظار العميل"].filter(Boolean).join(" · "),
      href: `/requests/all/${t.id}`, tone: t.waitingSince ? TONES.waiting : t.dueDate! < now ? TONES.late : TONES.due,
    })),
    ...exts.map((e) => ({ day: key(e.requestedDue), title: `تأجيل مطلوب ${txNumber(e.transaction.number)}`, sub: `${e.transaction.title} · ${e.requestedBy.name}`, href: `/requests/all/${e.transaction.id}`, tone: TONES.ext })),
    ...externals.map((x) => ({ day: dateKey(x.dueDate!), title: `رد ${x.party}`, sub: `${txNumber(x.transaction.number)} · ${x.task}`, href: `/requests/all/${x.transaction.id}`, tone: TONES.external })),
    ...recurring.map((r) => ({ day: dateKey(r.nextRunAt), title: r.title, sub: `${r.company.name} · ${everyLabel(r.everyMonths)}`, href: "/requests/recurring", tone: TONES.recurring })),
  ] as Ev[]).sort((a, b) => a.day.localeCompare(b.day));
  const byDay = new Map<string, Ev[]>();
  for (const e of evs) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
  const days = Math.round((end.getTime() - start.getTime()) / DAY_MS);
  const lead = start.getUTCDay();
  const today = dateKey(riyadhToday());
  const shift = (n: number) => { const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const href = (o: { m?: string; mine?: string }) => `/requests/calendar?${new URLSearchParams({ m: month, ...(mine ? {} : { mine: "0" }), ...o })}`;
  const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-sm border ${on ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`;
  const Item = ({ e }: { e: Ev }) => (
    <Link href={e.href} className={`block min-w-0 rounded border-s-4 bg-neutral-50 px-1.5 py-1 text-[11px] leading-tight hover:bg-neutral-100 ${e.tone} ${e.done ? "opacity-50 line-through" : ""}`} title={`${e.title}\n${e.sub}`}>
      <span className="block truncate font-semibold">{e.time && <span dir="ltr" className="me-1 font-normal text-neutral-500">{e.time}</span>}{e.title}</span>
      <span className="block truncate text-neutral-500">{e.sub}</span>
    </Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="تقويم مواعيد المعاملات" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "تقويم المواعيد" }]} />
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href({ m: shift(-1) })} className="btn-secondary !px-2 !py-1.5" aria-label="الشهر السابق"><ChevronRight size={16} /></Link>
        <h2 className="min-w-36 text-center text-lg font-bold text-white">{GREGORIAN_MONTHS[mo - 1]} {y}</h2>
        <Link href={href({ m: shift(1) })} className="btn-secondary !px-2 !py-1.5" aria-label="الشهر التالي"><ChevronLeft size={16} /></Link>
        {month !== currentMonthKey() && <Link href={href({ m: currentMonthKey() })} className="link text-sm">الشهر الحالي</Link>}
        <span className="ms-auto flex gap-2">
          <Link href={href({ mine: "1" })} className={chip(mine)}>معاملاتي</Link>
          <Link href={href({ mine: "0" })} className={chip(!mine)}>كل المعاملات</Link>
        </span>
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-navy-100">
        {LEGEND.map(([k, l]) => <span key={k} className="flex items-center gap-1.5"><span className={`h-3 w-1 rounded border-s-4 ${TONES[k]}`} />{l}</span>)}
      </div>

      {/* شبكة الشهر (الشاشات الكبيرة) */}
      <div className="card hidden overflow-hidden p-0 lg:block">
        <div className="grid grid-cols-7 border-b border-neutral-200 text-center text-xs font-semibold text-neutral-500">
          {WEEK.map((w) => <div key={w} className="p-2">{w}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {Array.from({ length: lead }).map((_, i) => <div key={`b${i}`} className="min-h-28 border-b border-e border-neutral-100 bg-neutral-50/40" />)}
          {Array.from({ length: days }).map((_, i) => {
            const d = dateKey(new Date(start.getTime() + i * DAY_MS)), list = byDay.get(d) ?? [];
            return (
              <div key={d} className={`min-h-28 min-w-0 space-y-1 border-b border-e border-neutral-100 p-1.5 ${d === today ? "bg-gold-500/10" : ""}`}>
                <div className={`text-xs font-semibold ${d === today ? "text-gold-500" : "text-neutral-500"}`}>{i + 1}</div>
                {list.slice(0, 4).map((e, j) => <Item key={j} e={e} />)}
                {list.length > 4 && <p className="text-[11px] text-neutral-500">+{list.length - 4} أخرى</p>}
              </div>
            );
          })}
        </div>
      </div>

      {/* قائمة الأيام (الجوال) */}
      <div className="space-y-3 lg:hidden">
        {[...byDay.entries()].length === 0 && <div className="card p-8 text-center text-neutral-500">لا مواعيد في هذا الشهر</div>}
        {[...byDay.entries()].map(([d, list]) => (
          <section key={d} className="card space-y-2 p-3">
            <h3 className={`text-sm font-semibold ${d === today ? "text-gold-500" : ""}`}>{WEEK[new Date(`${d}T00:00:00Z`).getUTCDay()]} {Number(d.slice(8))} {GREGORIAN_MONTHS[mo - 1]}</h3>
            {list.map((e, j) => <Item key={j} e={e} />)}
          </section>
        ))}
      </div>
    </div>
  );
}
