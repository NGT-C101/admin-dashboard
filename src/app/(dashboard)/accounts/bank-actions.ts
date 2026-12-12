"use server";

// مطابقة كشف البنك: رفع الكشف، ومطابقة الإيداع مع فاتورة أو فواتير عميل، والتجاهل والتراجع
import { revalidatePath } from "next/cache";
import { can, requireSection } from "@/lib/auth";
import { parseStatement } from "@/lib/bank";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { formatSAR } from "@/lib/format";
import { recalcInvoice } from "@/lib/invoice-data";
import { balanceOf, invoiceNumber } from "@/lib/invoices";
import { notify } from "@/lib/notifications";

function refresh() {
  for (const p of ["/accounts/bank", "/accounts/gov-fees", "/accounts/invoices", "/accounts/payments", "/accounts/collections", "/accounts/cashflow"]) revalidatePath(p);
}

export async function importStatement(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "يرجى اختيار ملف كشف الحساب" };
  if (file.size > 5 * 1024 * 1024) return { error: "حجم الملف يتجاوز 5 ميجابايت" };
  const r = await parseStatement(file);
  if (r.error) return { error: r.error };
  if (!r.lines.length) return { error: `لا توجد إيداعات في الملف${r.debits ? ` (تجاهلنا ${r.debits} سحباً)` : ""}${r.bad ? ` — ${r.bad} سطراً بتاريخ أو مبلغ غير مفهوم` : ""}` };
  if (r.lines.length > 3000) return { error: "الحد الأقصى 3000 إيداع في الملف الواحد — صدّر فترة أقصر" };
  const res = await db.bankLine.createMany({
    data: r.lines.map((l) => ({ ...l, fileName: file.name.slice(0, 200), importedById: user.id })),
    skipDuplicates: true,
  });
  refresh();
  const dup = r.lines.length - res.count;
  return {
    success: [
      `أُضيف ${res.count} إيداعاً جديداً${dup ? `، و${dup} سبق رفعها` : ""}.`,
      r.debits ? `تجاهلنا ${r.debits} سحباً (المصروفات تُسجَّل من صفحة المصروفات).` : "",
      r.bad ? `${r.bad} سطراً بتاريخ أو مبلغ غير مفهوم لم يُضف.` : "",
    ].filter(Boolean).join("\n"),
  };
}

/** target = inv:<id> (تبدأ بها ثم بقية فواتير العميل) أو client:<id> (فواتير العميل الأقدم أولاً) */
export async function matchBankLine(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const lineId = String(fd.get("lineId") ?? ""), target = String(fd.get("target") ?? "");
  const [kind, id] = target.split(":");
  if (!id || (kind !== "inv" && kind !== "client" && kind !== "gov")) return { error: "يرجى اختيار الفاتورة أو العميل" };
  const line = await db.bankLine.findUnique({ where: { id: lineId } });
  if (!line || line.status !== "OPEN") return { error: "الإيداع غير موجود أو سبقت مطابقته" };

  let clientId = id, first: string | null = null;
  if (kind === "inv") {
    const inv = await db.invoice.findUnique({ where: { id }, select: { id: true, clientId: true, kind: true, status: true } });
    if (!inv || inv.kind !== "INVOICE" || inv.status !== "ISSUED") return { error: "الفاتورة غير صادرة" };
    clientId = inv.clientId; first = inv.id;
  }
  const open = (await db.invoice.findMany({
    where: { clientId, kind: "INVOICE", status: "ISSUED" },
    select: { id: true, kind: true, number: true, total: true, paid: true, credited: true, debited: true, client: { select: { name: true, accountManagerId: true } } },
    orderBy: [{ dueDate: "asc" }, { number: "asc" }],
  })).filter((i) => balanceOf(i) > 0.004);
  if (first) open.sort((a, b) => (a.id === first ? -1 : b.id === first ? 1 : 0));
  // رسوم حكومية دفعها المكتب عن العميل ولم تُسترد: تُسترد كاملة (رسماً رسماً، الأقدم أولاً)
  const fees = await db.txPayment.findMany({
    where: { payer: "OFFICE", reimbursedAt: null, transaction: { company: { clientId } } },
    select: { id: true, amount: true, transaction: { select: { number: true } } }, orderBy: { paidAt: "asc" },
  });
  if (!open.length && !fees.length) return { error: "لا توجد فواتير مستحقة ولا رسوم حكومية بانتظار الاسترداد على هذا العميل" };

  let left = Math.round(Number(line.amount) * 100);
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
  if (kind === "gov") { takeFees(); takeInvoices(); } else { takeInvoices(); takeFees(); }
  if (left > 0) return { error: `مبلغ الإيداع أكبر مما يغطي مستحقات العميل بـ ${formatSAR(left / 100)} (الرسوم الحكومية تُسترد كاملة رسماً رسماً) — طابقه يدوياً أو تجاهله` };

  try {
    await db.$transaction(async (tx) => {
      const claimed = await tx.bankLine.updateMany({
        where: { id: line.id, status: "OPEN" },
        data: { status: "MATCHED", clientId, matchedById: user.id, matchedAt: new Date() },
      });
      if (claimed.count !== 1) throw new Error("taken");
      for (const a of alloc) {
        await tx.invoicePayment.create({
          data: {
            invoiceId: a.inv.id, amount: a.cents / 100, paidOn: line.date, method: "BANK_TRANSFER", reference: line.reference,
            notes: "مطابقة من كشف البنك", receivedById: user.id, bankLineId: line.id,
          },
        });
        await recalcInvoice(tx, a.inv.id);
      }
      if (feeIds.length) await tx.txPayment.updateMany({ where: { id: { in: feeIds }, reimbursedAt: null }, data: { reimbursedAt: line.date, bankLineId: line.id } });
    });
  } catch (e) {
    if (e instanceof Error && e.message === "taken") return { error: "سبقت مطابقة هذا الإيداع" };
    throw e;
  }
  const full = alloc.filter((a) => a.full);
  if (full.length) {
    await notify({
      to: [full[0].inv.client.accountManagerId], actorId: user.id, kind: "ACCOUNTS", href: `/accounts/invoices/${full[0].inv.id}`,
      title: full.length === 1 ? `سُدِّدت الفاتورة ${invoiceNumber("INVOICE", full[0].inv.number)} بالكامل` : `سُدِّدت ${full.length} فواتير بالكامل`,
      body: `${full[0].inv.client.name} — تحويل بنكي ${formatSAR(Number(line.amount))}`,
    });
  }
  refresh();
  const parts = alloc.map((a) => `${invoiceNumber("INVOICE", a.inv.number)} ${formatSAR(a.cents / 100)}`);
  if (feeIds.length) parts.push(`استرداد ${feeIds.length} رسوم حكومية ${formatSAR(feeCents / 100)}`);
  return { success: `طوبق الإيداع: ${parts.join("، ")}` };
}

export async function ignoreBankLine(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const reason = String(fd.get("reason") ?? "").trim();
  if (reason.length < 3) return { error: "يرجى كتابة سبب التجاهل (مثال: تحويل بين حسابات الشركة)" };
  const res = await db.bankLine.updateMany({
    where: { id: String(fd.get("lineId") ?? ""), status: "OPEN" },
    data: { status: "IGNORED", ignoreReason: reason.slice(0, 200), matchedById: user.id, matchedAt: new Date() },
  });
  if (!res.count) return { error: "الإيداع غير موجود أو سبقت معالجته" };
  refresh();
  return { success: "تم التجاهل" };
}

/** إعادة الإيداع إلى «غير مطابق»: يحذف دفعات المطابقة (للمدير) أو يلغي التجاهل */
export async function reopenBankLine(fd: FormData) {
  const user = await requireSection("accounts", "EDIT");
  const line = await db.bankLine.findUnique({ where: { id: String(fd.get("lineId") ?? "") }, include: { payments: { select: { id: true, invoiceId: true } } } });
  if (!line || line.status === "OPEN") return;
  if (line.status === "MATCHED" && !can(user, "accounts", "MANAGE")) return;
  await db.$transaction(async (tx) => {
    await tx.invoicePayment.deleteMany({ where: { bankLineId: line.id } });
    await tx.txPayment.updateMany({ where: { bankLineId: line.id }, data: { reimbursedAt: null, bankLineId: null } });
    for (const inv of new Set(line.payments.map((p) => p.invoiceId))) await recalcInvoice(tx, inv);
    await tx.bankLine.update({ where: { id: line.id }, data: { status: "OPEN", clientId: null, ignoreReason: null, matchedById: null, matchedAt: null } });
  });
  refresh();
}
