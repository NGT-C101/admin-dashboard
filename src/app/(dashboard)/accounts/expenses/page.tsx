import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Paperclip } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { assetNumber } from "@/lib/assets";
import { AUTO_EXPENSES_NOTE, EXPENSE_CATEGORIES, expenseNumber } from "@/lib/expenses";
import { formatDate, formatSAR, txNumber } from "@/lib/format";
import { currentMonthKey, dateKey, monthBounds, riyadhToday } from "@/lib/time";
import { createExpense } from "../expense-actions";
import ExpenseFields from "./ExpenseFields";
import { activeCenters } from "@/lib/cost-centers";

type SP = { month?: string; category?: string; q?: string; assetId?: string };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("accounts");
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : sp.month === "all" ? "all" : currentMonthKey();
  const and: Prisma.ExpenseWhereInput[] = [];
  if (month !== "all") { const { start, end } = monthBounds(month); and.push({ date: { gte: start, lt: end } }); }
  if (sp.category) and.push({ category: sp.category });
  if (sp.q) and.push({ OR: [
    { description: { contains: sp.q, mode: "insensitive" } }, { payee: { contains: sp.q, mode: "insensitive" } },
    { supplier: { name: { contains: sp.q, mode: "insensitive" } } }, { invoiceRef: { contains: sp.q, mode: "insensitive" } },
  ] });
  // مقارنة بالشهر السابق (لشهر محدد دون بحث نصي)
  const prevKey = month !== "all" && !sp.q ? (() => { const d = monthBounds(month).start; d.setUTCMonth(d.getUTCMonth() - 1); return dateKey(d).slice(0, 7); })() : null;
  const prevB = prevKey ? monthBounds(prevKey) : null;
  const [rows, suppliers, cats, assets, centers, prevCats] = await Promise.all([
    db.expense.findMany({
      where: { AND: and }, orderBy: [{ date: "desc" }, { number: "desc" }], take: 500,
      include: { supplier: { select: { name: true } }, transaction: { select: { id: true, number: true } }, asset: { select: { id: true, number: true, name: true } }, _count: { select: { receipts: true } } },
    }),
    db.supplier.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.expense.findMany({ distinct: ["category"], select: { category: true } }),
    db.asset.findMany({ where: { status: { notIn: ["RETIRED", "LOST"] } }, select: { id: true, number: true, name: true, warrantyEnd: true, supplier: true }, orderBy: { number: "asc" } }),
    activeCenters(),
    prevB ? db.expense.groupBy({ by: ["category"], where: { date: { gte: prevB.start, lt: prevB.end }, ...(sp.category ? { category: sp.category } : {}) }, _sum: { amount: true } }) : Promise.resolve([]),
  ]);
  const prevBy = new Map(prevCats.map((c) => [c.category, Number(c._sum.amount ?? 0)]));
  const prevTotal = [...prevBy.values()].reduce((a, b) => a + b, 0);
  // الفرق عن الشهر السابق: الزيادة بالأحمر (مصروف) والنقص بالأخضر، والقفزة الكبيرة (+30% فأكثر) تُبرز
  const diffNote = (now: number, before: number) => {
    if (!prevKey) return null;
    if (!before) return now ? <span className="text-[11px] text-rose-700">جديد هذا الشهر</span> : null;
    const pct = Math.round(((now - before) / before) * 100);
    if (!pct) return <span className="text-[11px] text-neutral-500">مثل الشهر السابق</span>;
    return <span className={`text-[11px] ${pct > 0 ? "text-rose-700" : "text-emerald-700"} ${pct >= 30 ? "font-bold" : ""}`}>{pct > 0 ? "▲" : "▼"} {Math.abs(pct)}%</span>;
  };
  // «تسجيل مصروف صيانة» من صفحة الأصل: النموذج مفتوح ومعبّأ
  const forAsset = sp.assetId ? assets.find((a) => a.id === sp.assetId) : undefined;
  const underWarranty = forAsset?.warrantyEnd && forAsset.warrantyEnd >= riyadhToday();
  const assetOptions = assets.map((a) => ({ id: a.id, label: `${assetNumber(a.number)} — ${a.name}` }));
  const total = rows.reduce((s, e) => s + Number(e.amount), 0);
  const vat = rows.reduce((s, e) => s + Number(e.vatAmount), 0);
  const byCat = Object.entries(Object.groupBy(rows, (e) => e.category)).map(([c, l]) => [c, l!.reduce((s, e) => s + Number(e.amount), 0)] as const).sort((a, b) => b[1] - a[1]);
  const categories = [...new Set([...EXPENSE_CATEGORIES, ...cats.map((c) => c.category)])];
  const months = Array.from({ length: 12 }, (_, i) => { const d = riyadhToday(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); return dateKey(d).slice(0, 7); });

  return (
    <div className="space-y-6">
      <PageHeader title="المصروفات" crumbs={[{ label: "الحسابات" }, { label: "المصروفات" }]}
        actions={<div className="flex flex-wrap gap-2"><Link href="/accounts/expenses/recurring" className="btn-secondary">المصروفات المتكررة</Link><Link href="/accounts/expenses/budget" className="btn-secondary">الموازنة</Link></div>} />
      <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-800">{AUTO_EXPENSES_NOTE}</p>
      {can(user, "accounts", "EDIT") && (
        <div className="card p-5">
          <Collapsible key={forAsset?.id ?? "new"} label="تسجيل مصروف جديد" defaultOpen={!!forAsset}>
            {underWarranty && (
              <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                الأصل «{forAsset!.name}» ما زال تحت الضمان حتى {formatDate(forAsset!.warrantyEnd!)}{forAsset!.supplier ? ` لدى ${forAsset!.supplier}` : ""} — تحقّق من تغطية الضمان قبل الدفع.
              </div>
            )}
            <ActionForm action={createExpense} submitLabel="حفظ المصروف">
              <ExpenseFields suppliers={suppliers} assets={assetOptions} centers={centers} draft={forAsset
                ? { date: dateKey(riyadhToday()), category: "صيانة", description: `صيانة ${forAsset.name}`, assetId: forAsset.id }
                : { date: dateKey(riyadhToday()) }} />
            </ActionForm>
          </Collapsible>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card-dark p-4"><div className="text-sm text-navy-100">إجمالي المصروفات</div><div className="stat-value text-white">{formatSAR(total)}</div><div className="text-xs font-semibold text-gold-300">{rows.length} مصروف{prevKey && ` · الشهر السابق ${formatSAR(prevTotal)}`}{prevKey && prevTotal > 0 && ` (${total >= prevTotal ? "▲" : "▼"} ${Math.abs(Math.round(((total - prevTotal) / prevTotal) * 100))}%)`}</div></div>
        <div className="card-dark p-4"><div className="text-sm text-navy-100">ضريبة المدخلات القابلة للخصم</div><div className="stat-value text-white">{formatSAR(vat)}</div><div className="text-xs font-semibold text-gold-300">من فواتير ضريبية للموردين</div></div>
        <div className="card p-4 text-sm">
          <div className="mb-1 text-neutral-500">أعلى الفئات</div>
          {byCat.slice(0, 4).map(([c, v]) => <div key={c} className="flex items-center justify-between gap-2"><span>{c}</span><span className="flex items-center gap-1.5">{diffNote(v, prevBy.get(c) ?? 0)}<b>{formatSAR(v)}</b></span></div>)}
          {byCat.length === 0 && <span className="text-neutral-400">—</span>}
        </div>
      </div>
      <SearchBox placeholder="الوصف، المستفيد، المورد، رقم الفاتورة" defaultValue={sp.q}>
        <select name="month" defaultValue={month} className="input w-auto">
          {months.map((m) => <option key={m} value={m}>{m}</option>)}
          <option value="all">كل الفترات</option>
        </select>
        <select name="category" defaultValue={sp.category ?? ""} className="input w-auto">
          <option value="">كل الفئات</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </SearchBox>
      <div className="card overflow-x-auto">
        <table className="table min-w-[860px]">
          <thead><tr><th>الرقم</th><th>التاريخ</th><th>الفئة</th><th>الوصف</th><th>المستفيد</th><th>المبلغ</th><th>الضريبة</th><th></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-neutral-500">لا توجد مصروفات</td></tr>}
            {rows.map((e) => (
              <tr key={e.id} className="hover:bg-neutral-50">
                <td dir="ltr" className="text-right font-semibold whitespace-nowrap"><Link href={`/accounts/expenses/${e.id}`} className="link">{expenseNumber(e.number)}</Link></td>
                <td className="whitespace-nowrap">{formatDate(e.date)}</td>
                <td>{e.category}</td>
                <td>{e.description}{e.transaction && <div className="text-xs"><Link href={`/requests/all/${e.transaction.id}`} className="link" dir="ltr">{txNumber(e.transaction.number)}</Link></div>}{e.asset && <div className="text-xs"><Link href={`/admin-affairs/assets/${e.asset.id}`} className="link">{assetNumber(e.asset.number)} — {e.asset.name}</Link></div>}</td>
                <td>{e.supplier?.name ?? e.payee ?? "—"}</td>
                <td className="whitespace-nowrap font-semibold">{formatSAR(e.amount)}</td>
                <td className="whitespace-nowrap">{Number(e.vatAmount) ? formatSAR(e.vatAmount) : "—"}</td>
                <td>{e._count.receipts > 0 && <Paperclip size={14} aria-label="مرفق إيصال" className="text-neutral-500" />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
