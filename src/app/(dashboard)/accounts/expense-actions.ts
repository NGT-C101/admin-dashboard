"use server";

// المصروفات: تسجيل وتعديل وحذف مع إيصال اختياري (PDF أو صورة)
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { lockError } from "@/lib/period-lock";
import { executeDeletion, expenseLabel, requestDeletion } from "@/lib/deletion";
import { type FormState, firstError, optionalText } from "@/lib/forms";
import { validVat } from "@/lib/invoices";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { parseDateKey, riyadhToday } from "@/lib/time";
import { txRefWhere } from "@/lib/tx-number";
import { centerForTransaction } from "@/lib/cost-centers";

const money = (label: string) => z.string().trim().regex(/^\d+(\.\d{1,2})?$/, `${label} يجب أن يكون رقماً (مثال: 1500 أو 1500.50)`);
const schema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "يرجى إدخال تاريخ المصروف"),
  category: z.string().trim().min(2, "يرجى اختيار فئة المصروف").max(60),
  description: z.string().trim().min(3, "يرجى كتابة وصف المصروف").max(300),
  payee: optionalText,
  supplierId: optionalText,
  amount: money("المبلغ"),
  vatAmount: optionalText.refine((v) => v === null || /^\d+(\.\d{1,2})?$/.test(v), "مبلغ الضريبة يجب أن يكون رقماً"),
  supplierVat: optionalText.refine((v) => v === null || validVat(v), "الرقم الضريبي للمورد: 15 رقماً يبدأ وينتهي بـ 3"),
  invoiceRef: optionalText,
  method: z.enum(["BANK_TRANSFER", "CASH", "CARD", "CHEQUE", "OTHER"]),
  transactionNo: optionalText,
  assetId: optionalText,
  costCenterId: optionalText,
  notes: optionalText,
});

async function readReceipt(fd: FormData) {
  const file = fd.get("receipt");
  if (!(file instanceof File) || file.size === 0) return { upload: null };
  if (file.size > MAX_FILE_BYTES) return { error: "حجم الإيصال يتجاوز 10 ميجابايت" };
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = detectType(buf);
  if (!kind) return { error: "الإيصال يجب أن يكون PDF أو صورة" };
  return { upload: { buf, name: file.name.slice(0, 200) || `receipt.${kind.ext}`, ext: kind.ext, mime: kind.mime } };
}

async function validate(fd: FormData) {
  const parsed = schema.safeParse(Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  const amount = Number(d.amount), vat = Number(d.vatAmount ?? 0);
  if (amount <= 0) return { error: "المبلغ يجب أن يكون أكبر من صفر" };
  if (vat > 0 && !d.supplierVat) return { error: "ضريبة المدخلات تتطلب الرقم الضريبي للمورد (من فاتورته الضريبية)" };
  if (vat > amount * 0.15 / 1.15 + 0.05) return { error: "مبلغ الضريبة أكبر من 15% من المبلغ قبل الضريبة" };
  const date = parseDateKey(d.date);
  if (date > riyadhToday()) return { error: "تاريخ المصروف لا يكون في المستقبل" };
  const locked = await lockError(date);
  if (locked) return { error: locked };
  let transactionId: string | null = null;
  if (d.transactionNo) {
    const w = txRefWhere(d.transactionNo);
    const tx = w ? await db.transaction.findFirst({ where: w, select: { id: true } }) : null;
    if (!tx) return { error: `المعاملة ${d.transactionNo} غير موجودة` };
    transactionId = tx.id;
  }
  if (d.assetId && !(await db.asset.findUnique({ where: { id: d.assetId }, select: { id: true } }))) return { error: "الأصل غير موجود" };
  if (d.supplierId && !(await db.supplier.findUnique({ where: { id: d.supplierId }, select: { id: true } }))) return { error: "المورد غير موجود" };
  if (d.costCenterId && !(await db.costCenter.findUnique({ where: { id: d.costCenterId }, select: { id: true } }))) return { error: "مركز التكلفة غير موجود" };
  // مصروف على معاملة بلا مركز: يُنسب لمركز الإدارة المنفّذة لخدمتها
  const costCenterId = d.costCenterId ?? (await centerForTransaction(transactionId));
  return {
    data: {
      date, category: d.category, description: d.description, payee: d.payee, supplierId: d.supplierId, amount, vatAmount: vat,
      supplierVat: d.supplierVat, invoiceRef: d.invoiceRef, method: d.method, transactionId, assetId: d.assetId, costCenterId, notes: d.notes,
    },
  };
}

function refresh(id?: string) {
  revalidatePath("/accounts/expenses");
  revalidatePath("/accounts/reports");
  if (id) revalidatePath(`/accounts/expenses/${id}`);
  revalidatePath("/admin-affairs/assets/[id]", "page");
}

export async function createExpense(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const v = await validate(fd);
  if ("error" in v) return { error: v.error };
  const r = await readReceipt(fd);
  if ("error" in r) return { error: r.error };
  const key = r.upload ? await saveFile(r.upload.buf, r.upload.ext) : null;
  try {
    await db.expense.create({
      data: {
        ...v.data, createdById: user.id,
        ...(r.upload && key ? { receipts: { create: { type: "OTHER", fileName: r.upload.name, mimeType: r.upload.mime, size: r.upload.buf.length, storageKey: key, uploadedById: user.id } } } : {}),
      },
    });
  } catch (e) {
    if (key) await deleteStoredFile(key).catch(() => {});
    throw e;
  }
  refresh();
  revalidatePath("/accounts/expenses/budget");
  const { categoryUsage } = await import("@/lib/budget");
  const d = v.data.date, u = await categoryUsage(v.data.category, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)));
  return { success: `تم تسجيل المصروف${u && u.pct >= 80 ? `\nتنبيه: فئة «${v.data.category}» بلغت ${u.pct}% من موازنة الشهر${u.pct > 100 ? " (تجاوزتها)" : ""}` : ""}` };
}

export async function updateExpense(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const id = String(fd.get("id"));
  const cur = await db.expense.findUnique({ where: { id }, select: { id: true, date: true, pettySpend: { select: { id: true } }, bill: { select: { id: true } } } });
  if (!cur) return { error: "المصروف غير موجود" };
  if (cur.pettySpend) return { error: "هذا المصروف من العهدة النقدية — يُعدَّل بالتراجع عن اعتماده من صفحة العهدة" };
  if (cur.bill) return { error: "هذا المصروف من فاتورة مورد آجلة — يُصحَّح بإلغاء الفاتورة وإعادة تسجيلها" };
  const locked = await lockError(cur.date);
  if (locked) return { error: locked };
  const v = await validate(fd);
  if ("error" in v) return { error: v.error };
  const r = await readReceipt(fd);
  if ("error" in r) return { error: r.error };
  const key = r.upload ? await saveFile(r.upload.buf, r.upload.ext) : null;
  try {
    await db.expense.update({
      where: { id },
      data: {
        ...v.data,
        ...(r.upload && key ? { receipts: { create: { type: "OTHER", fileName: r.upload.name, mimeType: r.upload.mime, size: r.upload.buf.length, storageKey: key, uploadedById: user.id } } } : {}),
      },
    });
  } catch (e) {
    if (key) await deleteStoredFile(key).catch(() => {});
    throw e;
  }
  refresh(id);
  return { success: "تم حفظ التعديلات" };
}

export async function deleteExpense(fd: FormData) {
  const user = await requireSection("accounts", "MANAGE");
  const e = await db.expense.findUnique({ where: { id: String(fd.get("id")) }, include: { pettySpend: { select: { id: true } }, bill: { select: { id: true } } } });
  if (!e || e.pettySpend || e.bill || (await lockError(e.date))) return; // مصروف العهدة يُلغى من صفحة العهدة // مصروف داخل فترة مقفلة لا يُحذف
  // موافقة شخص ثانٍ قبل الحذف (إلا لو لا يوجد غيرك بصلاحية الإدارة الكاملة)
  const r = await requestDeletion(user, { kind: "expense", recordId: e.id, label: await expenseLabel(e.id), href: `/accounts/expenses/${e.id}`, perm: "accounts:MANAGE" });
  if (r !== "direct") { refresh(e.id); return; }
  await executeDeletion("expense", e.id);
  refresh();
  redirect("/accounts/expenses");
}

export async function deleteExpenseReceipt(fd: FormData) {
  await requireSection("accounts", "EDIT");
  const doc = await db.document.findUnique({ where: { id: String(fd.get("docId")) }, select: { id: true, expenseId: true, storageKey: true } });
  if (!doc?.expenseId) return;
  await db.document.delete({ where: { id: doc.id } });
  await deleteStoredFile(doc.storageKey).catch(() => {});
  refresh(doc.expenseId);
}
