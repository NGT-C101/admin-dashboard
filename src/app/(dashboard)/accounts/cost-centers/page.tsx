// مراكز التكلفة: تكاليف كل مركز مقابل موازنته، وتوزيع المراكز المشتركة، والمصروفات غير المنسوبة
import Link from "next/link";
import { AlertTriangle, Layers, PieChart, Target } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import CostCenterFields from "@/components/CostCenterForm";
import { can, requireSection } from "@/lib/auth";
import { centerReport } from "@/lib/cost-centers";
import { db } from "@/lib/db";
import { expenseNumber } from "@/lib/expenses";
import { monthName, parsePeriod } from "@/lib/finance-report";
import { formatDate, formatSAR } from "@/lib/format";
import { riyadhToday } from "@/lib/time";
import { assignExpenses, autoAssignExpenses, saveCostCenter } from "../cost-center-actions";

export const metadata = { title: "مراكز التكلفة" };

const LEVEL_BAR = { none: "bg-neutral-300", ok: "bg-emerald-500", warn: "bg-amber-500", over: "bg-rose-500" } as const;

export default async function CostCentersPage({ searchParams }: { searchParams: Promise<{ year?: string; period?: string }> }) {
  const user = await requireSection("accounts");
  const sp = await searchParams;
  const today = riyadhToday();
  const p = parsePeriod(sp.year, sp.period ?? `m${today.getUTCMonth() + 1}`, today);
  const edit = can(user, "accounts", "EDIT"), manage = can(user, "accounts", "MANAGE");
  const [{ rows, unallocated }, units, loose] = await Promise.all([
    centerReport(p.start, p.end),
    manage ? db.orgUnit.findMany({ select: { id: true, name: true, section: { select: { name: true } } }, orderBy: [{ section: { order: "asc" } }, { order: "asc" }] }) : [],
    db.expense.findMany({
      where: { costCenterId: null, date: { gte: p.start, lt: p.end } }, orderBy: { amount: "desc" }, take: 60,
      select: { id: true, number: true, date: true, category: true, description: true, amount: true, transactionId: true },
    }),
  ]);
  const years = Array.from({ length: 4 }, (_, i) => today.getUTCFullYear() - i);
  const total = rows.reduce((s, r) => s + r.direct, 0) + unallocated.total;
  const assigned = rows.reduce((s, r) => s + r.direct, 0);
  const over = rows.filter((r) => r.level === "over").length;
  const active = rows.filter((r) => r.active || r.direct);
  const qs = `year=${p.year}&period=${p.key}`;
  const centers = rows.filter((r) => r.active);

  return (
    <div className="space-y-6">
      <PageHeader
        title="مراكز التكلفة"
        subtitle="تكاليف كل إدارة أو نشاط: المصروفات المنسوبة له (صافية من الضريبة) ورواتب أعضاء إدارته ومشترياتهم، ثم حصته من المراكز المشتركة — مقابل موازنته"
        crumbs={[{ label: "الحسابات", href: "/accounts/invoices" }, { label: "مراكز التكلفة" }]}
      />
      <form className="flex flex-wrap items-end gap-2">
        <select name="year" defaultValue={p.year} className="input w-auto" aria-label="السنة">{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
        <select name="period" defaultValue={p.key} className="input w-auto" aria-label="الفترة">
          <option value="year">السنة كاملة</option>
          {[1, 2, 3, 4].map((x) => <option key={x} value={`q${x}`}>الربع {x}</option>)}
          {Array.from({ length: 12 }, (_, m) => <option key={m} value={`m${m + 1}`}>{monthName(m)}</option>)}
        </select>
        <button className="btn-secondary">عرض</button>
        <span className="text-sm text-navy-100">{p.label}</span>
      </form>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="إجمالي التكاليف" value={formatSAR(total)} icon={Layers} hint="مصروفات + رواتب + مشتريات" />
        <Kpi label="المنسوب لمراكز" value={total > 0 ? `${Math.round((assigned / total) * 100)}%` : "—"} icon={PieChart} hint={formatSAR(assigned)} />
        <Kpi label="غير منسوب" value={formatSAR(unallocated.total)} tone={unallocated.total > 0 ? "text-gold-300" : "text-white"} icon={AlertTriangle} hint={`${unallocated.expenseCount} مصروف`} />
        <Kpi label="تجاوزت الموازنة" value={over} tone={over ? "text-rose-300" : "text-white"} icon={Target} hint={`من ${rows.filter((r) => r.budget).length} مركز بموازنة`} />
      </div>

      {rows.length === 0 ? (
        <p className="card p-5 text-sm text-neutral-600">لم تُعرَّف مراكز تكلفة بعد. ابدأ بمركز لكل إدارة (واربطه بها لتُنسب رواتبها تلقائياً)، ومركز مشترك للإيجار والأنظمة.</p>
      ) : (
        <section className="card overflow-x-auto">
          <table className="table min-w-[980px]">
            <thead><tr><th>المركز</th><th>مصروفات</th><th>رواتب</th><th>مشتريات</th><th>التكلفة المباشرة</th><th>حصة المشتركة</th><th>الإجمالي بعد التوزيع</th><th>الموازنة</th></tr></thead>
            <tbody>
              {active.map((r) => (
                <tr key={r.id} className={r.active ? "" : "opacity-60"}>
                  <td>
                    <Link prefetch={false} href={`/accounts/cost-centers/${r.id}?${qs}`} className="link"><span dir="ltr">{r.code}</span> — {r.name}</Link>
                    <div className="text-xs text-neutral-500">{r.shared ? "مشترك — يُوزَّع" : r.orgUnit ? `${r.orgUnit} (${r.members} موظف)` : "بلا إدارة مرتبطة"}</div>
                  </td>
                  <td className="tabular-nums">{r.expenses ? formatSAR(r.expenses) : "—"}</td>
                  <td className="tabular-nums">{r.salaries ? formatSAR(r.salaries) : "—"}</td>
                  <td className="tabular-nums">{r.purchases ? formatSAR(r.purchases) : "—"}</td>
                  <td className="tabular-nums font-semibold">{formatSAR(r.direct)}</td>
                  <td className={`tabular-nums ${r.allocated < 0 ? "text-neutral-500" : ""}`}>{r.allocated ? formatSAR(r.allocated) : "—"}</td>
                  <td className="tabular-nums font-semibold">{r.shared ? "—" : formatSAR(r.total)}</td>
                  <td className="min-w-40">
                    {r.budget ? (
                      <>
                        <div className="flex justify-between text-xs"><span className="tabular-nums">{r.pct}%</span><span className="tabular-nums text-neutral-500">{formatSAR(r.budget)}</span></div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-100" role="img" aria-label={`${r.pct}% من الموازنة`}><div className={`h-full rounded-full ${LEVEL_BAR[r.level]}`} style={{ width: `${Math.min(100, r.pct ?? 0)}%` }} /></div>
                      </>
                    ) : <span className="text-xs text-neutral-400">بلا موازنة</span>}
                  </td>
                </tr>
              ))}
              {unallocated.total > 0 && (
                <tr className="bg-amber-50/60">
                  <td>غير منسوب لمركز</td>
                  <td className="tabular-nums">{unallocated.expenses ? formatSAR(unallocated.expenses) : "—"}</td>
                  <td className="tabular-nums">{unallocated.salaries ? formatSAR(unallocated.salaries) : "—"}</td>
                  <td className="tabular-nums">{unallocated.purchases ? formatSAR(unallocated.purchases) : "—"}</td>
                  <td className="tabular-nums font-semibold">{formatSAR(unallocated.total)}</td>
                  <td colSpan={3} className="text-xs text-amber-800">{unallocated.salaries ? "رواتب موظفين إداراتهم بلا مركز — اربط الإدارة بمركز. " : ""}{unallocated.expenses ? "انسب المصروفات من الأسفل." : ""}</td>
                </tr>
              )}
            </tbody>
          </table>
          <p className="border-t border-neutral-100 p-3 text-xs text-neutral-500">تُقارَن الموازنة بالتكلفة المباشرة. حصة المراكز المشتركة تُوزَّع حسب عدد موظفي الإدارة المرتبطة بكل مركز (وبالتساوي إن لم توجد إدارات). الضريبة القابلة للاسترداد لا تُحسب تكلفة.</p>
        </section>
      )}

      {edit && loose.length > 0 && centers.length > 0 && (
        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 p-4">
            <h2 className="font-bold text-navy-900">مصروفات الفترة غير المنسوبة <span className="text-sm font-normal text-neutral-500">(الأكبر أولاً)</span></h2>
            {loose.some((e) => e.transactionId) && (
              <ActionForm action={autoAssignExpenses} submitLabel="نسبة تلقائية من المعاملات" resetOnSuccess={false}><span className="sr-only">نسبة المصروفات التي على معاملات لمراكز إداراتها</span></ActionForm>
            )}
          </div>
          <ActionForm action={assignExpenses} submitLabel="نسبة المحدد للمركز" className="p-4">
            <ul className="mb-3 max-h-[28rem] divide-y divide-neutral-100 overflow-y-auto">
              {loose.map((e) => (
                <li key={e.id}>
                  <label className="flex cursor-pointer items-center gap-3 py-2 text-sm">
                    <input type="checkbox" name="ids" value={e.id} />
                    <Link prefetch={false} href={`/accounts/expenses/${e.id}`} className="link nx-num" dir="ltr">{expenseNumber(e.number)}</Link>
                    <span className="min-w-0 flex-1 truncate">{e.description} <span className="text-xs text-neutral-500">— {e.category}</span></span>
                    <span className="nx-num text-xs text-neutral-500">{formatDate(e.date)}</span>
                    <span className="nx-num font-semibold">{formatSAR(Number(e.amount))}</span>
                  </label>
                </li>
              ))}
            </ul>
            <select name="costCenterId" required className="input !w-auto" aria-label="مركز التكلفة" defaultValue="">
              <option value="" disabled>اختر المركز</option>
              {centers.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
            </select>
          </ActionForm>
        </section>
      )}

      {manage && (
        <Collapsible label="إضافة مركز تكلفة">
          <ActionForm action={saveCostCenter} submitLabel="إضافة المركز">
            <CostCenterFields units={units.map((u) => ({ id: u.id, label: `${u.section.name} — ${u.name}` }))} />
          </ActionForm>
        </Collapsible>
      )}
    </div>
  );
}
