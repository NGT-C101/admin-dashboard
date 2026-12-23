// التقرير الشهري للمالك: أرقام الشهر مقارنة بأي شهر آخر (افتراضياً الشهر السابق) — جاهز للحفظ PDF
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { MonthField } from "@/components/ui/DateField";
import PageHeader from "@/components/ui/PageHeader";
import PrintButton from "@/components/PrintButton";
import PresentButton from "@/components/vis/PresentButton";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canSeeExecutive, delta, monthKeyOf, monthLabel, monthNumbers, shiftMonth } from "@/lib/executive";
import { formatSAR } from "@/lib/format";
import { monthBounds, riyadhToday } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "التقرير الشهري" };

const M = /^\d{4}-\d{2}$/;

async function extras(month: string) {
  const { start, end } = monthBounds(month);
  const doneWhere = { stage: { kind: "DONE" as const }, events: { some: { createdAt: { gte: start, lt: end }, stage: { kind: "DONE" as const } } } };
  const [services, people, complaints] = await Promise.all([
    db.transaction.groupBy({ by: ["serviceTypeId"], where: { ...doneWhere, serviceTypeId: { not: null } }, _count: { _all: true }, orderBy: { _count: { serviceTypeId: "desc" } }, take: 5 }),
    db.transaction.groupBy({ by: ["assigneeId"], where: { ...doneWhere, assigneeId: { not: null } }, _count: { _all: true }, orderBy: { _count: { assigneeId: "desc" } }, take: 5 }),
    db.clientComplaint.count({ where: { createdAt: { gte: start, lt: end } } }),
  ]);
  const [svc, usr] = await Promise.all([
    db.serviceType.findMany({ where: { id: { in: services.map((s) => s.serviceTypeId!) } }, select: { id: true, name: true } }),
    db.user.findMany({ where: { id: { in: people.map((p) => p.assigneeId!) } }, select: { id: true, name: true } }),
  ]);
  return {
    services: services.map((s) => ({ name: svc.find((x) => x.id === s.serviceTypeId)?.name ?? "—", n: s._count._all })),
    people: people.map((p) => ({ name: usr.find((x) => x.id === p.assigneeId)?.name ?? "—", n: p._count._all })),
    complaints,
  };
}

export default async function MonthlyReportPage({ searchParams }: { searchParams: Promise<{ m?: string; c?: string }> }) {
  const user = await requireUser();
  if (!(await canSeeExecutive(user))) redirect("/");
  const sp = await searchParams;
  const thisMonth = monthKeyOf(riyadhToday());
  const month = M.test(sp.m ?? "") ? sp.m! : shiftMonth(thisMonth, -1);
  const cmp = M.test(sp.c ?? "") ? sp.c! : shiftMonth(month, -1);
  const [a, b, ea, eb] = await Promise.all([monthNumbers(month), monthNumbers(cmp), extras(month), extras(cmp)]);

  const rows: { label: string; a: number; b: number; money?: boolean; invert?: boolean; dec?: boolean }[] = [
    { label: "الإيرادات (قبل الضريبة)", a: a.revenue, b: b.revenue, money: true },
    { label: "المحصّل", a: a.collected, b: b.collected, money: true },
    { label: "المصروفات (شاملة الرواتب)", a: a.expenses, b: b.expenses, money: true, invert: true },
    { label: "صافي الربح", a: a.profit, b: b.profit, money: true },
    { label: "معاملات جديدة", a: a.txNew, b: b.txNew },
    { label: "معاملات منجزة", a: a.txDone, b: b.txDone },
    { label: "عملاء جدد", a: a.clientsNew, b: b.clientsNew },
    { label: "متوسط رضا العملاء (من 5)", a: a.csat ?? 0, b: b.csat ?? 0, dec: true },
    { label: "شكاوى جديدة", a: ea.complaints, b: eb.complaints, invert: true },
  ];
  const fmt = (r: (typeof rows)[number], v: number) => (r.money ? formatSAR(v) : r.dec ? (v ? v.toFixed(1) : "—") : String(v));

  return (
    <div className="space-y-6 monthly-report">
      <PageHeader title={`التقرير الشهري — ${monthLabel(month)}`} subtitle={`مقارنة بشهر ${monthLabel(cmp)}${month === thisMonth ? " — الشهر الحالي حتى اليوم" : ""}`}
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "الإدارة التنفيذية", href: "/executive" }, { label: "التقرير الشهري" }]}
        actions={<><PresentButton /><PrintButton label="حفظ PDF / طباعة" /></>} />

      <form className="card flex flex-wrap items-end gap-3 p-4 text-sm print:hidden">
        <label className="space-y-1"><span className="block text-xs text-neutral-500">الشهر</span><MonthField name="m" defaultValue={month} /></label>
        <label className="space-y-1"><span className="block text-xs text-neutral-500">قارنه بشهر</span><MonthField name="c" defaultValue={cmp} /></label>
        <button className="btn-primary">عرض</button>
        <span className="flex flex-wrap gap-1 text-xs">
          <Link prefetch={false} className="mr-chip" href={`?m=${month}&c=${shiftMonth(month, -1)}`}>بالشهر السابق</Link>
          <Link prefetch={false} className="mr-chip" href={`?m=${month}&c=${shiftMonth(month, -12)}`}>بنفس الشهر العام الماضي</Link>
        </span>
      </form>

      <section className="card overflow-hidden">
        <table className="w-full text-sm mr-table">
          <thead><tr><th className="text-right">المؤشر</th><th>{monthLabel(month)}</th><th>{monthLabel(cmp)}</th><th>التغير</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const d = delta(r.a, r.b);
              const good = d === null ? r.a > 0 : r.invert ? d < 0 : d > 0;
              const Icon = d === 0 ? Minus : (d === null ? r.a > 0 : d > 0) ? ArrowUpRight : ArrowDownRight;
              return (
                <tr key={r.label}>
                  <td className="font-semibold">{r.label}</td>
                  <td className="tabular-nums font-bold">{fmt(r, r.a)}</td>
                  <td className="tabular-nums text-neutral-500">{fmt(r, r.b)}</td>
                  <td><span className={`mr-delta ${d === 0 ? "" : good ? "is-good" : "is-bad"}`}><Icon size={14} aria-hidden="true" />{d === null ? "جديد" : `${d > 0 ? "+" : ""}${d}%`}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card p-5 space-y-2">
          <h2 className="font-bold">أكثر الخدمات إنجازاً في {monthLabel(month)}</h2>
          {ea.services.length ? <ol className="space-y-1 text-sm">{ea.services.map((s, i) => <li key={s.name} className="flex justify-between"><span>{i + 1}. {s.name}</span><b className="tabular-nums">{s.n}</b></li>)}</ol> : <p className="text-sm text-neutral-500">لا توجد معاملات منجزة.</p>}
        </section>
        <section className="card p-5 space-y-2">
          <h2 className="font-bold">الأكثر إنجازاً من الفريق</h2>
          {ea.people.length ? <ol className="space-y-1 text-sm">{ea.people.map((p, i) => <li key={p.name} className="flex justify-between"><span>{i + 1}. {p.name}</span><b className="tabular-nums">{p.n} معاملة</b></li>)}</ol> : <p className="text-sm text-neutral-500">لا توجد بيانات.</p>}
        </section>
      </div>
      <p className="text-xs text-neutral-500">الإيرادات من الفواتير الصادرة في الشهر بعد خصم الإشعارات الدائنة، والمصروفات تشمل الرواتب المعتمدة والمشتريات المستلمة.</p>
    </div>
  );
}
