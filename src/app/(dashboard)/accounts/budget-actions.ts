"use server";

// الموازنة الشهرية والمصروفات المتكررة
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { saveBudgets, type BudgetLine } from "@/lib/budget";
import { db } from "@/lib/db";
import { openDate } from "@/lib/period-lock";
import { type FormState, firstError, optionalText } from "@/lib/forms";
import { addMonths } from "@/lib/installments";
import { validVat } from "@/lib/invoices";
import { parseDateKey, riyadhToday } from "@/lib/time";

const moneyRe = /^\d+(\.\d{1,2})?$/;

export async function saveBudgetAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("accounts", "MANAGE");
  const lines: BudgetLine[] = [];
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith("b:") || typeof v !== "string") continue;
    const raw = v.replace(/[,\s]/g, "");
    if (!raw) continue;
    if (!moneyRe.test(raw)) return { error: `موازنة «${k.slice(2)}» يجب أن تكون رقماً` };
    if (Number(raw) > 0) lines.push({ category: k.slice(2).slice(0, 60), monthly: Number(raw) });
  }
  const extraCat = String(fd.get("newCategory") ?? "").trim(), extraAmt = String(fd.get("newAmount") ?? "").replace(/[,\s]/g, "");
  if (extraCat || extraAmt) {
    if (extraCat.length < 2 || !moneyRe.test(extraAmt)) return { error: "للفئة الجديدة: اكتب الاسم والمبلغ الشهري" };
    if (!lines.some((l) => l.category === extraCat)) lines.push({ category: extraCat.slice(0, 60), monthly: Number(extraAmt) });
  }
  await saveBudgets(lines);
  revalidatePath("/accounts/expenses/budget");
  return { success: lines.length ? `حُفظت موازنة ${lines.length} فئة` : "أُزيلت الموازنة" };
}

const recSchema = z.object({
  title: z.string().trim().min(3, "يرجى كتابة وصف المصروف").max(300),
  category: z.string().trim().min(2, "يرجى اختيار الفئة").max(60),
  supplierId: optionalText,
  payee: optionalText,
  amount: z.string().trim().regex(moneyRe, "المبلغ يجب أن يكون رقماً"),
  vatAmount: optionalText.refine((v) => v === null || moneyRe.test(v), "مبلغ الضريبة يجب أن يكون رقماً"),
  supplierVat: optionalText.refine((v) => v === null || validVat(v), "الرقم الضريبي للمورد: 15 رقماً يبدأ وينتهي بـ 3"),
  method: z.enum(["BANK_TRANSFER", "CASH", "CARD", "CHEQUE", "OTHER"]),
  everyMonths: z.coerce.number().refine((n) => [1, 3, 6, 12].includes(n), "التكرار غير صحيح"),
  nextDue: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "يرجى تحديد موعد الاستحقاق القادم"),
  costCenterId: optionalText,
  notes: optionalText,
});

async function validateRec(fd: FormData) {
  const p = recSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const d = p.data, amount = Number(d.amount), vat = Number(d.vatAmount ?? 0);
  if (amount <= 0) return { error: "المبلغ يجب أن يكون أكبر من صفر" };
  if (vat > 0 && !d.supplierVat) return { error: "ضريبة المدخلات تتطلب الرقم الضريبي للمورد" };
  if (vat > amount * 0.15 / 1.15 + 0.05) return { error: "مبلغ الضريبة أكبر من 15% من المبلغ قبل الضريبة" };
  if (d.supplierId && !(await db.supplier.findUnique({ where: { id: d.supplierId }, select: { id: true } }))) return { error: "المورد غير موجود" };
  if (d.costCenterId && !(await db.costCenter.findUnique({ where: { id: d.costCenterId }, select: { id: true } }))) return { error: "مركز التكلفة غير موجود" };
  return {
    data: {
      title: d.title, category: d.category, supplierId: d.supplierId, payee: d.payee, amount, vatAmount: vat, supplierVat: d.supplierVat,
      method: d.method, everyMonths: d.everyMonths, nextDue: parseDateKey(d.nextDue), costCenterId: d.costCenterId, notes: d.notes,
    },
  };
}

const refresh = () => { revalidatePath("/accounts/expenses/recurring"); revalidatePath("/accounts/expenses"); revalidatePath("/accounts/cashflow"); revalidatePath("/accounts/expenses/budget"); };

export async function createRecurring(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const v = await validateRec(fd);
  if ("error" in v) return { error: v.error };
  await db.recurringExpense.create({ data: { ...v.data, createdById: user.id } });
  refresh();
  return { success: "أُضيف المصروف المتكرر — يصلك تذكير قبل موعده بثلاثة أيام" };
}

export async function updateRecurring(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("accounts", "EDIT");
  const id = String(fd.get("id") ?? "");
  const v = await validateRec(fd);
  if ("error" in v) return { error: v.error };
  const res = await db.recurringExpense.updateMany({ where: { id }, data: v.data });
  if (!res.count) return { error: "المصروف المتكرر غير موجود" };
  refresh();
  return { success: "تم حفظ التعديلات" };
}

export async function toggleRecurring(fd: FormData) {
  await requireSection("accounts", "EDIT");
  const r = await db.recurringExpense.findUnique({ where: { id: String(fd.get("id") ?? "") }, select: { id: true, active: true } });
  if (!r) return;
  await db.recurringExpense.update({ where: { id: r.id }, data: { active: !r.active } });
  refresh();
}

export async function deleteRecurring(fd: FormData) {
  await requireSection("accounts", "MANAGE");
  await db.recurringExpense.deleteMany({ where: { id: String(fd.get("id") ?? "") } });
  refresh();
}

/** تسجيل دورة المصروف المتكرر (بالمبلغ المسجل أو مبلغ مختلف) ثم نقل الموعد للدورة التالية، أو تخطيها */
export async function recordRecurring(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const skip = fd.get("skip") === "1";
  const r = await db.recurringExpense.findUnique({ where: { id: String(fd.get("id") ?? "") } });
  if (!r || !r.active) return { error: "المصروف المتكرر غير موجود أو موقوف" };
  const raw = String(fd.get("amount") ?? "").replace(/[,\s]/g, "");
  if (!skip && raw && !moneyRe.test(raw)) return { error: "المبلغ يجب أن يكون رقماً" };
  const amount = !skip && raw ? Number(raw) : Number(r.amount);
  if (amount <= 0) return { error: "المبلغ يجب أن يكون أكبر من صفر" };
  const today = riyadhToday();
  const ref = String(fd.get("invoiceRef") ?? "").trim().slice(0, 100) || null;
  const next = addMonths(r.nextDue, r.everyMonths);
  const on = await openDate(r.nextDue <= today ? r.nextDue : today); // دورة داخل فترة مقفلة تُسجَّل في أول يوم مفتوح
  // الحجز المتفائل على الموعد الحالي يمنع تسجيل الدورة مرتين
  const done = await db.$transaction(async (tx) => {
    const claim = await tx.recurringExpense.updateMany({ where: { id: r.id, nextDue: r.nextDue, active: true }, data: { nextDue: next } });
    if (claim.count !== 1) return false;
    if (!skip) {
      const sameAmount = Math.abs(amount - Number(r.amount)) < 0.005;
      await tx.expense.create({
        data: {
          date: on.date, category: r.category, description: r.title, payee: r.payee, supplierId: r.supplierId,
          amount, vatAmount: sameAmount ? r.vatAmount : 0, supplierVat: sameAmount ? r.supplierVat : null, invoiceRef: ref,
          method: r.method, notes: r.notes, recurringId: r.id, costCenterId: r.costCenterId, createdById: user.id,
        },
      });
    }
    return true;
  });
  if (!done) return { error: "سُجّلت هذه الدورة للتو — حدّث الصفحة" };
  refresh();
  const { formatDate } = await import("@/lib/format");
  return { success: `${skip ? "تم تخطي الدورة" : "سُجّل المصروف"} — الموعد القادم ${formatDate(next)}${!skip && Math.abs(amount - Number(r.amount)) >= 0.005 && Number(r.vatAmount) > 0 ? "\nتغيّر المبلغ فلم تُنسخ ضريبة المدخلات — أضفها من صفحة المصروف إن وُجدت فاتورة ضريبية" : ""}` };
}

// موازنة المشتريات الشهرية لكل قسم إداري
export async function saveDeptBudgetAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("accounts", "MANAGE");
  const { saveDeptBudgets } = await import("@/lib/dept-budget");
  const sections = new Map((await db.orgSection.findMany({ select: { id: true, name: true } })).map((s) => [s.id, s.name]));
  const lines: { sectionId: string; monthly: number }[] = [];
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith("d:") || typeof v !== "string") continue;
    const id = k.slice(2), raw = v.replace(/[,\s]/g, "");
    if (!raw || !sections.has(id)) continue;
    if (!moneyRe.test(raw)) return { error: `موازنة «${sections.get(id)}» يجب أن تكون رقماً` };
    if (Number(raw) > 0) lines.push({ sectionId: id, monthly: Number(raw) });
  }
  await saveDeptBudgets(lines);
  revalidatePath("/accounts/expenses/budget");
  return { success: lines.length ? `حُفظت موازنة مشتريات ${lines.length} قسم` : "أُزيلت موازنات الأقسام" };
}
