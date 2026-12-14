// المحفظة المالية للعميل: قيمة العقود، المفوتر، المحصّل، المتبقي، تكلفة التنفيذ، والجدول الزمني للدفعات
// للعرض لمن له صلاحية الحسابات فقط — لا تُرسل هذه المبالغ لفوزي أبداً
import "server-only";
import type { ContractType } from "@prisma/client";
import { db } from "@/lib/db";
import { allocate } from "@/lib/installments";
import { type InvoiceView, balanceOf, invoiceNumber, invoiceView, num } from "@/lib/invoices";

const r2 = (n: number) => Math.round(n * 100) / 100;
const monthsBetween = (a: Date, b: Date) => Math.max(1, (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth() + (b.getUTCDate() >= a.getUTCDate() ? 1 : 0));

/** قيمة العقد كاملة: الباقة الشهرية × عدد الأشهر (12 إن لم يحدد تاريخ انتهاء)، السنوي × عدد السنوات، الخدمة الواحدة كما هي */
export function contractTotal(c: { type: ContractType; value: unknown; startDate: Date; endDate: Date | null }) {
  const v = num(c.value as number);
  if (!v) return 0;
  if (c.type === "MONTHLY") return v * (c.endDate ? monthsBetween(c.startDate, c.endDate) : 12);
  if (c.type === "ANNUAL") return v * (c.endDate ? Math.max(1, Math.round(monthsBetween(c.startDate, c.endDate) / 12)) : 1);
  return v;
}

export type DueItem = { date: Date; amount: number; label: string; invoiceId: string; overdue: boolean };
export type InvoiceRow = { id: string; no: string; issueDate: Date | null; dueDate: Date | null; total: number; paid: number; balance: number; view: InvoiceView };

export async function clientFinance(clientId: string, today: Date) {
  const since = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1));
  const [contracts, invoices, txs, payments] = await Promise.all([
    db.contract.findMany({ where: { clientId, cancelledAt: null }, select: { id: true, number: true, title: true, type: true, value: true, startDate: true, endDate: true } }),
    db.invoice.findMany({
      where: { clientId, status: "ISSUED" },
      orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
      select: { id: true, kind: true, status: true, number: true, issueDate: true, dueDate: true, total: true, paid: true, credited: true, debited: true, installments: { select: { id: true, seq: true, dueOn: true, amount: true } } },
    }),
    db.transaction.findMany({
      where: { company: { clientId } },
      select: { externals: { select: { cost: true, status: true } }, payments: { select: { amount: true, payer: true, reimbursedAt: true } } },
    }),
    db.invoicePayment.findMany({ where: { invoice: { clientId }, paidOn: { gte: since } }, select: { amount: true, paidOn: true } }),
  ]);

  const contractValue = r2(contracts.reduce((s, c) => s + contractTotal(c), 0));
  const inv = invoices.filter((i) => i.kind === "INVOICE");
  const invoiced = r2(inv.reduce((s, i) => s + num(i.total) + num(i.debited) - num(i.credited), 0));
  const collected = r2(inv.reduce((s, i) => s + num(i.paid), 0));
  const remaining = r2(inv.reduce((s, i) => s + Math.max(0, balanceOf(i)), 0));
  const external = txs.reduce((s, t) => s + t.externals.filter((e) => e.status !== "CANCELLED").reduce((a, e) => a + num(e.cost), 0), 0);
  const officeFees = txs.reduce((s, t) => s + t.payments.filter((p) => p.payer === "OFFICE" && !p.reimbursedAt).reduce((a, p) => a + num(p.amount), 0), 0);
  const cost = r2(external + officeFees);

  // الجدول الزمني: أقساط الخطة المتبقية، أو تاريخ استحقاق الفاتورة إن لم تكن مقسطة
  const due: DueItem[] = [];
  for (const i of inv) {
    const bal = balanceOf(i);
    if (bal <= 0) continue;
    const no = invoiceNumber(i.kind, i.number);
    if (i.installments.length) {
      for (const row of allocate(i.installments, i.paid, today)) if (row.remaining > 0) due.push({ date: row.dueOn, amount: row.remaining, label: `${no} — القسط ${row.seq}`, invoiceId: i.id, overdue: row.state === "OVERDUE" });
    } else due.push({ date: i.dueDate ?? i.issueDate ?? today, amount: bal, label: no, invoiceId: i.id, overdue: !!i.dueDate && i.dueDate < today });
  }
  due.sort((a, b) => a.date.getTime() - b.date.getTime());
  const lateDue = due.filter((d) => d.overdue);

  // التحصيل الشهري التراكمي لآخر 12 شهراً
  const months = Array.from({ length: 12 }, (_, k) => {
    const start = new Date(Date.UTC(since.getUTCFullYear(), since.getUTCMonth() + k, 1));
    const end = new Date(Date.UTC(since.getUTCFullYear(), since.getUTCMonth() + k + 1, 1));
    return { start, amount: r2(payments.filter((p) => p.paidOn >= start && p.paidOn < end).reduce((s, p) => s + num(p.amount), 0)) };
  });
  let run = 0;
  const cumulative = months.map((m) => ({ ...m, total: (run = r2(run + m.amount)) }));

  const rows: InvoiceRow[] = invoices.slice(0, 12).map((i) => ({
    id: i.id, no: invoiceNumber(i.kind, i.number), issueDate: i.issueDate, dueDate: i.dueDate,
    total: num(i.total), paid: num(i.paid), balance: i.kind === "INVOICE" ? balanceOf(i) : 0, view: invoiceView(i, today),
  }));

  return {
    contracts: contracts.length, contractValue, invoiced, collected, remaining, cost, external: r2(external), officeFees: r2(officeFees),
    net: r2(collected - cost),
    collectionPct: invoiced > 0 ? Math.round((collected / invoiced) * 100) : null,
    // المتأخر: الأقساط المتأخرة للفواتير المقسطة، وكامل المتبقي لغيرها
    overdueCount: new Set(lateDue.map((d) => d.invoiceId)).size,
    overdueAmount: r2(lateDue.reduce((s, d) => s + d.amount, 0)),
    oldestOverdueDays: lateDue.length ? Math.round((today.getTime() - lateDue[0].date.getTime()) / 86400000) : 0,
    due, cumulative, rows, invoiceCount: inv.length,
  };
}
export type ClientFinance = Awaited<ReturnType<typeof clientFinance>>;
