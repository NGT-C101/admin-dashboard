// توزيع مبلغ مستلم من العميل على فواتيره المستحقة ورسومه الحكومية (مطابقة البنك وإثباتات التحويل)
import "server-only";
import type { PaymentMethod, Prisma } from "@prisma/client";
import { db } from "./db";
import { formatSAR } from "./format";
import { recalcInvoice } from "./invoice-data";
import { balanceOf, invoiceNumber } from "./invoices";
import { notify } from "./notifications";

/** mode: inv = الفاتورة المحددة أولاً ثم بقية فواتير العميل ثم الرسوم · client = الفواتير الأقدم أولاً ثم الرسوم · gov = الرسوم أولاً */
export type AllocMode = "inv" | "client" | "gov";

export async function planAllocation(clientId: string, cents: number, mode: AllocMode, firstInvoiceId?: string | null) {
  const open = (await db.invoice.findMany({
    where: { clientId, kind: "INVOICE", status: "ISSUED" },
    select: { id: true, kind: true, number: true, total: true, paid: true, credited: true, debited: true, client: { select: { name: true, accountManagerId: true } } },
    orderBy: [{ dueDate: "asc" }, { number: "asc" }],
  })).filter((i) => balanceOf(i) > 0.004);
  if (firstInvoiceId) open.sort((a, b) => (a.id === firstInvoiceId ? -1 : b.id === firstInvoiceId ? 1 : 0));
  // الرسوم تُسترد كاملة (رسماً رسماً، الأقدم أولاً)
  const fees = await db.txPayment.findMany({
    where: { payer: "OFFICE", reimbursedAt: null, transaction: { company: { clientId } } },
    select: { id: true, amount: true }, orderBy: { paidAt: "asc" },
  });
  let left = cents;
  const alloc: { inv: (typeof open)[number]; cents: number; full: boolean }[] = [];
  const feeIds: string[] = [];
  let feeCents = 0;
  const takeFees = () => {
    for (const f of fees) {
      const c = Math.round(Number(f.amount) * 100);
      if (c <= left) { feeIds.push(f.id); feeCents += c; left -= c; }
    }
  };
  const takeInvoices = () => {
    for (const i of open) {
      if (left <= 0) break;
      const bal = Math.round(balanceOf(i) * 100), c = Math.min(bal, left);
      alloc.push({ inv: i, cents: c, full: c === bal });
      left -= c;
    }
  };
  if (mode === "gov") { takeFees(); takeInvoices(); } else { takeInvoices(); takeFees(); }
  const empty = !open.length && !fees.length;
  return { alloc, feeIds, feeCents, left, empty };
}
export type Plan = Awaited<ReturnType<typeof planAllocation>>;

export function planError(p: Plan, what: string) {
  if (p.empty) return "لا توجد فواتير مستحقة ولا رسوم حكومية بانتظار الاسترداد على هذا العميل";
  if (p.left > 0) return `مبلغ ${what} أكبر مما يغطي مستحقات العميل بـ ${formatSAR(p.left / 100)} (الرسوم الحكومية تُسترد كاملة رسماً رسماً)`;
  return null;
}

/** يُنشئ الدفعات ويعيد حساب الفواتير ويسجل استرداد الرسوم — داخل معاملة قاعدة البيانات */
export async function applyAllocation(
  tx: Prisma.TransactionClient, p: Plan,
  pay: { paidOn: Date; reference: string | null; notes: string; userId: string; bankLineId?: string; proofId?: string; method?: PaymentMethod },
) {
  for (const a of p.alloc) {
    await tx.invoicePayment.create({
      data: {
        invoiceId: a.inv.id, amount: a.cents / 100, paidOn: pay.paidOn, method: pay.method ?? "BANK_TRANSFER", reference: pay.reference,
        notes: pay.notes, receivedById: pay.userId, bankLineId: pay.bankLineId ?? null, proofId: pay.proofId ?? null,
      },
    });
    await recalcInvoice(tx, a.inv.id);
  }
  if (p.feeIds.length) {
    await tx.txPayment.updateMany({
      where: { id: { in: p.feeIds }, reimbursedAt: null },
      data: { reimbursedAt: pay.paidOn, bankLineId: pay.bankLineId ?? null, proofId: pay.proofId ?? null },
    });
  }
}

/** إشعار مسؤول الحساب بالفواتير التي سُددت بالكامل، ونص النتيجة */
export async function afterAllocation(p: Plan, actorId: string, amount: number, via: string) {
  const full = p.alloc.filter((a) => a.full);
  if (full.length) {
    await notify({
      to: [full[0].inv.client.accountManagerId], actorId, kind: "ACCOUNTS", href: `/accounts/invoices/${full[0].inv.id}`,
      title: full.length === 1 ? `سُدِّدت الفاتورة ${invoiceNumber("INVOICE", full[0].inv.number)} بالكامل` : `سُدِّدت ${full.length} فواتير بالكامل`,
      body: `${full[0].inv.client.name} — ${via} ${formatSAR(amount)}`,
    });
  }
  const parts = p.alloc.map((a) => `${invoiceNumber("INVOICE", a.inv.number)} ${formatSAR(a.cents / 100)}`);
  if (p.feeIds.length) parts.push(`استرداد ${p.feeIds.length} رسوم حكومية ${formatSAR(p.feeCents / 100)}`);
  return parts.join("، ");
}
