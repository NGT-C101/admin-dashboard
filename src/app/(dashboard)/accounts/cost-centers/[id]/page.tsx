// مركز تكلفة: تكلفته في الفترة واتجاه آخر 6 أشهر مقابل الموازنة، وتوزيعه على الفئات، ومصروفاته، والإعدادات
import Link from "next/link";
import { notFound } from "next/navigation";
import { Layers, PieChart, Target, Users } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import CostCenterFields from "@/components/CostCenterForm";
import { can, requireSection } from "@/lib/auth";
import { centerReport } from "@/lib/cost-centers";
import { db } from "@/lib/db";
import { expenseNumber } from "@/lib/expenses";
import { parsePeriod } from "@/lib/finance-report";
import { formatDate, formatSAR } from "@/lib/format";
import { monthLabel, riyadhToday } from "@/lib/time";
import { saveCostCenter } from "../../cost-center-actions";

export const metadata = { title: "مركز تكلفة" };

const mk = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

export default async function CostCenterPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ year?: string; period?: string }> }) {
  const user = await requireSection("accounts");
  const { id } = await params;
  const sp = await searchParams;
  const today = riyadhToday();
  const p = parsePeriod(sp.year, sp.period ?? `m${today.getUTCMonth() + 1}`, today);
  const c = await db.costCenter.findUnique({ where: { id }, include: { orgUnit: { select: { name: true, section: { select: { name: true } } } } } });
  if (!c) notFound();
  const manage = can(user, "accounts", "MANAGE");

  // آخر 6 أشهر حتى نهاية الفترة المختارة
  const last = new Date(Date.UTC(p.end.getUTCFullYear(), p.end.getUTCMonth() - 1, 1));
  const monthStarts = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() - 5 + i, 1)));
  const [rep, trend, expenses, units] = await Promise.all([
    centerReport(p.start, p.end),
    Promise.all(monthStarts.map(async (m) => {
      const r = await centerReport(m, new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1)));
      return { month: mk(m), row: r.rows.find((x) => x.id === id)! };
    })),
    db.expense.findMany({
      where: { costCenterId: id, date: { gte: p.start, lt: p.end } }, orderBy: { date: "desc" }, take: 200,
      select: { id: true, number: true, date: true, category: true, description: true, amount: true, vatAmount: true, supplier: { select: { name: true } }, payee: true },
    }),
    manage ? db.orgUnit.findMany({ select: { id: true, name: true, section: { select: { name: true } } }, orderBy: [{ section: { order: "asc" } }, { order: "asc" }] }) : [],
  ]);
  const row = rep.rows.find((x) => x.id === id)!;
  const byCat = Object.entries(Object.groupBy(expenses, (e) => e.category))
    .map(([k, l]) => [k, l!.reduce((s, e) => s + Number(e.amount) - Number(e.vatAmount), 0)] as const).sort((a, b) => b[1] - a[1]);
  const catMax = byCat[0]?.[1] ?? 0;
  const tMax = Math.max(1, ...trend.map((t) => Math.max(t.row.direct, c.monthlyBudget ? Number(c.monthlyBudget) : 0)));

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${c.code} — ${c.name}`}
        subtitle={c.shared ? "مركز مشترك: تُوزَّع تكلفته على المراكز الأخرى حسب عدد موظفيها" : c.orgUnit ? `مرتبط بإدارة ${c.orgUnit.name} (${c.orgUnit.section.name})` : "غير مرتبط بإدارة"}
        crumbs={[{ label: "الحسابات", href: "/accounts/invoices" }, { label: "مراكز التكلفة", href: `/accounts/cost-centers?year=${p.year}&period=${p.key}` }, { label: c.code }]}
      />
      <p className="text-sm text-navy-100">{p.label}{c.active ? "" : " — المركز موقوف"}</p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="التكلفة المباشرة" value={formatSAR(row.direct)} icon={Layers} hint={`مصروفات ${formatSAR(row.expenses)}`} />
        <Kpi label={c.shared ? "وُزِّع على المراكز" : "حصة المراكز المشتركة"} value={formatSAR(Math.abs(row.allocated))} icon={PieChart} hint={c.shared ? undefined : `الإجمالي ${formatSAR(row.total)}`} />
        <Kpi label="الرواتب" value={formatSAR(row.salaries)} icon={Users} hint={c.orgUnit ? `${row.members} موظف` : "اربط إدارة لتُنسب رواتبها"} />
        <Kpi label="من الموازنة" value={row.pct !== null ? `${row.pct}%` : "—"} tone={row.level === "over" ? "text-rose-300" : row.level === "warn" ? "text-gold-300" : "text-white"} icon={Target} hint={row.budget ? formatSAR(row.budget) : "بلا موازنة"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-4 font-bold text-navy-900">آخر 6 أشهر</h2>
          <ul className="space-y-3">
            {trend.map((t) => {
              const over = c.monthlyBudget && t.row.direct > Number(c.monthlyBudget);
              return (
                <li key={t.month}>
                  <div className="flex justify-between text-sm"><span>{monthLabel(t.month)}</span><span className={`tabular-nums font-semibold ${over ? "text-rose-700" : ""}`}>{formatSAR(t.row.direct)}</span></div>
                  <div className="relative mt-1 h-2 rounded-full bg-neutral-100" role="img" aria-label={`${monthLabel(t.month)}: ${formatSAR(t.row.direct)}`}>
                    <div className={`h-full rounded-full ${over ? "bg-rose-500" : "bg-navy-600"}`} style={{ width: `${Math.round((t.row.direct / tMax) * 100)}%` }} />
                    {c.monthlyBudget && <div className="absolute inset-y-[-3px] w-0.5 bg-gold-500" style={{ insetInlineStart: `${Math.round((Number(c.monthlyBudget) / tMax) * 100)}%` }} title="الموازنة الشهرية" />}
                  </div>
                </li>
              );
            })}
          </ul>
          {c.monthlyBudget && <p className="mt-3 text-xs text-neutral-500">الخط الذهبي: الموازنة الشهرية {formatSAR(Number(c.monthlyBudget))}</p>}
        </section>
        <section className="card p-5">
          <h2 className="mb-4 font-bold text-navy-900">المصروفات حسب الفئة</h2>
          {byCat.length ? (
            <ul className="space-y-3">
              {byCat.map(([k, v]) => (
                <li key={k}>
                  <div className="flex justify-between text-sm"><span>{k}</span><span className="tabular-nums">{formatSAR(v)}</span></div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-gold-500" style={{ width: `${Math.round((v / catMax) * 100)}%` }} /></div>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-neutral-500">لا مصروفات منسوبة في الفترة.</p>}
        </section>
      </div>

      <section className="card overflow-x-auto">
        <h2 className="border-b border-neutral-100 p-4 font-bold text-navy-900">مصروفات المركز في الفترة <span className="text-sm font-normal text-neutral-500">({expenses.length})</span></h2>
        <table className="table min-w-[680px]">
          <thead><tr><th>المصروف</th><th>التاريخ</th><th>الوصف</th><th>المورد</th><th>الصافي</th></tr></thead>
          <tbody>
            {expenses.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-neutral-500">لا توجد</td></tr>}
            {expenses.map((e) => (
              <tr key={e.id}>
                <td dir="ltr" className="text-right"><Link prefetch={false} href={`/accounts/expenses/${e.id}`} className="link">{expenseNumber(e.number)}</Link></td>
                <td className="tabular-nums">{formatDate(e.date)}</td>
                <td>{e.description}<div className="text-xs text-neutral-500">{e.category}</div></td>
                <td>{e.supplier?.name ?? e.payee ?? "—"}</td>
                <td className="tabular-nums font-semibold">{formatSAR(Number(e.amount) - Number(e.vatAmount))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {manage && (
        <Collapsible label="إعدادات المركز">
          <ActionForm action={saveCostCenter} submitLabel="حفظ" resetOnSuccess={false}>
            <CostCenterFields c={c} units={units.map((u) => ({ id: u.id, label: `${u.section.name} — ${u.name}` }))} />
          </ActionForm>
        </Collapsible>
      )}
    </div>
  );
}
