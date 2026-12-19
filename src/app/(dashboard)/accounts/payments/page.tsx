import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatSAR } from "@/lib/format";
import { AGING_BUCKETS, type AgingKey, METHOD_LABELS, agingKey, balanceOf, invoiceNumber } from "@/lib/invoices";
import { currentMonthKey, monthBounds, riyadhToday } from "@/lib/time";

type SP = { month?: string; tab?: string };

// المدفوعات والتحصيلات: الذمم المدينة بأعمار الديون لكل عميل + سجل الدفعات المستلمة بالشهر
export default async function PaymentsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSection("accounts");
  const sp = await searchParams;
  const tab = sp.tab === "collected" ? "collected" : "aging";
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : currentMonthKey();
  const today = riyadhToday();
  const { start, end } = monthBounds(month);

  const [open, payments] = await Promise.all([
    db.invoice.findMany({
      where: { kind: "INVOICE", status: "ISSUED" },
      select: { total: true, paid: true, credited: true, debited: true, dueDate: true, client: { select: { id: true, name: true, phone: true } } },
    }),
    tab === "collected" ? db.invoicePayment.findMany({
      where: { paidOn: { gte: start, lt: end } }, orderBy: { paidOn: "desc" },
      include: { invoice: { select: { id: true, kind: true, number: true, client: { select: { name: true } } } }, receivedBy: { select: { name: true } } },
    }) : Promise.resolve([]),
  ]);

  type Row = { id: string; name: string; total: number; buckets: Record<AgingKey, number>; count: number };
  const by = new Map<string, Row>();
  for (const i of open) {
    const bal = balanceOf(i);
    if (bal <= 0) continue;
    const r = by.get(i.client.id) ?? { id: i.client.id, name: i.client.name, total: 0, count: 0, buckets: { current: 0, d30: 0, d60: 0, d90: 0, d90p: 0 } };
    r.total += bal; r.count++; r.buckets[agingKey(i.dueDate, today)] += bal;
    by.set(i.client.id, r);
  }
  const rows = [...by.values()].sort((a, b) => b.total - a.total);
  const sum = (k: AgingKey) => rows.reduce((s, r) => s + r.buckets[k], 0);
  const grand = rows.reduce((s, r) => s + r.total, 0);
  const collected = payments.reduce((s, p) => s + Number(p.amount), 0);
  const prev = monthBounds(month).start; prev.setUTCMonth(prev.getUTCMonth() - 1);
  const next = monthBounds(month).end;
  const mk = (d: Date) => d.toISOString().slice(0, 7);

  return (
    <div className="space-y-6">
      <PageHeader title="المدفوعات والتحصيلات" crumbs={[{ label: "الحسابات" }, { label: "المدفوعات والتحصيلات" }]} />
      <nav className="flex gap-2" aria-label="العرض">
        {([["aging", "الذمم المدينة (أعمار الديون)"], ["collected", "الدفعات المستلمة"]] as const).map(([k, l]) => (
          <Link key={k} href={`/accounts/payments?tab=${k}`} aria-current={tab === k ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-sm ring-1 ${tab === k ? "bg-navy-800 text-white ring-navy-800" : "ring-neutral-200 hover:bg-neutral-50"}`}>{l}</Link>
        ))}
      </nav>

      {tab === "aging" ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="card-dark p-4"><div className="text-sm text-navy-100">إجمالي المستحقات</div><div className="stat-value text-white">{formatSAR(grand)}</div><div className="text-xs font-semibold text-gold-300">{rows.length} عميل</div></div>
            {AGING_BUCKETS.map((b) => (
              <div key={b.key} className="card p-4"><div className="text-xs text-neutral-500">{b.label}</div><div className={`text-lg font-bold ${b.key === "d90p" && sum(b.key) ? "text-rose-700" : ""}`}>{formatSAR(sum(b.key))}</div></div>
            ))}
          </div>
          <div className="card overflow-x-auto">
            <table className="table min-w-[900px]">
              <thead><tr><th>العميل</th><th>الفواتير</th>{AGING_BUCKETS.map((b) => <th key={b.key}>{b.label}</th>)}<th>الإجمالي</th><th></th></tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={9} className="py-8 text-center text-neutral-500">لا توجد مستحقات على العملاء</td></tr>}
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-neutral-50">
                    <td className="font-semibold"><Link href={`/accounts/statements/${r.id}`} className="link">{r.name}</Link></td>
                    <td>{r.count}</td>
                    {AGING_BUCKETS.map((b) => <td key={b.key} className={`whitespace-nowrap ${r.buckets[b.key] && b.key !== "current" ? "text-rose-700" : ""}`}>{r.buckets[b.key] ? formatSAR(r.buckets[b.key]) : "—"}</td>)}
                    <td className="whitespace-nowrap font-bold">{formatSAR(r.total)}</td>
                    <td className="whitespace-nowrap">{r.total - r.buckets.current > 0.004 ? <Link href="/accounts/collections?f=overdue" className="link text-xs">متابعة التحصيل</Link> : <Link href={`/accounts/invoices?client=${r.id}`} className="link text-xs">الفواتير</Link>}</td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 1 && (
                <tfoot><tr className="font-bold"><td>الإجمالي</td><td>{rows.reduce((s, r) => s + r.count, 0)}</td>{AGING_BUCKETS.map((b) => <td key={b.key} className="whitespace-nowrap">{sum(b.key) ? formatSAR(sum(b.key)) : "—"}</td>)}<td className="whitespace-nowrap">{formatSAR(grand)}</td><td></td></tr></tfoot>
              )}
            </table>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm">
              <Link href={`/accounts/payments?tab=collected&month=${mk(prev)}`} className="btn-secondary !py-1">→ الشهر السابق</Link>
              <b dir="ltr">{month}</b>
              <Link href={`/accounts/payments?tab=collected&month=${mk(next)}`} className="btn-secondary !py-1">الشهر التالي ←</Link>
            </div>
            <p className="text-sm">المحصّل: <b>{formatSAR(collected)}</b> في {payments.length} دفعة</p>
          </div>
          <div className="card overflow-x-auto">
            <table className="table min-w-[760px]">
              <thead><tr><th>التاريخ</th><th>الفاتورة</th><th>العميل</th><th>المبلغ</th><th>الطريقة</th><th>المرجع</th><th>سجّلها</th></tr></thead>
              <tbody>
                {payments.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-neutral-500">لا توجد دفعات في هذا الشهر</td></tr>}
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="whitespace-nowrap">{formatDate(p.paidOn)}</td>
                    <td><Link href={`/accounts/invoices/${p.invoice.id}`} className="link" dir="ltr">{invoiceNumber(p.invoice.kind, p.invoice.number)}</Link></td>
                    <td>{p.invoice.client.name}</td>
                    <td className="whitespace-nowrap font-semibold">{formatSAR(p.amount)}</td>
                    <td>{METHOD_LABELS[p.method]}</td>
                    <td>{p.reference ?? "—"}</td>
                    <td>{p.receivedBy.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
