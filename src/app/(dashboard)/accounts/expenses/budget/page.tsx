import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { PAYROLL_CAT, PURCHASES_CAT, budgetReport, getBudgets } from "@/lib/budget";
import { db } from "@/lib/db";
import { EXPENSE_CATEGORIES } from "@/lib/expenses";
import { formatSAR } from "@/lib/format";
import { addMonths } from "@/lib/installments";
import { monthLabel, riyadhToday } from "@/lib/time";
import { saveBudgetAction, saveDeptBudgetAction } from "../../budget-actions";
import { deptBudgetReport } from "@/lib/dept-budget";

export const dynamic = "force-dynamic";

// الموازنة الشهرية لكل فئة مقابل الفعلي: الشهر، أو منذ بداية السنة
export default async function BudgetPage({ searchParams }: { searchParams: Promise<{ month?: string; ytd?: string }> }) {
  const user = await requireSection("accounts");
  const sp = await searchParams;
  const today = riyadhToday();
  const cur = today.toISOString().slice(0, 7);
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : cur;
  const ytd = sp.ytd === "1";
  const mStart = new Date(`${month}-01T00:00:00Z`);
  const start = ytd ? new Date(Date.UTC(mStart.getUTCFullYear(), 0, 1)) : mStart;
  const end = addMonths(mStart, 1);
  const monthsCount = ytd ? mStart.getUTCMonth() + 1 : 1;
  const [rows, lines, usedCats, depts] = await Promise.all([
    budgetReport(start, end, monthsCount), getBudgets(),
    db.expense.findMany({ distinct: ["category"], select: { category: true } }),
    deptBudgetReport(mStart),
  ]);
  const manage = can(user, "accounts", "MANAGE");
  const totB = rows.reduce((s, r) => s + r.budget, 0), totA = rows.reduce((s, r) => s + r.actual, 0);
  const over = rows.filter((r) => r.pct !== null && r.pct > 100);
  const cats = [...new Set([PAYROLL_CAT, PURCHASES_CAT, ...EXPENSE_CATEGORIES, ...usedCats.map((c) => c.category), ...lines.map((l) => l.category)])];
  const months = Array.from({ length: 12 }, (_, i) => addMonths(new Date(`${cur}-01T00:00:00Z`), -i).toISOString().slice(0, 7));
  // الأيام المنقضية من الشهر الحالي: لمقارنة الاستهلاك بالوقت
  const dayPct = month === cur && !ytd ? Math.round((today.getUTCDate() / new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)).getUTCDate()) * 100) : null;

  return (
    <div className="space-y-6">
      <PageHeader title="الموازنة مقابل الفعلي" crumbs={[{ label: "المصروفات", href: "/accounts/expenses" }, { label: "الموازنة" }]}
        actions={<Link href="/accounts/expenses/recurring" className="btn-secondary">المصروفات المتكررة</Link>} />

      <form className="flex flex-wrap items-center gap-2" action="/accounts/expenses/budget">
        <select name="month" defaultValue={month} className="input w-auto">{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ytd" value="1" defaultChecked={ytd} /> من بداية السنة حتى هذا الشهر</label>
        <button className="btn-secondary">عرض</button>
      </form>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><div className="text-xs text-neutral-500">الموازنة {ytd ? `(${monthsCount} أشهر)` : "الشهرية"}</div><div className="mt-1 text-2xl font-bold">{totB ? formatSAR(totB) : "غير محددة"}</div></div>
        <div className="card p-4"><div className="text-xs text-neutral-500">الفعلي</div><div className={`mt-1 text-2xl font-bold ${totB && totA > totB ? "text-rose-700" : ""}`}>{formatSAR(totA)}</div>{totB > 0 && <div className="text-xs text-neutral-500">{Math.round((totA / totB) * 100)}% من الموازنة{dayPct !== null ? ` — مضى ${dayPct}% من الشهر` : ""}</div>}</div>
        <div className="card p-4"><div className="text-xs text-neutral-500">فئات تجاوزت موازنتها</div><div className={`mt-1 text-2xl font-bold ${over.length ? "text-rose-700" : "text-emerald-700"}`}>{over.length}</div></div>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[720px]">
          <thead><tr><th>الفئة</th><th>الموازنة</th><th>الفعلي</th><th className="w-1/3">الاستهلاك</th><th>المتبقي</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-neutral-500">لا موازنة ولا مصروفات في الفترة</td></tr>}
            {rows.map((r) => {
              const pct = r.pct ?? 0, tone = pct > 100 ? "bg-rose-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500";
              return (
                <tr key={r.category}>
                  <td>{r.category === PAYROLL_CAT || r.category === PURCHASES_CAT ? <span>{r.category} <span className="text-xs text-neutral-500">(تلقائي)</span></span>
                    : <Link href={`/accounts/expenses?${new URLSearchParams({ category: r.category, month: ytd ? "all" : month })}`} className="link">{r.category}</Link>}</td>
                  <td className="whitespace-nowrap">{r.budget ? formatSAR(r.budget) : <span className="text-neutral-400">—</span>}</td>
                  <td className="whitespace-nowrap font-semibold">{formatSAR(r.actual)}</td>
                  <td>
                    {r.pct === null ? <span className="text-xs text-neutral-400">بلا موازنة</span> : (
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={r.category}>
                          <div className={`h-full ${tone}`} style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>
                        <span className={`w-12 text-xs tabular-nums ${pct > 100 ? "font-bold text-rose-700" : ""}`}>{pct}%</span>
                      </div>
                    )}
                  </td>
                  <td className={`whitespace-nowrap ${r.budget && r.actual > r.budget ? "text-rose-700" : ""}`}>{r.budget ? formatSAR(r.budget - r.actual) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <section className="space-y-3" aria-labelledby="dept-b-h">
        <h2 id="dept-b-h" className="text-lg font-semibold">موازنة المشتريات لكل قسم — {monthLabel(month)}</h2>
        <p className="text-sm text-navy-100">المصروف = طلبات الشراء المستلمة في الشهر، والملتزم به = الطلبات المعتمدة التي لم تُشترَ بعد (بالسعر التقديري). يظهر للمدير المباشر وللشؤون الإدارية في صفحة الطلب قبل اعتماده.</p>
        <div className="card overflow-x-auto p-0">
          <table className="table min-w-[720px]">
            <thead><tr><th>القسم</th><th>الموازنة</th><th>المصروف</th><th>الملتزم به</th><th className="w-1/3">الاستهلاك</th></tr></thead>
            <tbody>
              {depts.map((d) => {
                const pct = d.pct ?? 0, tone = pct > 100 ? "bg-rose-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500";
                return (
                  <tr key={d.id}>
                    <td>{d.name}</td>
                    <td className="whitespace-nowrap">{d.budget ? formatSAR(d.budget) : <span className="text-neutral-400">—</span>}</td>
                    <td className="whitespace-nowrap font-semibold">{formatSAR(d.spent)}</td>
                    <td className="whitespace-nowrap">{d.committed ? formatSAR(d.committed) : "—"}</td>
                    <td>
                      {d.pct === null ? <span className="text-xs text-neutral-400">بلا موازنة</span> : (
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={d.name}>
                            <div className={`h-full ${tone}`} style={{ width: `${Math.min(100, pct)}%` }} />
                          </div>
                          <span className={`w-12 text-xs tabular-nums ${pct > 100 ? "font-bold text-rose-700" : ""}`}>{pct}%</span>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {manage && (
          <Collapsible label="تحديد موازنة المشتريات الشهرية لكل قسم">
            <ActionForm action={saveDeptBudgetAction} submitLabel="حفظ موازنات الأقسام" resetOnSuccess={false}>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {depts.map((d) => (
                  <label key={d.id} className="block text-sm">
                    <span className="mb-1 block text-neutral-600">{d.name}</span>
                    <input name={`d:${d.id}`} inputMode="decimal" dir="ltr" className="input" defaultValue={d.budget || ""} placeholder="بلا موازنة" />
                  </label>
                ))}
              </div>
              <p className="text-xs text-neutral-500">المبالغ شهرية شاملة الضريبة. يصل تنبيه لمديري الحسابات ولمدير القسم عند بلوغ 80% وعند التجاوز.</p>
            </ActionForm>
          </Collapsible>
        )}
      </section>

      {manage && (
        <Collapsible label="تحديد الموازنة الشهرية لكل فئة">
          <ActionForm action={saveBudgetAction} submitLabel="حفظ الموازنة" resetOnSuccess={false}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {cats.map((c) => (
                <label key={c} className="block text-sm">
                  <span className="mb-1 block text-neutral-600">{c}</span>
                  <input name={`b:${c}`} inputMode="decimal" dir="ltr" className="input" defaultValue={lines.find((l) => l.category === c)?.monthly ?? ""} placeholder="بلا موازنة" />
                </label>
              ))}
              <label className="block text-sm"><span className="mb-1 block text-neutral-600">فئة أخرى</span><input name="newCategory" className="input" placeholder="اسم الفئة" /></label>
              <label className="block text-sm"><span className="mb-1 block text-neutral-600">موازنتها الشهرية</span><input name="newAmount" inputMode="decimal" dir="ltr" className="input" /></label>
            </div>
            <p className="text-xs text-neutral-500">المبالغ شهرية شاملة الضريبة. يصل تنبيه لمديري الحسابات عند بلوغ فئة 80% من موازنة الشهر وعند تجاوزها.</p>
          </ActionForm>
        </Collapsible>
      )}
    </div>
  );
}
