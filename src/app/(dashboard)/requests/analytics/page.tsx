import { durationAr } from "@/lib/tx-tools";
import Link from "next/link";
import Kpi from "@/components/ui/Kpi";
import { StageFunnel } from "@/components/vis/Charts2";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatSAR, txNumber } from "@/lib/format";
import { DAY_MS, GREGORIAN_MONTHS } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";
import { txProfit } from "@/lib/tx-finance";
import { daysAr, daysSince, overdueWhere } from "@/lib/tx-workflow";
const within = (d: number) => `خلال ${daysAr(Math.max(1, Math.ceil(d)))}`;
import { stageColor } from "@/lib/stage-colors";
import { stageHex } from "@/lib/stage-icons";
import { AGE_BUCKETS, type CauseTx, ageBucket, cumulativeFlow, daysPerStage, percentile, rootCauses } from "@/lib/tx-flow";

export const metadata = { title: "تحليلات المعاملات" };

const PERIODS: [string, string, number][] = [["90", "آخر 90 يوماً", 90], ["180", "آخر 6 أشهر", 180], ["365", "آخر سنة", 365]];
const avg = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
const d1 = (v: number | null) => (v === null ? "—" : `${Math.round(v * 10) / 10} يوم`);
const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-sm border ${on ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`;

function Bar({ value, max, tone = "bg-gold-500" }: { value: number; max: number; tone?: string }) {
  return <div className="h-1.5 min-w-16 rounded-full bg-neutral-100"><div className={`h-full rounded-full ${tone}`} style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} /></div>;
}

type Agg = { name: string; n: number; days: number[]; onTime: number; withDue: number; fee: number; profit: number };
const agg = (m: Map<string, Agg>, k: string, name: string) => {
  const a = m.get(k) ?? { name, n: 0, days: [], onTime: 0, withDue: 0, fee: 0, profit: 0 };
  m.set(k, a);
  return a;
};

// لوحة تحليلات المعاملات: سرعة الإنجاز، الالتزام بالمواعيد، الاختناقات، حمل الموظفين، الاتجاه الشهري، والربحية
export default async function TxAnalyticsPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const user = await requireSection("requests");
  const { p } = await searchParams;
  const days = PERIODS.find((x) => x[0] === p)?.[2] ?? 90;
  const since = new Date(Date.now() - days * DAY_MS);
  const scope = visibleTxWhere(user);
  const money = can(user, "requests", "EDIT");
  const sixAgo = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 5, 1));

  const openList = await db.transaction.findMany({
    where: { AND: [scope, { stage: { kind: "OPEN" } }] }, take: 5000,
    select: { id: true, number: true, title: true, createdAt: true, pausedDays: true, waitingSince: true, serviceTypeId: true, stageId: true },
  });
  // قمع المراحل: المعاملات التي فُتحت في الفترة — إلى أي مرحلة وصلت (الحالية أو أبعد مرحلة مرت بها)
  const cohort = await db.transaction.findMany({
    where: { AND: [scope, { createdAt: { gte: since } }] }, take: 5000,
    select: { stage: { select: { kind: true, order: true } }, events: { where: { stageId: { not: null } }, select: { stage: { select: { order: true } } } } },
  });
  const [done, opened, openNow, overdue, waiting, load, events, stages, monthly, unreimbursed] = await Promise.all([
    db.transaction.findMany({
      where: { AND: [scope, { stage: { kind: "DONE" }, stageChangedAt: { gte: since } }] }, take: 5000,
      select: {
        id: true, createdAt: true, stageChangedAt: true, pausedDays: true, dueDate: true, fee: true, assigneeId: true,
        _count: { select: { govNotes: true, extensionRequests: true } },
        serviceType: { select: { id: true, name: true } }, govEntity: { select: { id: true, name: true } },
        externals: { select: { cost: true, status: true } }, payments: { select: { amount: true, payer: true, reimbursedAt: true } },
      },
    }),
    db.transaction.count({ where: { AND: [scope, { createdAt: { gte: since } }] } }),
    db.transaction.count({ where: { AND: [scope, { stage: { kind: "OPEN" } }] } }),
    db.transaction.count({ where: { AND: [scope, overdueWhere()] } }),
    db.transaction.count({ where: { AND: [scope, { stage: { kind: "OPEN" }, waitingSince: { not: null } }] } }),
    db.transaction.groupBy({ by: ["assigneeId"], where: { AND: [scope, { stage: { kind: "OPEN" }, assigneeId: { not: null } }] }, _count: true }),
    db.transactionEvent.findMany({
      where: { stageId: { not: null }, transaction: { AND: [scope, { OR: [{ stage: { kind: "OPEN" } }, { stageChangedAt: { gte: since } }] }] } },
      orderBy: { createdAt: "asc" }, take: 30000, select: { transactionId: true, stageId: true, createdAt: true },
    }),
    db.stage.findMany({ orderBy: { order: "asc" }, select: { id: true, name: true, kind: true, maxDays: true, color: true, order: true, wipLimit: true } }),
    db.$queryRaw<{ m: string; opened: bigint; closed: bigint }[]>`
      SELECT to_char(m, 'YYYY-MM') AS m,
        (SELECT COUNT(*) FROM "Transaction" t WHERE date_trunc('month', t."createdAt" AT TIME ZONE 'Asia/Riyadh') = m) AS opened,
        (SELECT COUNT(*) FROM "Transaction" t JOIN "Stage" s ON s.id = t."stageId" WHERE s.kind = 'DONE' AND date_trunc('month', t."stageChangedAt" AT TIME ZONE 'Asia/Riyadh') = m) AS closed
      FROM generate_series(${sixAgo}::timestamp, date_trunc('month', now()), interval '1 month') AS m`,
    money ? db.txPayment.findMany({
      where: { payer: "OFFICE", reimbursedAt: null, transaction: scope }, orderBy: { paidAt: "asc" },
      select: { amount: true, paidAt: true, transaction: { select: { id: true, number: true, title: true, company: { select: { name: true } } } } },
    }) : [],
  ]);

  // الإنجاز حسب الخدمة والجهة والموظف
  const bySvc = new Map<string, Agg>(), byEnt = new Map<string, Agg>(), byUser = new Map<string, Agg>();
  const allDays: number[] = [];
  let onTime = 0, withDue = 0, revenue = 0, profit = 0;
  for (const t of done) {
    const d = Math.max(0, (t.stageChangedAt.getTime() - t.createdAt.getTime()) / DAY_MS - t.pausedDays);
    const hasDue = !!t.dueDate, ok = hasDue && t.stageChangedAt.getTime() <= t.dueDate!.getTime() + DAY_MS;
    const pr = txProfit(t);
    allDays.push(d);
    if (hasDue) { withDue++; if (ok) onTime++; }
    revenue += pr.fee; profit += pr.profit;
    const targets: Agg[] = [agg(bySvc, t.serviceType?.id ?? "-", t.serviceType?.name ?? "بدون خدمة"), agg(byEnt, t.govEntity?.id ?? "-", t.govEntity?.name ?? "بدون جهة")];
    if (t.assigneeId) targets.push(agg(byUser, t.assigneeId, ""));
    for (const a of targets) {
      a.n++; a.days.push(d); a.fee += pr.fee; a.profit += pr.profit;
      if (hasDue) { a.withDue++; if (ok) a.onTime++; }
    }
  }
  const services = [...bySvc.values()].sort((a, b) => b.n - a.n);
  const entities = [...byEnt.values()].sort((a, b) => b.n - a.n);

  // الموظفون: الحمل الحالي + أداء الفترة
  const loadMap = new Map(load.map((l) => [l.assigneeId!, l._count]));
  const userIds = [...new Set([...loadMap.keys(), ...byUser.keys()])];
  const [users, overdueByUser] = await Promise.all([
    db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }),
    db.transaction.groupBy({ by: ["assigneeId"], where: { AND: [scope, overdueWhere(), { assigneeId: { in: userIds } }] }, _count: true }),
  ]);
  const odMap = new Map(overdueByUser.map((o) => [o.assigneeId!, o._count]));
  const team = users.map((u) => ({ ...u, open: loadMap.get(u.id) ?? 0, overdue: odMap.get(u.id) ?? 0, perf: byUser.get(u.id) })).sort((a, b) => b.open - a.open);
  const maxLoad = Math.max(1, ...team.map((t) => t.open));

  // الاختناقات: متوسط البقاء في كل مرحلة جارية (من سجل تغيّر المراحل)
  const stageDays = new Map<string, number[]>();
  const byTx = new Map<string, { stageId: string; at: Date }[]>();
  for (const e of events) byTx.set(e.transactionId, [...(byTx.get(e.transactionId) ?? []), { stageId: e.stageId!, at: e.createdAt }]);
  const now = Date.now();
  const openStage = new Set(stages.filter((s) => s.kind === "OPEN").map((s) => s.id));
  for (const list of byTx.values()) {
    list.forEach((e, i) => {
      if (!openStage.has(e.stageId)) return;
      const endAt = list[i + 1]?.at.getTime() ?? now;
      const d = (endAt - e.at.getTime()) / DAY_MS;
      if (i + 1 >= list.length && endAt === now && d > 365) return; // معاملات منسية قديمة لا تشوّه المتوسط
      stageDays.set(e.stageId, [...(stageDays.get(e.stageId) ?? []), d]);
    });
  }
  const bottlenecks = stages.filter((s) => s.kind === "OPEN" && stageDays.get(s.id)?.length)
    .map((s) => ({ ...s, avg: avg(stageDays.get(s.id)!)!, n: stageDays.get(s.id)!.length }));
  const maxStage = Math.max(1, ...bottlenecks.map((b) => b.avg));

  // ===== تحليلات التدفق =====
  const openStages = stages.filter((s) => s.kind === "OPEN");
  const doneColor = stageColor({ kind: "DONE" }).solid;
  const cfd = cumulativeFlow(byTx, stages, 12, now);
  const maxCfd = Math.max(1, ...cfd.map((c) => [...c.counts.values()].reduce((a, b) => a + b, 0) + c.done));
  // توقع مستوى الخدمة: 85% من المعاملات المنجزة خلال X يوم (لكل خدمة بها 3 معاملات فأكثر)
  const sleAll = percentile(allDays, 85);
  const sleBySvc = new Map([...bySvc.entries()].filter(([, a]) => a.days.length >= 3).map(([k, a]) => [k, percentile(a.days, 85)!]));
  // أعمار العمل الجاري
  const aged = openList.map((t) => ({ ...t, age: Math.max(0, daysSince(t.createdAt, now) - t.pausedDays) }));
  const buckets = AGE_BUCKETS.map(() => 0);
  for (const t of aged) buckets[ageBucket(t.age)]++;
  const maxBucket = Math.max(1, ...buckets);
  const beyond = aged.filter((t) => { const sle = (t.serviceTypeId ? sleBySvc.get(t.serviceTypeId) : undefined) ?? sleAll; return sle !== null && t.age > sle; }).sort((a, b) => b.age - a.age);
  // أين ضاع الوقت: المتأخرة مقابل الملتزمة بالموعد
  const order = new Map(stages.map((s) => [s.id, s.order]));
  const openIds = new Set(openStages.map((s) => s.id));
  const causeList: CauseTx[] = done.filter((t) => t.dueDate).map((t) => {
    const list = byTx.get(t.id) ?? [];
    let back = 0;
    list.forEach((e, i) => { if (i && openIds.has(e.stageId) && (order.get(e.stageId) ?? 0) < (order.get(list[i - 1].stageId) ?? 0)) back++; });
    return {
      late: t.stageChangedAt.getTime() > t.dueDate!.getTime() + DAY_MS, stageDays: daysPerStage(list, openIds), paused: t.pausedDays,
      govNotes: t._count.govNotes, extensions: t._count.extensionRequests, backMoves: back,
    };
  });
  const causes = rootCauses(causeList, openStages);
  const maxSvc = Math.max(1, ...services.map((s) => avg(s.days) ?? 0));
  const months = monthly.map((m) => ({ label: `${GREGORIAN_MONTHS[Number(m.m.slice(5)) - 1]} ${m.m.slice(2, 4)}`, opened: Number(m.opened), closed: Number(m.closed) }));
  const maxMonth = Math.max(1, ...months.flatMap((m) => [m.opened, m.closed]));
  const unreimbTotal = unreimbursed.reduce((s, x) => s + Number(x.amount), 0);

  // الوقت المستغرق خلال الفترة: حسب الخدمة (مع العائد لكل ساعة) وحسب الموظف
  const logs = await db.txTimeLog.findMany({
    where: { minutes: { not: null }, date: { gte: since }, transaction: scope }, take: 20000,
    select: { minutes: true, user: { select: { id: true, name: true } }, transaction: { select: { id: true, fee: true, serviceType: { select: { id: true, name: true } } } } },
  });
  const tSvc = new Map<string, { name: string; min: number; tx: Map<string, number> }>(), tUser = new Map<string, { name: string; min: number; tx: Set<string> }>();
  for (const l of logs) {
    const k = l.transaction.serviceType?.id ?? "-";
    const a = tSvc.get(k) ?? { name: l.transaction.serviceType?.name ?? "بدون خدمة", min: 0, tx: new Map() };
    a.min += l.minutes!; a.tx.set(l.transaction.id, Number(l.transaction.fee ?? 0)); tSvc.set(k, a);
    const u = tUser.get(l.user.id) ?? { name: l.user.name, min: 0, tx: new Set() };
    u.min += l.minutes!; u.tx.add(l.transaction.id); tUser.set(l.user.id, u);
  }
  const timeSvc = [...tSvc.values()].map((a) => ({ ...a, n: a.tx.size, fee: [...a.tx.values()].reduce((x, y) => x + y, 0) })).sort((a, b) => b.min - a.min);
  const timeUser = [...tUser.values()].sort((a, b) => b.min - a.min);

  const funnelOpen = stages.filter((st) => st.kind === "OPEN");
  const reachedOrder = (t: (typeof cohort)[number]) => t.stage.kind === "DONE" ? Infinity : Math.max(t.stage.kind === "OPEN" ? t.stage.order : -Infinity, ...t.events.map((e) => e.stage?.order ?? -Infinity));
  const funnelSteps = [
    ...funnelOpen.map((st) => ({ name: st.name, reached: cohort.filter((t) => reachedOrder(t) >= st.order).length })),
    { name: "أُنجزت", reached: cohort.filter((t) => t.stage.kind === "DONE").length },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="تحليلات المعاملات" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "التحليلات" }]} />
      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map(([k, l]) => <Link key={k} href={k === "90" ? "/requests/analytics" : `/requests/analytics?p=${k}`} className={chip((p ?? "90") === k)}>{l}</Link>)}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="فُتحت خلال الفترة" value={opened} />
        <Kpi label="أُنجزت خلال الفترة" value={done.length} />
        <Kpi label="متوسط مدة الإنجاز" value={d1(avg(allDays))} hint={sleAll !== null ? `85% تُنجز ${within(sleAll)}` : "بعد خصم أيام انتظار العميل"} />
        <Kpi label="الالتزام بالموعد" value={pct(onTime, withDue) === null ? "—" : `${pct(onTime, withDue)}%`} hint={`${onTime} من ${withDue} لها موعد`} />
        <Kpi label="جارية الآن" value={openNow} hint={waiting ? `منها ${waiting} بانتظار العميل` : undefined} />
        <Kpi label="متأخرة الآن" value={overdue} tone={overdue ? "text-rose-300" : undefined} />
      </div>

      <section className="card p-4">
        <h2 className="mb-1 font-semibold">قمع المراحل</h2>
        <p className="mb-3 text-xs text-neutral-500">من المعاملات التي فُتحت خلال الفترة: كم وصلت إلى كل مرحلة، وأين يتوقف أكبر عدد منها.</p>
        <StageFunnel total={cohort.length} steps={funnelSteps} />
      </section>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <section className="card p-4">
          <h2 className="mb-3 font-semibold">الاتجاه الشهري (آخر 6 أشهر)</h2>
          <div className="flex items-end gap-3 overflow-x-auto pb-1" style={{ height: 160 }}>
            {months.map((m) => (
              <div key={m.label} className="flex min-w-12 flex-1 flex-col items-center gap-1">
                <div className="flex h-28 w-full items-end justify-center gap-1">
                  <div className="w-3 rounded-t bg-gold-400" style={{ height: `${(m.opened / maxMonth) * 100}%` }} title={`فُتحت ${m.opened}`} />
                  <div className="w-3 rounded-t bg-emerald-500" style={{ height: `${(m.closed / maxMonth) * 100}%` }} title={`أُنجزت ${m.closed}`} />
                </div>
                <span className="text-[11px] text-neutral-500">{m.label}</span>
                <span className="text-[10px] tabular-nums text-neutral-400">{m.opened} / {m.closed}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 flex gap-4 text-xs text-neutral-500"><span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-gold-400" /> فُتحت</span><span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-emerald-500" /> أُنجزت</span></p>
        </section>

        <section className="card p-4">
          <h2 className="mb-1 font-semibold">المراحل الأبطأ (الاختناقات)</h2>
          <p className="mb-3 text-xs text-neutral-500">متوسط بقاء المعاملة في كل مرحلة جارية، مقارنةً بالحد الأقصى المحدد لها.</p>
          {bottlenecks.length === 0 ? <p className="text-sm text-neutral-500">لا توجد بيانات كافية.</p> : (
            <ul className="space-y-2">
              {bottlenecks.sort((a, b) => b.avg - a.avg).map((b) => (
                <li key={b.id} className="text-sm">
                  <div className="flex justify-between gap-2"><span>{b.name}</span><span className={`tabular-nums ${b.maxDays && b.avg > b.maxDays ? "font-semibold text-orange-700" : ""}`}>{d1(b.avg)}{b.maxDays && <span className="text-xs text-neutral-400"> / الحد {b.maxDays}</span>}</span></div>
                  <Bar value={b.avg} max={maxStage} tone={b.maxDays && b.avg > b.maxDays ? "bg-orange-500" : "bg-gold-500"} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card overflow-x-auto">
        <h2 className="p-4 pb-2 font-semibold">حسب الخدمة</h2>
        <table className="table">
          <thead><tr><th>الخدمة</th><th>أُنجزت</th><th>متوسط المدة</th><th title="85% من معاملات الخدمة أُنجزت خلال هذه المدة أو أقل">توقع 85%</th><th>الالتزام</th>{money && <><th>الأتعاب</th><th>صافي الربح</th><th>متوسط الربح</th></>}</tr></thead>
          <tbody>
            {services.map((s) => (
              <tr key={s.name}>
                <td>{s.name}</td><td className="tabular-nums">{s.n}</td>
                <td><div className="flex items-center gap-2"><span className="w-16 tabular-nums">{d1(avg(s.days))}</span><Bar value={avg(s.days) ?? 0} max={maxSvc} /></div></td>
                <td className="tabular-nums">{s.days.length >= 3 ? within(percentile(s.days, 85)!) : "—"}</td>
                <td className="tabular-nums">{pct(s.onTime, s.withDue) === null ? "—" : `${pct(s.onTime, s.withDue)}%`}</td>
                {money && <><td className="tabular-nums">{formatSAR(s.fee)}</td><td className={`tabular-nums ${s.profit < 0 ? "text-rose-600" : ""}`}>{formatSAR(s.profit)}</td><td className="tabular-nums">{formatSAR(s.profit / s.n)}</td></>}
              </tr>
            ))}
            {services.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-neutral-500">لا توجد معاملات منجزة في هذه الفترة</td></tr>}
          </tbody>
          {money && services.length > 0 && <tfoot><tr className="font-semibold"><td>الإجمالي</td><td>{done.length}</td><td>{d1(avg(allDays))}</td><td>{sleAll !== null ? within(sleAll) : "—"}</td><td /><td className="tabular-nums">{formatSAR(revenue)}</td><td className="tabular-nums">{formatSAR(profit)}</td><td /></tr></tfoot>}
        </table>
      </section>

      <section className="card p-4">
        <h2 className="font-semibold">التدفق التراكمي (آخر 12 أسبوعاً)</h2>
        <p className="mb-3 text-xs text-neutral-500">عدد المعاملات في كل مرحلة نهاية كل أسبوع، والمنجزة تراكمياً. اتساع شريحة مرحلة مع الوقت يعني تراكم العمل فيها (اختناق)، وثبات شريحة «أُنجزت» يعني توقف الإنجاز.</p>
        <div className="flex items-end gap-1.5 overflow-x-auto pb-1" style={{ height: 190 }}>
          {cfd.map((c) => (
            <div key={c.at.getTime()} className="flex min-w-9 flex-1 flex-col items-center gap-1">
              <div className="flex h-36 w-full flex-col-reverse overflow-hidden rounded-t" title={`${formatDate(c.at)}: ${openStages.map((s) => `${s.name} ${c.counts.get(s.id) ?? 0}`).join(" · ")} · أُنجزت ${c.done}`}>
                {openStages.map((s) => { const v = c.counts.get(s.id) ?? 0; return v ? <div key={s.id} style={{ height: `${(v / maxCfd) * 100}%`, background: stageHex(s, stageColor(s).solid) }} /> : null; })}
                {c.done > 0 && <div style={{ height: `${(c.done / maxCfd) * 100}%`, background: doneColor, opacity: 0.55 }} />}
              </div>
              <span className="text-[10px] text-neutral-500">{c.at.getUTCDate()}/{c.at.getUTCMonth() + 1}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 flex flex-wrap gap-3 text-xs text-neutral-500">
          {openStages.map((s) => <span key={s.id} className="flex items-center gap-1"><span className="size-2.5 rounded-sm" style={{ background: stageHex(s, stageColor(s).solid) }} /> {s.name}</span>)}
          <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm" style={{ background: doneColor, opacity: 0.55 }} /> أُنجزت</span>
        </p>
      </section>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <section className="card p-4">
          <h2 className="font-semibold">أعمار المعاملات الجارية</h2>
          <p className="mb-3 text-xs text-neutral-500">منذ فتحها بعد خصم أيام انتظار العميل. العمل الأقدم أولى بالإنهاء قبل سحب عمل جديد.</p>
          <ul className="space-y-2">
            {AGE_BUCKETS.map(([, , label], i) => (
              <li key={label} className="text-sm">
                <div className="flex justify-between gap-2"><span>{label}</span><span className="tabular-nums">{buckets[i]}</span></div>
                <Bar value={buckets[i]} max={maxBucket} tone={i >= 3 ? "bg-rose-500" : i === 2 ? "bg-amber-500" : "bg-gold-500"} />
              </li>
            ))}
          </ul>
          {beyond.length > 0 && (
            <div className="mt-4">
              <p className="text-sm font-semibold text-rose-300">تجاوزت توقع الـ 85% لخدمتها ({beyond.length})</p>
              <ul className="mt-1 space-y-1 text-sm">
                {beyond.slice(0, 6).map((t) => (
                  <li key={t.id} className="flex justify-between gap-2">
                    <Link href={`/requests/all/${t.id}`} className="link min-w-0 truncate"><bdi dir="ltr">{txNumber(t.number)}</bdi> {t.title}</Link>
                    <span className="shrink-0 tabular-nums text-rose-300">{t.age} يوم</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="card p-4">
          <h2 className="font-semibold">أين ضاع الوقت؟ (أسباب التأخير)</h2>
          <p className="mb-3 text-xs text-neutral-500">مقارنة المعاملات المنجزة متأخرةً عن موعدها ({causes.late}) بالملتزمة ({causes.ok}) خلال الفترة: متوسط كل عامل في كل مجموعة، والفرق يكشف موضع الهدر.</p>
          {causes.late === 0 || causes.ok === 0 ? <p className="text-sm text-neutral-500">{causes.late === 0 ? "لا توجد معاملات منجزة متأخرة في هذه الفترة 👏" : "لا توجد بيانات كافية للمقارنة."}</p> : (
            <>
              {causes.dayRows[0] && causes.dayRows[0].diff > 0 && (
                <p className="mb-3 rounded-lg bg-rose-500/10 p-2 text-sm">
                  المتأخرة استغرقت في المتوسط <b>{Math.round(causes.lost * 10) / 10} يوم</b> زيادة، أكثرها في <b>{causes.dayRows[0].label}</b> (+{Math.round(causes.dayRows[0].diff * 10) / 10} يوم).
                </p>
              )}
              <table className="table">
                <thead><tr><th>العامل</th><th>المتأخرة</th><th>الملتزمة</th><th>الفرق</th></tr></thead>
                <tbody>
                  {[...causes.dayRows, ...causes.countRows].map((r) => {
                    const f = (v: number) => r.unit === "day" ? `${Math.round(v * 10) / 10} يوم` : `${Math.round(v * 10) / 10}`;
                    return (
                      <tr key={r.key}>
                        <td>{r.label}</td><td className="tabular-nums">{f(r.late)}</td><td className="tabular-nums">{f(r.ok)}</td>
                        <td className={`tabular-nums ${r.diff > 0 ? "font-semibold text-rose-300" : "text-emerald-300"}`}><bdi dir="ltr">{r.diff > 0 ? "+" : ""}{Math.round(r.diff * 10) / 10}</bdi>{r.unit === "day" ? " يوم" : ""}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-[11px] text-neutral-500">ملاحظات الجهة وطلبات التأجيل والرجوع للخلف: متوسط العدد لكل معاملة.</p>
            </>
          )}
        </section>
      </div>

      <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <section className="card overflow-x-auto">
          <h2 className="p-4 pb-2 font-semibold">حمل الموظفين وأداؤهم</h2>
          <table className="table">
            <thead><tr><th>الموظف</th><th>جارية</th><th>متأخرة</th><th>أُنجزت</th><th>متوسط المدة</th><th>الالتزام</th></tr></thead>
            <tbody>
              {team.map((t) => (
                <tr key={t.id}>
                  <td><Link href={`/requests/review/${t.id}`} className="link">{t.name}</Link></td>
                  <td><div className="flex items-center gap-2"><span className="w-6 tabular-nums">{t.open}</span><Bar value={t.open} max={maxLoad} /></div></td>
                  <td className={`tabular-nums ${t.overdue ? "font-semibold text-rose-600" : ""}`}>{t.overdue}</td>
                  <td className="tabular-nums">{t.perf?.n ?? 0}</td>
                  <td className="tabular-nums">{d1(t.perf ? avg(t.perf.days) : null)}</td>
                  <td className="tabular-nums">{t.perf && pct(t.perf.onTime, t.perf.withDue) !== null ? `${pct(t.perf.onTime, t.perf.withDue)}%` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="card overflow-x-auto">
          <h2 className="p-4 pb-2 font-semibold">حسب الجهة الحكومية</h2>
          <table className="table">
            <thead><tr><th>الجهة</th><th>أُنجزت</th><th>متوسط المدة</th><th>الالتزام</th></tr></thead>
            <tbody>
              {entities.map((e) => (
                <tr key={e.name}><td>{e.name}</td><td className="tabular-nums">{e.n}</td><td className="tabular-nums">{d1(avg(e.days))}</td><td className="tabular-nums">{pct(e.onTime, e.withDue) === null ? "—" : `${pct(e.onTime, e.withDue)}%`}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      {logs.length > 0 && (
        <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
          <section className="card overflow-x-auto">
            <h2 className="p-4 pb-1 font-semibold">الوقت المستغرق حسب الخدمة</h2>
            <p className="px-4 pb-2 text-xs text-neutral-500">من تسجيلات الوقت خلال الفترة{money && "، والعائد لكل ساعة = أتعاب المعاملات ÷ ساعاتها"}.</p>
            <table className="table">
              <thead><tr><th>الخدمة</th><th>معاملات</th><th>الساعات</th><th>متوسط المعاملة</th>{money && <th>العائد/ساعة</th>}</tr></thead>
              <tbody>
                {timeSvc.map((a) => (
                  <tr key={a.name}><td>{a.name}</td><td className="tabular-nums">{a.n}</td><td className="tabular-nums">{durationAr(a.min)}</td><td className="tabular-nums">{durationAr(Math.round(a.min / a.n))}</td>
                    {money && <td className="tabular-nums">{a.fee ? formatSAR(Math.round(a.fee / (a.min / 60))) : "—"}</td>}</tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="card overflow-x-auto">
            <h2 className="p-4 pb-2 font-semibold">الوقت المسجّل حسب الموظف</h2>
            <table className="table">
              <thead><tr><th>الموظف</th><th>معاملات</th><th>الساعات</th></tr></thead>
              <tbody>{timeUser.map((u) => <tr key={u.name}><td>{u.name}</td><td className="tabular-nums">{u.tx.size}</td><td className="tabular-nums">{durationAr(u.min)}</td></tr>)}</tbody>
            </table>
          </section>
        </div>
      )}

      {money && unreimbursed.length > 0 && (
        <section className="card overflow-x-auto">
          <h2 className="p-4 pb-1 font-semibold">رسوم حكومية دفعها المكتب ولم تُسترد</h2>
          <p className="px-4 pb-2 text-sm text-amber-700">الإجمالي {formatSAR(unreimbTotal)} — تُخصم من الربح حتى استردادها.</p>
          <table className="table">
            <thead><tr><th>المعاملة</th><th>الشركة</th><th>تاريخ السداد</th><th>المبلغ</th></tr></thead>
            <tbody>
              {unreimbursed.slice(0, 50).map((x, i) => (
                <tr key={i}>
                  <td><Link href={`/requests/all/${x.transaction.id}`} className="link" dir="ltr">{txNumber(x.transaction.number)}</Link> {x.transaction.title}</td>
                  <td>{x.transaction.company.name}</td>
                  <td className="whitespace-nowrap">{formatDate(x.paidAt)}</td>
                  <td className="tabular-nums">{formatSAR(x.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
