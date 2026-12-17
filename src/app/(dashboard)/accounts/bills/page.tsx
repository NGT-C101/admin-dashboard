// فواتير الموردين (الذمم الدائنة): المستحق والمتأخر، أعمار الذمم لكل مورد، وسجل الفواتير
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { AlarmClock, CalendarClock, CheckCircle2, ReceiptText } from "lucide-react";
import Badge from "@/components/ui/Badge";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { AGING_BUCKETS, BILL_STATE_LABELS, BILL_STATE_STYLES, agingBucket, billBalance, billNumber, billState } from "@/lib/bills";
import { db } from "@/lib/db";
import { formatDate, formatSAR } from "@/lib/format";
import { DAY_MS, monthBounds, currentMonthKey, riyadhToday } from "@/lib/time";

export const metadata = { title: "فواتير الموردين" };

const TABS = [["open", "غير مسددة"], ["overdue", "متأخرة"], ["paid", "مسددة"], ["cancelled", "ملغاة"], ["all", "الكل"]] as const;
type Tab = (typeof TABS)[number][0];

export default async function BillsPage({ searchParams }: { searchParams: Promise<{ tab?: string; supplier?: string }> }) {
  const user = await requireSection("accounts");
  const sp = await searchParams;
  const tab: Tab = (TABS.find(([k]) => k === sp.tab)?.[0]) ?? "open";
  const today = riyadhToday();
  const { start } = monthBounds(currentMonthKey());

  const where: Prisma.SupplierBillWhereInput = { ...(sp.supplier ? { supplierId: sp.supplier } : {}) };
  const [openBills, rows, paidMonth, suppliers] = await Promise.all([
    db.supplierBill.findMany({ where: { status: "OPEN" }, select: { id: true, amount: true, paid: true, dueDate: true, supplierId: true, supplier: { select: { name: true } } } }),
    db.supplierBill.findMany({
      where: {
        ...where,
        ...(tab === "cancelled" ? { status: "CANCELLED" } : tab === "all" ? {} : { status: "OPEN" }),
        ...(tab === "overdue" ? { dueDate: { lt: today } } : {}),
      },
      orderBy: tab === "paid" || tab === "all" || tab === "cancelled" ? { billDate: "desc" } : { dueDate: "asc" }, take: 300,
      include: { supplier: { select: { id: true, name: true } } },
    }),
    db.supplierBillPayment.aggregate({ where: { paidOn: { gte: start }, bill: { status: "OPEN" } }, _sum: { amount: true } }),
    db.supplier.findMany({ where: { bills: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const unpaid = openBills.map((b) => ({ ...b, bal: billBalance(b) })).filter((b) => b.bal > 0);
  const list = rows.filter((b) => {
    const st = billState(b, today);
    return tab === "open" || tab === "overdue" ? st !== "paid" : tab === "paid" ? st === "paid" : true;
  });
  const sum = (xs: { bal: number }[]) => xs.reduce((s, x) => s + x.bal, 0);
  const overdue = unpaid.filter((b) => b.dueDate < today);
  const week = unpaid.filter((b) => b.dueDate >= today && b.dueDate.getTime() <= today.getTime() + 7 * DAY_MS);

  // أعمار الذمم لكل مورد
  const aging = new Map<string, { name: string; b: number[] }>();
  for (const x of unpaid) {
    const row = aging.get(x.supplierId) ?? { name: x.supplier.name, b: [0, 0, 0, 0, 0] };
    row.b[agingBucket(x.dueDate, today)] += x.bal;
    aging.set(x.supplierId, row);
  }
  const agingRows = [...aging.entries()].sort((a, b) => b[1].b.reduce((s, v) => s + v, 0) - a[1].b.reduce((s, v) => s + v, 0));
  const totals = [0, 1, 2, 3, 4].map((i) => agingRows.reduce((s, [, r]) => s + r.b[i], 0));
  const href = (t: string) => `/accounts/bills?tab=${t}${sp.supplier ? `&supplier=${sp.supplier}` : ""}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="فواتير الموردين"
        subtitle="الفواتير الآجلة من الموردين: تُسجَّل بتاريخها فتدخل المصروفات والإقرار الضريبي، وتُسدَّد على دفعات من ذمم الموردين"
        crumbs={[{ label: "الحسابات", href: "/accounts/invoices" }, { label: "فواتير الموردين" }]}
        actions={can(user, "accounts", "EDIT") && <Link href="/accounts/bills/new" prefetch={false} className="btn-primary">فاتورة مورد جديدة</Link>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="المستحق للموردين" value={formatSAR(sum(unpaid))} icon={ReceiptText} hint={`${unpaid.length} فاتورة`} />
        <Kpi label="متأخر السداد" value={formatSAR(sum(overdue))} tone={overdue.length ? "text-rose-300" : "text-white"} icon={AlarmClock} hint={`${overdue.length} فاتورة`} />
        <Kpi label="يستحق خلال 7 أيام" value={formatSAR(sum(week))} tone={week.length ? "text-gold-300" : "text-white"} icon={CalendarClock} hint={`${week.length} فاتورة`} />
        <Kpi label="سُدِّد هذا الشهر" value={formatSAR(Number(paidMonth._sum.amount ?? 0))} icon={CheckCircle2} />
      </div>

      {agingRows.length > 0 && (
        <section className="card overflow-x-auto">
          <h2 className="border-b border-neutral-100 p-4 font-bold text-navy-900">أعمار ذمم الموردين</h2>
          <table className="table min-w-[720px]">
            <thead><tr><th>المورد</th>{AGING_BUCKETS.map((b) => <th key={b}>{b}</th>)}<th>الإجمالي</th></tr></thead>
            <tbody>
              {agingRows.map(([id, r]) => (
                <tr key={id}>
                  <td><Link prefetch={false} href={`/accounts/bills?tab=open&supplier=${id}`} className="link">{r.name}</Link></td>
                  {r.b.map((v, i) => <td key={i} className={`tabular-nums ${v && i >= 2 ? "font-semibold text-rose-700" : ""}`}>{v ? formatSAR(v) : "—"}</td>)}
                  <td className="tabular-nums font-semibold">{formatSAR(r.b.reduce((s, v) => s + v, 0))}</td>
                </tr>
              ))}
              {agingRows.length > 1 && (
                <tr className="bg-neutral-50 font-semibold"><td>الإجمالي</td>{totals.map((v, i) => <td key={i} className="tabular-nums">{v ? formatSAR(v) : "—"}</td>)}<td className="tabular-nums">{formatSAR(totals.reduce((s, v) => s + v, 0))}</td></tr>
              )}
            </tbody>
          </table>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {TABS.map(([k, l]) => (
            <Link key={k} prefetch={false} href={href(k)} className={`rounded-full px-3 py-1.5 text-sm ${tab === k ? "bg-navy-900 text-white" : "bg-white text-navy-800 ring-1 ring-neutral-200 hover:bg-neutral-50"}`}>{l}</Link>
          ))}
          {suppliers.length > 0 && (
            <form className="ms-auto flex items-center gap-2">
              <input type="hidden" name="tab" value={tab} />
              <select name="supplier" defaultValue={sp.supplier ?? ""} className="input !w-auto !py-1.5" aria-label="المورد">
                <option value="">كل الموردين</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button className="btn-secondary !py-1.5">عرض</button>
            </form>
          )}
        </div>
        <div className="card overflow-x-auto">
          <table className="table min-w-[860px]">
            <thead><tr><th>الفاتورة</th><th>المورد</th><th>رقم فاتورة المورد</th><th>التاريخ</th><th>الاستحقاق</th><th>المبلغ</th><th>المتبقي</th><th>الحالة</th></tr></thead>
            <tbody>
              {list.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-neutral-500">لا توجد فواتير</td></tr>}
              {list.map((b) => {
                const st = billState(b, today);
                return (
                  <tr key={b.id}>
                    <td dir="ltr" className="text-right tabular-nums"><Link prefetch={false} href={`/accounts/bills/${b.id}`} className="link">{billNumber(b.number)}</Link></td>
                    <td>{b.supplier.name}<div className="text-xs text-neutral-500">{b.description}</div></td>
                    <td dir="ltr" className="text-right">{b.supplierRef}</td>
                    <td className="tabular-nums">{formatDate(b.billDate)}</td>
                    <td className={`tabular-nums ${st === "overdue" ? "font-semibold text-rose-700" : ""}`}>{formatDate(b.dueDate)}</td>
                    <td className="tabular-nums">{formatSAR(Number(b.amount))}</td>
                    <td className="tabular-nums font-semibold">{st === "cancelled" ? "—" : formatSAR(billBalance(b))}</td>
                    <td><Badge className={BILL_STATE_STYLES[st]}>{BILL_STATE_LABELS[st]}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
