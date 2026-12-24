// «مركز المتابعة» في الرئيسية بالتصميم الجديد — تحت البانر، وكل بطاقة حسب صلاحية المستخدم
import Link from "next/link";
import Sparkline, { bucket } from "./Sparkline";
import type { Prisma } from "@prisma/client";
import { Activity, CircleDollarSign, ClipboardList, Gauge as GaugeIcon, Sparkles, TrendingUp, Zap } from "lucide-react";
import HomeFilters from "@/components/nx/HomeFilters";
import { Bars, Delta, Gauge, HBar, LineChart } from "@/components/nx/Charts";
import StageBadge from "@/components/ui/StageBadge";
import { attendanceData, monthSummary } from "@/lib/attendance";
import { type CurrentUser, can } from "@/lib/auth";
import { db } from "@/lib/db";
import { txNumber } from "@/lib/format";
import { DAY_MS, GREGORIAN_MONTHS, currentMonthKey, monthBounds, riyadhToday } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";

export type HomeAction = { tone: "rose" | "amber" | "sky"; title: string; href: string };
type SP = { p?: string; d?: string; g?: string };

const PERIODS = [
  { value: "", label: "آخر 30 يوماً" }, { value: "7", label: "آخر 7 أيام" }, { value: "90", label: "آخر 90 يوماً" },
  { value: "month", label: "هذا الشهر" }, { value: "year", label: "هذا العام" },
];
const DAY_NAMES = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];
const k = (n: number) => (n >= 1000 ? `${(Math.round(n / 100) / 10).toLocaleString("en-US")}K` : Math.round(n).toLocaleString("en-US"));
const TAG = { rose: ["عاجل", "var(--nx-coral-soft)", "var(--nx-bad-text, var(--nx-bad))"], amber: ["متوسط", "color-mix(in srgb, var(--nx-gold) 20%, transparent)", "var(--nx-gold-text, var(--nx-gold))"], sky: ["متابعة", "var(--nx-teal-soft)", "var(--nx-teal-2)"] } as const;

function range(p: string | undefined, today: Date) {
  const end = new Date(today.getTime() + DAY_MS); // نهاية اليوم
  if (p === "month") { const { start } = monthBounds(currentMonthKey()); return { start, end, label: "هذا الشهر" }; }
  if (p === "year") return { start: new Date(Date.UTC(today.getUTCFullYear(), 0, 1)), end, label: "هذا العام" };
  const days = p === "7" ? 7 : p === "90" ? 90 : 30;
  return { start: new Date(end.getTime() - days * DAY_MS), end, label: `آخر ${days} ${days <= 10 ? "أيام" : "يوماً"}` };
}

export default async function HomeNx({ user, sp, actions }: { user: CurrentUser; sp: SP; actions: HomeAction[] }) {
  const seeTx = can(user, "requests");
  const seeClients = can(user, "clients");
  if (!seeTx && !seeClients) return null;

  const today = riyadhToday();
  const { start, end, label } = range(sp.p, today);
  const len = end.getTime() - start.getTime();
  const prevStart = new Date(start.getTime() - len);

  // نطاق المعاملات: المرئية للمستخدم + فلتر الإدارة (إدارة المسؤول) + الجهة
  const deptUsers = sp.d ? (await db.employee.findMany({ where: { orgDepartment: sp.d, userId: { not: null } }, select: { userId: true } })).map((e) => e.userId!) : null;
  const scope: Prisma.TransactionWhereInput = { AND: [visibleTxWhere(user), deptUsers ? { assigneeId: { in: deptUsers } } : {}, sp.g ? { govEntityId: sp.g } : {}] };
  const inRange = (a: Date, b: Date) => ({ gte: a, lt: b });

  const [departments, entities] = await Promise.all([
    db.employee.findMany({ where: { status: { not: "TERMINATED" }, orgDepartment: { not: null } }, distinct: ["orgDepartment"], select: { orgDepartment: true }, orderBy: { orgDepartment: "asc" } }),
    seeTx ? db.govEntity.findMany({ where: { transactions: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [],
  ]);

  let tx = null as null | Awaited<ReturnType<typeof txStats>>;
  if (seeTx) tx = await txStats();
  async function txStats() {
    const doneIn = (a: Date, b: Date) => db.transactionEvent.findMany({
      where: { createdAt: inRange(a, b), stage: { kind: "DONE" }, transaction: scope },
      select: { createdAt: true, transaction: { select: { id: true, dueDate: true, createdAt: true } } },
      orderBy: { createdAt: "asc" },
    });
    const weekStart = new Date(today.getTime() - 6 * DAY_MS);
    const monthsBack = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 5 + i, 1)));
    const [newNow, newPrev, newFromNewClients, byEntNow, byEntPrev, overdue, awaiting, doneNow, donePrev, doneWeek, openNow, acceptedNow, acceptedPrev, expiringQuotes, monthly, latest, feesRows, ratings, newRows] = await Promise.all([
      db.transaction.count({ where: { AND: [scope, { createdAt: inRange(start, end) }] } }),
      db.transaction.count({ where: { AND: [scope, { createdAt: inRange(prevStart, start) }] } }),
      db.transaction.count({ where: { AND: [scope, { createdAt: inRange(start, end), company: { client: { createdAt: inRange(start, end) } } }] } }),
      db.transaction.groupBy({ by: ["govEntityId"], where: { AND: [scope, { createdAt: inRange(start, end) }] }, _count: true }),
      db.transaction.groupBy({ by: ["govEntityId"], where: { AND: [scope, { createdAt: inRange(prevStart, start) }] }, _count: true }),
      db.transaction.findMany({ where: { AND: [scope, { stage: { kind: "OPEN" }, dueDate: { lt: new Date() }, waitingSince: null }] }, select: { govEntity: { select: { name: true } } } }),
      db.transaction.count({ where: { AND: [scope, { stage: { kind: "OPEN" }, assigneeId: { not: null }, acceptedAt: null }] } }),
      doneIn(start, end), doneIn(prevStart, start), doneIn(weekStart, new Date(today.getTime() + DAY_MS)),
      db.transaction.count({ where: { AND: [scope, { stage: { kind: "OPEN" } }] } }),
      db.quote.findMany({ where: { status: "ACCEPTED", OR: [{ decidedAt: inRange(start, end) }, { decidedAt: null, issueDate: inRange(start, end) }] }, select: { total: true, decidedAt: true, issueDate: true } }),
      db.quote.findMany({ where: { status: "ACCEPTED", OR: [{ decidedAt: inRange(prevStart, start) }, { decidedAt: null, issueDate: inRange(prevStart, start) }] }, select: { total: true } }),
      db.quote.count({ where: { status: "SENT", validUntil: { gte: today, lt: new Date(today.getTime() + 8 * DAY_MS) } } }),
      db.contract.aggregate({ where: { type: "MONTHLY", cancelledAt: null, startDate: { lte: new Date() }, OR: [{ endDate: null }, { endDate: { gte: today } }] }, _sum: { value: true } }),
      db.transaction.findMany({ where: scope, orderBy: { updatedAt: "desc" }, take: 6, select: { id: true, number: true, title: true, fee: true, stage: { select: { name: true, kind: true, color: true } }, company: { select: { name: true, client: { select: { name: true } } } } } }),
      db.transaction.findMany({ where: { AND: [scope, { createdAt: { gte: monthsBack[0] }, stage: { kind: { not: "CANCELLED" } } }] }, select: { fee: true, createdAt: true } }),
      db.txRating.aggregate({ where: { updatedAt: inRange(start, end) }, _avg: { score: true } }),
      db.transaction.findMany({ where: { AND: [scope, { createdAt: inRange(start, end) }] }, select: { createdAt: true } }),
    ]);
    // أول إنجاز لكل معاملة
    const uniq = (rows: typeof doneNow) => { const m = new Map<string, (typeof rows)[number]>(); for (const r of rows) if (!m.has(r.transaction.id)) m.set(r.transaction.id, r); return [...m.values()]; };
    const onTimeOf = (rows: typeof doneNow) => { const u = uniq(rows); const ok = u.filter((r) => !r.transaction.dueDate || r.createdAt <= new Date(r.transaction.dueDate.getTime() + DAY_MS)).length; return { total: u.length, pct: u.length ? Math.round((ok / u.length) * 100) : null, avgDays: u.length ? Math.round(u.reduce((s, r) => s + (r.createdAt.getTime() - r.transaction.createdAt.getTime()) / DAY_MS, 0) / u.length * 10) / 10 : null }; };
    const now = onTimeOf(doneNow), prev = onTimeOf(donePrev);

    // أكبر زيادة حسب الجهة
    const entNames = new Map((await db.govEntity.findMany({ where: { id: { in: [...byEntNow, ...byEntPrev].map((b) => b.govEntityId).filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((e) => [e.id, e.name]));
    const diffs = byEntNow.map((b) => ({ name: b.govEntityId ? entNames.get(b.govEntityId) ?? "أخرى" : "بدون جهة", now: b._count, diff: b._count - (byEntPrev.find((p) => p.govEntityId === b.govEntityId)?._count ?? 0) })).sort((a, b) => b.diff - a.diff || b.now - a.now);
    const overdueByEnt = new Map<string, number>();
    for (const o of overdue) { const n = o.govEntity?.name ?? "بدون جهة"; overdueByEnt.set(n, (overdueByEnt.get(n) ?? 0) + 1); }
    const topOverdue = [...overdueByEnt.entries()].sort((a, b) => b[1] - a[1])[0];

    // آخر 7 أيام
    const week = uniq(doneWeek);
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekStart.getTime() + i * DAY_MS);
      const n = week.filter((r) => riyadhToday(r.createdAt).getTime() === d.getTime()).length;
      return { label: i === 6 ? "اليوم" : DAY_NAMES[d.getUTCDay()], value: n, color: i === 6 ? "linear-gradient(180deg,#e7cf95,#c9a45c)" : undefined };
    });

    // الأتعاب الشهرية + التوقع
    const fees = monthsBack.map((m) => feesRows.filter((r) => { const d = riyadhToday(r.createdAt); return d.getUTCFullYear() === m.getUTCFullYear() && d.getUTCMonth() === m.getUTCMonth(); }).reduce((s, r) => s + Number(r.fee ?? 0), 0));
    const lastFull = fees.slice(-4, -1);
    const forecast = Math.round(Number(monthly._sum.value ?? 0) + (lastFull.reduce((a, b) => a + b, 0) / Math.max(1, lastFull.length)));
    const next = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1));

    const sum = (r: { total: unknown }[]) => r.reduce((s, q) => s + Number(q.total), 0);
    return {
      newNow, newPrev, newFromNewClients, topIncrease: diffs[0], overdue: overdue.length, awaiting, topOverdue,
      onTime: now, onTimePrev: prev, days, weekTotal: week.length, openNow,
      acceptedNow: sum(acceptedNow), acceptedPrev: sum(acceptedPrev), expiringQuotes, monthlyContracts: Number(monthly._sum.value ?? 0),
      fees: monthsBack.map((m, i) => ({ label: GREGORIAN_MONTHS[m.getUTCMonth()], value: fees[i] })), forecast: { label: GREGORIAN_MONTHS[next.getUTCMonth()], value: forecast },
      latest, rating: ratings._avg.score,
      // خطوط الاتجاه تحت الأرقام
      sparkNew: bucket(newRows.map((t) => ({ at: t.createdAt })), start, end),
      sparkAccepted: bucket(acceptedNow.map((q) => ({ at: q.decidedAt ?? q.issueDate, v: Number(q.total) })), start, end),
      sparkDone: bucket(uniq(doneNow).map((r) => ({ at: r.createdAt })), start, end),
    };
  }

  // الالتزام بالحضور هذا الشهر (للفريق كله أو للإدارة المختارة)
  let attendancePct: number | null = null;
  if (seeTx && can(user, "employees")) {
    const emps = await db.employee.findMany({ where: { status: { not: "TERMINATED" }, ...(sp.d ? { orgDepartment: sp.d } : {}) }, select: { id: true, hireDate: true } });
    if (emps.length) {
      const { start: ms } = monthBounds(currentMonthKey());
      const data = await attendanceData(emps.map((e) => e.id), ms, today);
      let work = 0, ok = 0;
      for (const e of emps) { const s = monthSummary(e, ms, today, data); work += s.workdays; ok += s.present + s.leave + s.mission; }
      attendancePct = work ? Math.round((ok / work) * 100) : null;
    }
  }

  // توزيع العملاء على المدن
  const cities = seeClients ? await db.client.groupBy({ by: ["city"], where: { archivedAt: null }, _count: true }) : [];
  const newByCity = seeClients ? await db.client.groupBy({ by: ["city"], where: { archivedAt: null, createdAt: inRange(start, end) }, _count: true }) : [];
  const totalClients = cities.reduce((s, c) => s + c._count, 0);
  const topCities = [...cities].sort((a, b) => b._count - a._count).slice(0, 5);
  const maxCity = Math.max(1, ...topCities.map((c) => c._count));
  const newClients = newByCity.reduce((s, c) => s + c._count, 0);

  // مؤشر أداء الفريق: 50% الإنجاز في الموعد + 30% الالتزام بالحضور + 20% تقييم العملاء
  let team: number | null = null;
  if (tx) {
    const parts: [number, number][] = [];
    if (tx.onTime.pct !== null) parts.push([tx.onTime.pct, 0.5]);
    if (attendancePct !== null) parts.push([attendancePct, 0.3]);
    if (tx.rating) parts.push([(tx.rating / 5) * 100, 0.2]);
    const w = parts.reduce((s, p) => s + p[1], 0);
    team = w ? Math.round(parts.reduce((s, p) => s + p[0] * p[1], 0) / w) : null;
  }
  const teamLabel = team === null ? "لا تتوفر بيانات كافية" : team >= 85 ? "أداء قوي" : team >= 70 ? "أداء جيد" : "يحتاج متابعة";
  const feeLast = tx?.fees.at(-1)?.value ?? 0, feePrev = tx?.fees.at(-2)?.value ?? 0;

  const Insight = ({ children }: { children: React.ReactNode }) => (
    <p className="mt-3 flex gap-1.5 border-t border-[var(--nx-line)] pt-3 text-xs text-[var(--nx-muted)]"><Sparkles size={13} className="mt-0.5 shrink-0 text-[var(--nx-gold)]" aria-hidden="true" />{children}</p>
  );

  return (
    <section className="nx nx-frame space-y-3" aria-labelledby="nx-center">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1 pt-1">
        <div>
          <h2 id="nx-center" className="text-xl font-semibold text-[var(--nx-fg)]" style={{ fontFamily: "var(--font-display)" }}>مركز المتابعة</h2>
          <p className="text-[12.5px] text-[var(--nx-muted)]">أداء المعاملات والعملاء والفريق في لمحة واحدة · {label}</p>
        </div>
        <HomeFilters periods={PERIODS} departments={can(user, "employees") ? departments.map((d) => ({ value: d.orgDepartment!, label: d.orgDepartment! })) : []} entities={entities.map((e) => ({ value: e.id, label: e.name }))} />
      </div>

      <div className="nx-grid">
        {tx && (
          <>
            <div className="nx-card nx-kpi s-3">
              <div className="flex items-center justify-between"><h3 className="nx-title">معاملات جديدة</h3><span className="nx-ico"><ClipboardList size={15} /></span></div>
              <div className="mt-1 flex flex-wrap items-center gap-2.5"><span className="nx-big">{tx.newNow}</span><Delta now={tx.newNow} prev={tx.newPrev} suffix=" عن الفترة السابقة" /></div>
              <span className="nx-label">{tx.newFromNewClients ? `منها ${tx.newFromNewClients} من عملاء جدد` : "لا معاملات من عملاء جدد"}</span>
              <Sparkline values={tx.sparkNew} label={`حركة المعاملات الجديدة خلال ${label}`} />
              <Insight>{tx.topIncrease && tx.topIncrease.diff > 0 ? `أغلب الزيادة في ${tx.topIncrease.name} (+${tx.topIncrease.diff})` : tx.topIncrease ? `أكثر الجهات طلباً: ${tx.topIncrease.name} (${tx.topIncrease.now})` : "لا توجد معاملات جديدة في الفترة"}</Insight>
            </div>
            <div className="nx-card nx-kpi s-3">
              <div className="flex items-center justify-between"><h3 className="nx-title">قيمة العروض المقبولة</h3><span className="nx-ico"><CircleDollarSign size={15} /></span></div>
              <div className="mt-1 flex flex-wrap items-center gap-2.5"><span className="nx-big">{k(tx.acceptedNow)}</span><Delta now={tx.acceptedNow} prev={tx.acceptedPrev} /></div>
              <span className="nx-label">ريال{tx.monthlyContracts ? ` · العقود الشهرية الجارية ${k(tx.monthlyContracts)} شهرياً` : ""}</span>
              <Sparkline values={tx.sparkAccepted} label={`حركة العروض المقبولة خلال ${label}`} />
              <Insight>{tx.expiringQuotes ? `${tx.expiringQuotes === 1 ? "عرض واحد تنتهي" : tx.expiringQuotes === 2 ? "عرضان تنتهي" : `${tx.expiringQuotes} عروض تنتهي`} صلاحيته خلال أسبوع دون رد من العميل` : "لا توجد عروض تنتهي صلاحيتها هذا الأسبوع"}</Insight>
            </div>
            <div className="nx-card nx-kpi is-alert s-3">
              <div className="flex items-center justify-between"><h3 className="nx-title">تحتاج إجراء عاجلاً</h3><span className="nx-ico text-[var(--nx-coral)]"><Zap size={15} /></span></div>
              <div className="mt-1 flex flex-wrap items-center gap-2.5"><span className="nx-big">{tx.overdue + tx.awaiting}</span>{tx.overdue > 0 && <Link href="/requests/all?status=overdue" className="nx-chip down">{tx.overdue} متأخرة</Link>}</div>
              <span className="nx-label">متأخرة عن موعدها أو بانتظار الاستلام بتعهد</span>
              <Insight>{tx.topOverdue ? `أغلب المتأخرات لدى ${tx.topOverdue[0]} (${tx.topOverdue[1]})` : "لا توجد معاملات متأخرة"}</Insight>
            </div>
            <div className="nx-card nx-kpi s-3">
              <div className="flex items-center justify-between"><h3 className="nx-title">الإنجاز في الموعد</h3><span className="nx-ico"><TrendingUp size={15} /></span></div>
              <div className="mt-1 flex flex-wrap items-center gap-2.5"><span className="nx-big">{tx.onTime.pct === null ? "—" : `${tx.onTime.pct}%`}</span>{tx.onTime.pct !== null && tx.onTimePrev.pct !== null && <Delta now={tx.onTime.pct} prev={tx.onTimePrev.pct} pctMode={false} suffix=" نقطة" />}</div>
              <span className="nx-label">من {tx.onTime.total} {tx.onTime.total === 1 ? "معاملة مكتملة" : "معاملات مكتملة"}</span>
              <Sparkline values={tx.sparkDone} label={`حركة المعاملات المكتملة خلال ${label}`} />
              <Insight>{tx.onTime.avgDays !== null ? `متوسط مدة الإنجاز ${tx.onTime.avgDays.toLocaleString("en-US")} يوم من التسجيل حتى الاكتمال` : "لا توجد معاملات مكتملة في الفترة"}</Insight>
            </div>

            <div className="nx-card s-4">
              <div className="flex items-center justify-between"><h3 className="nx-h">نبض الإنجاز <span className="nx-label">(آخر 7 أيام)</span></h3><Link href="/requests/all" className="nx-chip">عرض الكل</Link></div>
              <div className="nx-card-2 mt-2.5">
                <div className="flex flex-wrap items-center gap-2.5"><span className="nx-big text-[22px]">{tx.weekTotal}</span><span className="nx-label">معاملة منجزة</span></div>
                {tx.weekTotal > 0 ? <div className="mt-2"><Bars items={tx.days} height={104} /></div> : <p className="nx-label mt-2 flex h-[104px] items-center justify-center rounded-xl border border-dashed border-[var(--nx-line)] text-center">لم تُنجز معاملات في آخر 7 أيام</p>}
              </div>
            </div>

            <div className="nx-card s-4">
              <div className="flex items-center justify-between"><h3 className="nx-h">مسار الإيراد</h3><Link href="/requests/quotes" className="nx-chip">عرض الكل</Link></div>
              <div className="nx-card-2 mt-2.5">
                <div className="flex flex-wrap items-center gap-2.5"><span className="nx-big text-[22px]">{k(tx.forecast.value)}</span><Delta now={feeLast} prev={feePrev} /><span className="nx-label">متوقع {tx.forecast.label}</span></div>
                <LineChart points={tx.fees} forecast={tx.forecast} unit=" ريال" />
                <p className="text-[11px] text-[var(--nx-faint)]">أتعاب المعاملات شهرياً · التوقع = العقود الشهرية الجارية + متوسط آخر 3 أشهر</p>
              </div>
            </div>

            <div className="nx-card s-4 text-center">
              <h3 className="nx-h">مؤشر أداء الفريق</h3>
              <p className="nx-label">الإنجاز في الموعد + الحضور + تقييم العملاء</p>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 text-right">
                <div className="nx-card-2"><b className="nx-big block text-xl">{tx.openNow}</b><span className="nx-label">معاملة مفتوحة</span></div>
                <div className="nx-card-2"><b className="nx-big block text-xl">{attendancePct === null ? "—" : `${attendancePct}%`}</b><span className="nx-label">الالتزام بالحضور</span></div>
              </div>
              <div className="mt-2 grid justify-items-center gap-1.5">
                <Gauge value={team} />
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--nx-line)] px-3 py-1 text-xs"><span className="size-1.5 rounded-full" style={{ background: team === null ? "var(--nx-faint)" : team >= 70 ? "var(--nx-ok)" : "var(--nx-bad)" }} />{teamLabel}</span>
              </div>
            </div>
          </>
        )}

        {seeClients && (
          <div className={`nx-card ${tx ? "s-4" : "s-6"}`}>
            <div className="flex items-center justify-between"><h3 className="nx-h">توزيع العملاء</h3><Link href="/clients/directory" className="nx-chip">عرض الكل</Link></div>
            <div className="nx-card-2 mt-2.5">
              <div className="flex flex-wrap items-center gap-2.5"><span className="nx-big text-[22px]">{totalClients}</span>{newClients > 0 && <span className="nx-chip up">▲ {newClients} جديد</span>}<span className="nx-label">عميل نشط</span></div>
              <ul className="mt-3 grid gap-2.5">
                {topCities.map((c) => {
                  const n = newByCity.find((x) => x.city === c.city)?._count ?? 0;
                  return (
                    <li key={c.city ?? "-"} className="grid grid-cols-[72px_1fr_40px_52px] items-center gap-2 text-[12.5px]">
                      <span className="truncate">{c.city ?? "غير محددة"}</span><HBar pct={(c._count / maxCity) * 100} /><span className="nx-num text-left">{c._count}</span>
                      <span className={`nx-chip justify-center ${n ? "up" : ""}`}>{n ? `▲ ${n}` : "—"}</span>
                    </li>
                  );
                })}
                {topCities.length === 0 && <li className="py-4 text-center text-sm text-[var(--nx-faint)]">لا يوجد عملاء بعد</li>}
              </ul>
            </div>
          </div>
        )}

        {tx && (
          <div className="nx-card s-5">
            <div className="flex items-center justify-between"><h3 className="nx-h">آخر المعاملات</h3><Link href="/requests/all" className="nx-chip">عرض الكل</Link></div>
            <div className="mt-1 overflow-x-auto">
              <table className="nx-table">
                <thead><tr><th>المعاملة</th><th>العميل</th><th>المرحلة</th><th>الأتعاب</th></tr></thead>
                <tbody>
                  {tx.latest.map((t) => (
                    <tr key={t.id}>
                      <td className="max-w-40 truncate"><Link href={`/requests/all/${t.id}`} className="hover:underline"><span dir="ltr" className="nx-num text-[11px] text-[var(--nx-faint)]">{txNumber(t.number)}</span> {t.title}</Link></td>
                      <td className="max-w-28 truncate">{t.company.client.name}</td>
                      <td><StageBadge name={t.stage.name} kind={t.stage.kind} color={t.stage.color} /></td>
                      <td className="nx-num">{t.fee ? Number(t.fee).toLocaleString("en-US") : "—"}</td>
                    </tr>
                  ))}
                  {tx.latest.length === 0 && <tr><td colSpan={4} className="py-6 text-center text-[var(--nx-faint)]">لا توجد معاملات</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className={`nx-card ${tx ? "s-3" : "s-6"}`}>
          <div className="flex items-center justify-between"><h3 className="nx-h">تحتاج إجراء</h3><span className="nx-chip">{actions.length}</span></div>
          {actions.length ? (
            <ul className="mt-2.5 grid gap-2">
              {actions.slice(0, 4).map((a) => (
                <li key={a.href + a.title}>
                  <Link href={a.href} className="nx-card-2 block text-[12.5px] hover:border-[var(--nx-gold)]">
                    <span className="mb-1 inline-block rounded-full px-2.5 py-0.5 text-[11px]" style={{ background: TAG[a.tone][1], color: TAG[a.tone][2] }}>● {TAG[a.tone][0]}</span>
                    <span className="block">{a.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 flex items-center gap-2 text-sm text-[var(--nx-faint)]"><Activity size={15} /> لا توجد أمور عاجلة اليوم</p>}
        </div>
      </div>
      {!tx && <p className="px-1 text-xs text-[var(--nx-faint)]"><GaugeIcon size={12} className="inline" /> تظهر مؤشرات المعاملات لمن لديه صلاحية على قسم المعاملات.</p>}
    </section>
  );
}
