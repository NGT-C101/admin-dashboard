"use server";

// مطابقة كشف البنك: رفع الكشف، ومطابقة الإيداع مع فاتورة أو فواتير عميل، والتجاهل والتراجع
import { revalidatePath } from "next/cache";
import { can, requireSection } from "@/lib/auth";
import { parseStatement } from "@/lib/bank";
import { db } from "@/lib/db";
import { lockError, openDate, shiftNote } from "@/lib/period-lock";
import type { FormState } from "@/lib/forms";
import { type AllocMode, afterAllocation, applyAllocation, planAllocation, planError } from "@/lib/allocate";
import { recalcInvoice } from "@/lib/invoice-data";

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
  const [kind, id] = target.split(":") as [AllocMode | "proof", string];
  if (!id || !["inv", "client", "gov", "proof"].includes(kind)) return { error: "يرجى اختيار الفاتورة أو العميل" };
  const line = await db.bankLine.findUnique({ where: { id: lineId } });
  if (!line || line.status !== "OPEN") return { error: "الإيداع غير موجود أو سبقت مطابقته" };

  // الإيداع سبق تسجيله من إثبات تحويل أرسله العميل: يُربط به دون دفعات جديدة
  if (kind === "proof") {
    const proof = await db.paymentProof.findUnique({ where: { id }, select: { id: true, clientId: true, status: true, amount: true } });
    if (!proof || proof.status !== "ACCEPTED") return { error: "إثبات التحويل غير مقبول" };
    if (Math.round(Number(proof.amount) * 100) !== Math.round(Number(line.amount) * 100)) return { error: "مبلغ الإيداع لا يساوي مبلغ الإثبات" };
    const done = await db.$transaction(async (tx) => {
      const claimed = await tx.bankLine.updateMany({ where: { id: line.id, status: "OPEN" }, data: { status: "MATCHED", clientId: proof.clientId, matchedById: user.id, matchedAt: new Date() } });
      if (claimed.count !== 1) return false;
      await tx.invoicePayment.updateMany({ where: { proofId: proof.id }, data: { bankLineId: line.id } });
      await tx.txPayment.updateMany({ where: { proofId: proof.id }, data: { bankLineId: line.id } });
      return true;
    });
    if (!done) return { error: "سبقت مطابقة هذا الإيداع" };
    refresh();
    return { success: "رُبط الإيداع بإثبات التحويل المسجل مسبقاً" };
  }

  let clientId = id, first: string | null = null;
  if (kind === "inv") {
    const inv = await db.invoice.findUnique({ where: { id }, select: { id: true, clientId: true, kind: true, status: true } });
    if (!inv || inv.kind !== "INVOICE" || inv.status !== "ISSUED") return { error: "الفاتورة غير صادرة" };
    clientId = inv.clientId; first = inv.id;
  }
  const plan = await planAllocation(clientId, Math.round(Number(line.amount) * 100), kind as AllocMode, first);
  const err = planError(plan, "الإيداع");
  if (err) return { error: `${err} — طابقه يدوياً أو تجاهله` };
  const on = await openDate(line.date); // إيداع داخل فترة مقفلة يُسجَّل في أول يوم مفتوح

  try {
    await db.$transaction(async (tx) => {
      const claimed = await tx.bankLine.updateMany({
        where: { id: line.id, status: "OPEN" },
        data: { status: "MATCHED", clientId, matchedById: user.id, matchedAt: new Date() },
      });
      if (claimed.count !== 1) throw new Error("taken");
      await applyAllocation(tx, plan, { paidOn: on.date, reference: line.reference, notes: `مطابقة من كشف البنك${shiftNote(on.shiftedFrom)}`, userId: user.id, bankLineId: line.id });
    });
  } catch (e) {
    if (e instanceof Error && e.message === "taken") return { error: "سبقت مطابقة هذا الإيداع" };
    throw e;
  }
  const text = await afterAllocation(plan, user.id, Number(line.amount), "تحويل بنكي");
  refresh();
  return { success: `طوبق الإيداع: ${text}` };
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
  const line = await db.bankLine.findUnique({ where: { id: String(fd.get("lineId") ?? "") }, include: { payments: { select: { id: true, invoiceId: true, paidOn: true } } } });
  if (!line || line.status === "OPEN") return;
  if (line.status === "MATCHED" && !can(user, "accounts", "MANAGE")) return;
  // دفعات أو استردادات مسجلة داخل فترة مقفلة لا تُحذف
  const fees = await db.txPayment.findMany({ where: { bankLineId: line.id }, select: { reimbursedAt: true } });
  if (await lockError(...line.payments.map((p) => p.paidOn), ...fees.map((f) => f.reimbursedAt))) return;
  await db.$transaction(async (tx) => {
    // دفعات إثبات التحويل تبقى (يُفك ربطها فقط)، والمسجلة من الإيداع تُحذف
    await tx.invoicePayment.updateMany({ where: { bankLineId: line.id, proofId: { not: null } }, data: { bankLineId: null } });
    await tx.invoicePayment.deleteMany({ where: { bankLineId: line.id } });
    await tx.txPayment.updateMany({ where: { bankLineId: line.id, proofId: { not: null } }, data: { bankLineId: null } });
    await tx.txPayment.updateMany({ where: { bankLineId: line.id }, data: { reimbursedAt: null, bankLineId: null } });
    for (const inv of new Set(line.payments.map((p) => p.invoiceId))) await recalcInvoice(tx, inv);
    await tx.bankLine.update({ where: { id: line.id }, data: { status: "OPEN", clientId: null, ignoreReason: null, matchedById: null, matchedAt: null } });
  });
  refresh();
}
