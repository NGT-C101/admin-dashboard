import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { complaintCode } from "@/lib/client-service-labels";
import { db } from "@/lib/db";
import { dealCode } from "@/lib/deals";
import { DAY_MS, GREGORIAN_MONTHS, currentMonthKey, dateKey, riyadhHM, riyadhToday } from "@/lib/time";

export const metadata = { title: "تقويم المتابعات" };
const OFFSET = 3 * 3600000;
type Ev = { day: string; time?: string; title: string; sub: string; href: string; tone: string; done?: boolean };
const TONES = {
  follow: "border-s-sky-500", meeting: "border-s-emerald-500", action: "border-s-violet-500", deal: "border-s-amber-500", complaint: "border-s-rose-500",
};
const LEGEND: [keyof typeof TONES, string][] = [["follow", "متابعة"], ["meeting", "اجتماع / زيارة"], ["action", "بند عمل من محضر"], ["deal", "خطوة صفقة"], ["complaint", "موعد حل شكوى"]];
const WEEK = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ m?: string; mine?: string }> }) {
  const user = await requireSection("clients");
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? sp.m! : currentMonthKey();
  const mine = sp.mine !== "0";
  const [y, mo] = month.split("-").map(Number);
  const start = new Date(Date.UTC(y, mo - 1, 1)), end = new Date(Date.UTC(y, mo, 1));
  const ts = { gte: new Date(start.getTime() - OFFSET), lt: new Date(end.getTime() - OFFSET) };
  const live = { archivedAt: null };
  const me = (f: string) => (mine ? { [f]: user.id } : {});
  const [follows, meetings, actions, deals, complaints] = await Promise.all([
    db.interaction.findMany({ where: { client: live, followUpAt: ts, ...(mine ? { OR: [{ assigneeId: user.id }, { assigneeId: null, createdById: user.id }] } : {}) }, select: { id: true, followUpAt: true, followUpNote: true, followUpDone: true, summary: true, client: { select: { id: true, name: true } }, assignee: { select: { name: true } } } }),
    db.interaction.findMany({ where: { client: live, type: { in: ["MEETING", "VISIT"] }, occurredAt: ts, ...me("createdById") }, select: { id: true, type: true, occurredAt: true, summary: true, client: { select: { id: true, name: true } } } }),
    db.meetingAction.findMany({ where: { dueAt: { gte: start, lt: end }, ...me("assigneeId") }, select: { id: true, title: true, dueAt: true, doneAt: true, assignee: { select: { name: true } }, interaction: { select: { client: { select: { id: true, name: true } } } } } }),
    db.deal.findMany({ where: { nextStepAt: { gte: start, lt: end }, stage: { notIn: ["WON", "LOST"] }, ...me("ownerId") }, select: { id: true, number: true, nextStep: true, nextStepAt: true, client: { select: { name: true } } } }),
    db.clientComplaint.findMany({ where: { dueAt: { gte: start, lt: end }, status: { not: "RESOLVED" }, ...me("assigneeId") }, select: { id: true, number: true, subject: true, dueAt: true, client: { select: { name: true } } } }),
  ]);
  const key = (d: Date) => dateKey(new Date(d.getTime() + OFFSET));
  const evs = ([
    ...follows.map((f) => ({ day: key(f.followUpAt!), time: riyadhHM(f.followUpAt!), title: `متابعة ${f.client.name}`, sub: [f.followUpNote ?? f.summary, f.assignee?.name].filter(Boolean).join(" · "), href: `/clients/directory/${f.client.id}?tab=communications`, tone: TONES.follow, done: f.followUpDone })),
    ...meetings.map((m) => ({ day: key(m.occurredAt), time: riyadhHM(m.occurredAt), title: `${m.type === "VISIT" ? "زيارة" : "اجتماع"} — ${m.client.name}`, sub: m.summary, href: `/clients/directory/${m.client.id}?tab=communications`, tone: TONES.meeting })),
    ...actions.map((a) => ({ day: dateKey(a.dueAt!), title: a.title, sub: [a.interaction.client.name, a.assignee?.name].filter(Boolean).join(" · "), href: `/clients/directory/${a.interaction.client.id}?tab=communications`, tone: TONES.action, done: !!a.doneAt })),
    ...deals.map((d) => ({ day: dateKey(d.nextStepAt!), title: `${dealCode(d.number)} — ${d.client.name}`, sub: d.nextStep ?? "الخطوة التالية", href: `/clients/pipeline/${d.id}`, tone: TONES.deal })),
    ...complaints.map((c) => ({ day: dateKey(c.dueAt!), title: `${complaintCode(c.number)} — ${c.client.name}`, sub: c.subject, href: `/clients/complaints/${c.id}`, tone: TONES.complaint })),
  ] as Ev[]).sort((a, b) => (a.day + (a.time ?? "00:00")).localeCompare(b.day + (b.time ?? "00:00")));
  const byDay = new Map<string, Ev[]>();
  for (const e of evs) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
  const days = Math.round((end.getTime() - start.getTime()) / DAY_MS);
  const lead = start.getUTCDay();
  const today = dateKey(riyadhToday());
  const shift = (n: number) => { const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const href = (o: { m?: string; mine?: string }) => `/clients/calendar?${new URLSearchParams({ m: month, ...(mine ? {} : { mine: "0" }), ...o })}`;
  const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-sm border ${on ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`;
  const Item = ({ e }: { e: Ev }) => (
    <Link href={e.href} className={`block min-w-0 rounded border-s-4 bg-neutral-50 px-1.5 py-1 text-[11px] leading-tight hover:bg-neutral-100 ${e.tone} ${e.done ? "opacity-50 line-through" : ""}`} title={`${e.title}\n${e.sub}`}>
      <span className="block truncate font-semibold">{e.time && <span dir="ltr" className="me-1 font-normal text-neutral-500">{e.time}</span>}{e.title}</span>
      <span className="block truncate text-neutral-500">{e.sub}</span>
    </Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="تقويم المتابعات" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "تقويم المتابعات" }]} />
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href({ m: shift(-1) })} className="btn-secondary !px-2 !py-1.5" aria-label="الشهر السابق"><ChevronRight size={16} /></Link>
        <h2 className="min-w-36 text-center text-lg font-bold text-white">{GREGORIAN_MONTHS[mo - 1]} {y}</h2>
        <Link href={href({ m: shift(1) })} className="btn-secondary !px-2 !py-1.5" aria-label="الشهر التالي"><ChevronLeft size={16} /></Link>
        {month !== currentMonthKey() && <Link href={href({ m: currentMonthKey() })} className="link text-sm">الشهر الحالي</Link>}
        <span className="ms-auto flex gap-2">
          <Link href={href({ mine: "1" })} className={chip(mine)}>مواعيدي</Link>
          <Link href={href({ mine: "0" })} className={chip(!mine)}>كل الفريق</Link>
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
