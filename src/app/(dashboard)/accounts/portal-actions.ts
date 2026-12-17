"use server";

// رابط «بوابة العميل» وإثباتات التحويل المرفوعة منه
import { revalidatePath } from "next/cache";
import { can, requireSection, requireUser } from "@/lib/auth";
import { type AllocMode, afterAllocation, applyAllocation, planAllocation, planError } from "@/lib/allocate";
import { db } from "@/lib/db";
import { lockError, openDate, shiftNote } from "@/lib/period-lock";
import type { FormState } from "@/lib/forms";
import { newPortalToken, proofNumber, twinBankLine } from "@/lib/portal";

function refresh(clientId?: string) {
  for (const p of ["/accounts/proofs", "/accounts/invoices", "/accounts/payments", "/accounts/collections", "/accounts/gov-fees", "/accounts/bank", "/accounts/cashflow"]) revalidatePath(p);
  if (clientId) { revalidatePath(`/accounts/statements/${clientId}`); revalidatePath(`/clients/directory/${clientId}`); }
}

/** إنشاء الرابط أو تجديده (يُبطل الرابط السابق) أو إيقافه */
export async function setPortalLink(fd: FormData) {
  const user = await requireUser();
  if (!can(user, "accounts", "EDIT") && !can(user, "clients", "EDIT")) return;
  const clientId = String(fd.get("clientId") ?? ""), op = String(fd.get("op") ?? "");
  const client = await db.client.findUnique({ where: { id: clientId }, select: { id: true } });
  if (!client) return;
  await db.$transaction([
    db.client.update({
      where: { id: clientId },
      data: op === "stop" ? { portalToken: null, portalSince: null } : { portalToken: newPortalToken(), portalSince: new Date() },
    }),
    // أجهزة التطبيق المفعّلة من الرابط السابق لا تستقبل بعد إيقافه أو تجديده
    db.clientPushSubscription.deleteMany({ where: { clientId } }),
  ]);
  refresh(clientId);
}

/** قبول الإثبات: توزيع المبلغ (الفاتورة المذكورة أولاً، أو الأقدم، ثم الرسوم) أو «مسجل مسبقاً من كشف البنك» بلا دفعات */
export async function acceptProof(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const proof = await db.paymentProof.findUnique({ where: { id: String(fd.get("id") ?? "") } });
  if (!proof || proof.status !== "PENDING") return { error: "الإثبات غير موجود أو سبقت مراجعته" };
  const raw = String(fd.get("amount") ?? "").replace(/[,\s]/g, "");
  if (raw && !/^\d+(\.\d{1,2})?$/.test(raw)) return { error: "المبلغ يجب أن يكون رقماً" };
  const amount = raw ? Number(raw) : Number(proof.amount); // يُصحَّح إن خالف المبلغ في صورة الحوالة ما كتبه العميل
  if (amount <= 0) return { error: "المبلغ يجب أن يكون أكبر من صفر" };
  const linked = fd.get("mode") === "linked";
  if (linked && !(await twinBankLine(proof.clientId, amount, proof.paidOn))) return { error: "لا يوجد إيداع مطابق مسجل من كشف البنك — اختر التوزيع على الفواتير" };
  const mode: AllocMode = fd.get("mode") === "gov" ? "gov" : proof.invoiceId ? "inv" : "client";
  const plan = linked ? null : await planAllocation(proof.clientId, Math.round(amount * 100), mode, proof.invoiceId);
  const err = plan && planError(plan, "التحويل");
  if (err) return { error: err };
  const on = await openDate(proof.paidOn); // تحويل بتاريخ داخل فترة مقفلة يُسجَّل في أول يوم مفتوح
  const ok = await db.$transaction(async (tx) => {
    const claim = await tx.paymentProof.updateMany({
      where: { id: proof.id, status: "PENDING" },
      data: { status: "ACCEPTED", amount, reviewedById: user.id, reviewedAt: new Date() },
    });
    if (claim.count !== 1) return false;
    if (plan) await applyAllocation(tx, plan, { paidOn: on.date, reference: proof.reference, notes: `إثبات تحويل من العميل ${proofNumber(proof.number)}${shiftNote(on.shiftedFrom)}`, userId: user.id, proofId: proof.id });
    return true;
  });
  if (!ok) return { error: "سبقت مراجعة هذا الإثبات" };
  const text = plan ? await afterAllocation(plan, user.id, amount, "تحويل (إثبات من العميل)") : "";
  refresh(proof.clientId);
  return { success: plan ? `قُبل الإثبات وسُجّل: ${text}` : "قُبل الإثبات دون تسجيل دفعة (مسجل من كشف البنك)" };
}

export async function rejectProof(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const reason = String(fd.get("reason") ?? "").trim();
  if (reason.length < 5) return { error: "يرجى كتابة السبب (يظهر للعميل في رابط حسابه)" };
  const res = await db.paymentProof.updateMany({
    where: { id: String(fd.get("id") ?? ""), status: "PENDING" },
    data: { status: "REJECTED", rejectReason: reason.slice(0, 300), reviewedById: user.id, reviewedAt: new Date() },
  });
  if (!res.count) return { error: "سبقت مراجعة هذا الإثبات" };
  refresh();
  return { success: "رُفض الإثبات — يظهر السبب للعميل" };
}

/** التراجع عن القبول (للمدير): حذف الدفعات المسجلة منه وإلغاء استرداد الرسوم، ويعود بانتظار المراجعة */
export async function reopenProof(fd: FormData) {
  await requireSection("accounts", "MANAGE");
  const proof = await db.paymentProof.findUnique({ where: { id: String(fd.get("id") ?? "") }, include: { payments: { select: { invoiceId: true, bankLineId: true, paidOn: true } }, govFees: { select: { bankLineId: true, reimbursedAt: true } } } });
  if (!proof || proof.status === "PENDING") return;
  if ([...proof.payments, ...proof.govFees].some((p) => p.bankLineId)) return; // مرتبط بإيداع من كشف البنك: يُلغى من هناك أولاً
  if (await lockError(...proof.payments.map((p) => p.paidOn), ...proof.govFees.map((f) => f.reimbursedAt))) return; // داخل فترة مقفلة
  const { recalcInvoice } = await import("@/lib/invoice-data");
  await db.$transaction(async (tx) => {
    await tx.invoicePayment.deleteMany({ where: { proofId: proof.id } });
    for (const inv of new Set(proof.payments.map((p) => p.invoiceId))) await recalcInvoice(tx, inv);
    await tx.txPayment.updateMany({ where: { proofId: proof.id }, data: { reimbursedAt: null, proofId: null } });
    await tx.paymentProof.update({ where: { id: proof.id }, data: { status: "PENDING", rejectReason: null, reviewedById: null, reviewedAt: null } });
  });
  refresh(proof.clientId);
}
