"use server";

// فواتير الموردين الآجلة: التسجيل (مع مصروفها بتاريخ الفاتورة)، السداد على دفعات، الإلغاء، والمرفقات
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSection } from "@/lib/auth";
import { billBalance, billNumber } from "@/lib/bills";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { validVat } from "@/lib/invoices";
import { lockError } from "@/lib/period-lock";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { parseDateKey, riyadhToday } from "@/lib/time";

const moneyRe = /^\d+(\.\d{1,2})?$/;
const METHODS = ["BANK_TRANSFER", "CASH", "CARD", "CHEQUE", "OTHER"] as const;
const str = (fd: FormData, k: string, max = 300) => String(fd.get(k) ?? "").trim().slice(0, max);
const money = (fd: FormData, k: string) => { const raw = str(fd, k, 20).replace(/[,\s]/g, ""); return moneyRe.test(raw) ? Number(raw) : NaN; };
const dateOf = (fd: FormData, k: string) => { const v = str(fd, k, 10); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? parseDateKey(v) : null; };
const cents = (v: unknown) => Math.round(Number(v ?? 0) * 100);

function refresh(id?: string) {
  revalidatePath("/accounts/bills");
  if (id) revalidatePath(`/accounts/bills/${id}`);
  revalidatePath("/accounts/expenses");
  revalidatePath("/accounts/cashflow");
}

async function readFile(fd: FormData) {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { upload: null };
  if (file.size > MAX_FILE_BYTES) return { error: "حجم الملف يتجاوز 10 ميجابايت" };
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = detectType(buf);
  if (!kind) return { error: "الملف يجب أن يكون PDF أو صورة" };
  return { upload: { buf, name: file.name.slice(0, 200) || `bill.${kind.ext}`, ext: kind.ext, mime: kind.mime } };
}

export async function createBill(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const supplier = await db.supplier.findUnique({ where: { id: str(fd, "supplierId", 40) }, select: { id: true, name: true, vatNumber: true } });
  if (!supplier) return { error: "يرجى اختيار المورد" };
  const supplierRef = str(fd, "supplierRef", 60);
  if (!supplierRef) return { error: "يرجى إدخال رقم فاتورة المورد" };
  const billDate = dateOf(fd, "billDate"), dueDate = dateOf(fd, "dueDate");
  if (!billDate) return { error: "يرجى إدخال تاريخ الفاتورة" };
  if (billDate > riyadhToday()) return { error: "تاريخ الفاتورة لا يكون في المستقبل" };
  if (!dueDate || dueDate < billDate) return { error: "تاريخ الاستحقاق يجب ألا يسبق تاريخ الفاتورة" };
  const locked = await lockError(billDate);
  if (locked) return { error: locked };
  const amount = money(fd, "amount");
  if (!(amount > 0)) return { error: "يرجى إدخال مبلغ الفاتورة بالأرقام (شامل الضريبة)" };
  const vatRaw = str(fd, "vatAmount", 20);
  const vat = vatRaw ? money(fd, "vatAmount") : 0;
  if (Number.isNaN(vat)) return { error: "مبلغ الضريبة يجب أن يكون رقماً" };
  const supplierVat = str(fd, "supplierVat", 20) || supplier.vatNumber || null;
  if (vat > 0 && (!supplierVat || !validVat(supplierVat))) return { error: "ضريبة المدخلات تتطلب الرقم الضريبي الصحيح للمورد (15 رقماً يبدأ وينتهي بـ 3)" };
  if (vat > amount * 0.15 / 1.15 + 0.05) return { error: "مبلغ الضريبة أكبر من 15% من المبلغ قبل الضريبة" };
  const category = str(fd, "category", 60), description = str(fd, "description");
  if (category.length < 2) return { error: "يرجى اختيار فئة المصروف" };
  if (description.length < 3) return { error: "يرجى كتابة وصف الفاتورة" };
  const ccId = str(fd, "costCenterId", 40) || null;
  if (ccId && !(await db.costCenter.findFirst({ where: { id: ccId, active: true }, select: { id: true } }))) return { error: "مركز التكلفة غير موجود" };
  const dup = await db.supplierBill.findFirst({ where: { supplierId: supplier.id, supplierRef: { equals: supplierRef, mode: "insensitive" }, status: "OPEN" }, select: { number: true } });
  if (dup) return { error: `فاتورة المورد رقم ${supplierRef} مسجّلة مسبقاً (${billNumber(dup.number)})` };

  // فاتورة طلب شراء مستلم: لا يُنشأ لها مصروف (المشتريات تُحسب من طلبها) ويُقيَّد طلبها على ذمم الموردين
  const purchaseId = str(fd, "purchaseId", 40) || null;
  if (purchaseId) {
    const p = await db.purchaseRequest.findUnique({ where: { id: purchaseId }, select: { status: true, supplierId: true, totalActual: true, bill: { select: { id: true } } } });
    if (!p || p.status !== "RECEIVED") return { error: "طلب الشراء غير مستلم" };
    if (p.bill) return { error: "لطلب الشراء فاتورة مورد مسجّلة" };
    if (p.supplierId && p.supplierId !== supplier.id) return { error: "المورد يختلف عن مورد طلب الشراء" };
    if (cents(p.totalActual) !== cents(amount)) return { error: `مبلغ الفاتورة يجب أن يساوي الإجمالي الفعلي لطلب الشراء (${Number(p.totalActual ?? 0).toFixed(2)} ر.س)` };
  }
  const f = await readFile(fd);
  if ("error" in f) return { error: f.error };
  const key = f.upload ? await saveFile(f.upload.buf, f.upload.ext) : null;
  let id: string;
  try {
    id = await db.$transaction(async (tx) => {
      const bill = await tx.supplierBill.create({
        data: {
          supplierId: supplier.id, supplierRef, billDate, dueDate, category, description, amount, vatAmount: vat, supplierVat, purchaseId, costCenterId: ccId,
          notes: str(fd, "notes") || null, createdById: user.id,
          ...(f.upload && key ? { documents: { create: { type: "OTHER", fileName: f.upload.name, mimeType: f.upload.mime, size: f.upload.buf.length, storageKey: key, uploadedById: user.id } } } : {}),
        },
        select: { id: true, number: true },
      });
      if (!purchaseId) {
        const e = await tx.expense.create({
          data: {
            date: billDate, category, description, supplierId: supplier.id, amount, vatAmount: vat, supplierVat, invoiceRef: supplierRef, method: "OTHER", costCenterId: ccId,
            notes: `فاتورة مورد آجلة ${billNumber(bill.number)} — تُسدَّد من صفحة الفاتورة`, createdById: user.id,
          },
          select: { id: true },
        });
        await tx.supplierBill.update({ where: { id: bill.id }, data: { expenseId: e.id } });
      }
      return bill.id;
    });
  } catch (e) {
    if (key) await deleteStoredFile(key).catch(() => {});
    throw e;
  }
  refresh();
  if (purchaseId) revalidatePath(`/admin-affairs/procurement/${purchaseId}`);
  redirect(`/accounts/bills/${id}`);
}

/** تعديل الاستحقاق والملاحظات (لا أثر محاسبي) */
export async function updateBillTerms(_p: FormState, fd: FormData): Promise<FormState> {
  await requireSection("accounts", "EDIT");
  const b = await db.supplierBill.findUnique({ where: { id: str(fd, "id", 40) }, select: { id: true, billDate: true, status: true } });
  if (!b || b.status !== "OPEN") return { error: "الفاتورة غير موجودة" };
  const dueDate = dateOf(fd, "dueDate");
  if (!dueDate || dueDate < b.billDate) return { error: "تاريخ الاستحقاق يجب ألا يسبق تاريخ الفاتورة" };
  await db.supplierBill.update({ where: { id: b.id }, data: { dueDate, notes: str(fd, "notes") || null } });
  refresh(b.id);
  return { success: "تم الحفظ" };
}

export async function addBillPayment(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const b = await db.supplierBill.findUnique({ where: { id: str(fd, "billId", 40) }, select: { id: true, number: true, status: true, amount: true, paid: true } });
  if (!b || b.status !== "OPEN") return { error: "الفاتورة غير موجودة أو ملغاة" };
  const amount = money(fd, "amount");
  if (!(amount > 0)) return { error: "يرجى إدخال مبلغ السداد" };
  const remaining = billBalance(b);
  if (cents(amount) > cents(remaining)) return { error: `المبلغ أكبر من المتبقي على الفاتورة (${remaining.toFixed(2)} ر.س)` };
  const paidOn = dateOf(fd, "paidOn");
  if (!paidOn) return { error: "يرجى إدخال تاريخ السداد" };
  if (paidOn > riyadhToday()) return { error: "تاريخ السداد لا يكون في المستقبل" };
  const locked = await lockError(paidOn);
  if (locked) return { error: locked };
  const m = str(fd, "method", 20);
  const method = (METHODS as readonly string[]).includes(m) ? (m as (typeof METHODS)[number]) : "BANK_TRANSFER";
  const ok = await db.$transaction(async (tx) => {
    // حجز ذري: لا يتجاوز المسدد مبلغ الفاتورة حتى مع طلبين متزامنين
    const r = await tx.supplierBill.updateMany({ where: { id: b.id, status: "OPEN", paid: { lte: (cents(b.amount) - cents(amount)) / 100 } }, data: { paid: { increment: amount } } });
    if (r.count !== 1) return false;
    await tx.supplierBillPayment.create({ data: { billId: b.id, amount, paidOn, method, reference: str(fd, "reference", 100) || null, note: str(fd, "note") || null, createdById: user.id } });
    return true;
  });
  if (!ok) return { error: "تغيّر رصيد الفاتورة — حدّث الصفحة وأعد المحاولة" };
  refresh(b.id);
  return { success: cents(amount) === cents(remaining) ? `سُددت ${billNumber(b.number)} بالكامل` : "سُجّلت الدفعة" };
}

export async function deleteBillPayment(fd: FormData) {
  await requireSection("accounts", "MANAGE");
  const p = await db.supplierBillPayment.findUnique({ where: { id: String(fd.get("id") ?? "") }, select: { id: true, billId: true, amount: true, paidOn: true } });
  if (!p || (await lockError(p.paidOn))) return; // داخل فترة مقفلة لا تُحذف
  await db.$transaction([
    db.supplierBillPayment.delete({ where: { id: p.id } }),
    db.supplierBill.update({ where: { id: p.billId }, data: { paid: { decrement: p.amount } } }),
  ]);
  refresh(p.billId);
}

export async function cancelBill(_p: FormState, fd: FormData): Promise<FormState> {
  await requireSection("accounts", "MANAGE");
  const b = await db.supplierBill.findUnique({ where: { id: str(fd, "id", 40) }, select: { id: true, status: true, billDate: true, expenseId: true, purchaseId: true, _count: { select: { payments: true } } } });
  if (!b || b.status !== "OPEN") return { error: "الفاتورة غير موجودة أو ملغاة" };
  if (b._count.payments) return { error: "على الفاتورة دفعات — احذفها أولاً" };
  const locked = await lockError(b.billDate);
  if (locked) return { error: `${locked} صحّح بإشعار دائن من المورد بتاريخ مفتوح.` };
  const reason = str(fd, "reason");
  if (reason.length < 3) return { error: "يرجى كتابة سبب الإلغاء" };
  await db.$transaction(async (tx) => {
    await tx.supplierBill.update({ where: { id: b.id }, data: { status: "CANCELLED", cancelReason: reason, expenseId: null, purchaseId: null } });
    if (b.expenseId) await tx.expense.delete({ where: { id: b.expenseId } });
  });
  refresh(b.id);
  if (b.purchaseId) revalidatePath(`/admin-affairs/procurement/${b.purchaseId}`);
  return { success: "أُلغيت الفاتورة وحُذف مصروفها" };
}

export async function attachBillFile(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const b = await db.supplierBill.findUnique({ where: { id: str(fd, "id", 40) }, select: { id: true } });
  if (!b) return { error: "الفاتورة غير موجودة" };
  const f = await readFile(fd);
  if ("error" in f) return { error: f.error };
  if (!f.upload) return { error: "يرجى اختيار الملف" };
  const key = await saveFile(f.upload.buf, f.upload.ext);
  try {
    await db.document.create({ data: { type: "OTHER", fileName: f.upload.name, mimeType: f.upload.mime, size: f.upload.buf.length, storageKey: key, uploadedById: user.id, supplierBillId: b.id } });
  } catch (e) {
    await deleteStoredFile(key).catch(() => {});
    throw e;
  }
  refresh(b.id);
  return { success: "أُرفق الملف" };
}
