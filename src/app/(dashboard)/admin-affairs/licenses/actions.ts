"use server";

import type { OrgItemType, PaymentMethod } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, requireSection, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { countText } from "@/lib/hr";
import { notify, sectionUsers } from "@/lib/notifications";
import { ORG_BASICS, ORG_EXPENSE_CATEGORY, ORG_TYPE_LABELS, orgItemNumber } from "@/lib/org-items";
import { lockError } from "@/lib/period-lock";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { parseDateKey, riyadhToday } from "@/lib/time";

const SECTION = "admin-affairs";
const BASE = "/admin-affairs/licenses";
const refresh = (id?: string) => {
  revalidatePath(BASE);
  if (id) revalidatePath(`${BASE}/${id}`);
  revalidatePath("/me");
  revalidatePath("/accounts/expenses");
};
const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max) || null;
const dayOf = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? ""); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? parseDateKey(v) : null; };
const intOf = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").trim(); if (v === "") return null; const n = Number(v); return Number.isInteger(n) && n >= 0 ? n : NaN; };
const moneyOf = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").trim(); if (v === "") return null; return /^\d+(\.\d{1,2})?$/.test(v) ? Number(v) : NaN; };

// يعدّل البند موظفو الشؤون الإدارية (تعديل)، ويجدّده أو يرفع نسخته مسؤوله أيضاً
async function editable(id: string, ownerToo: boolean) {
  const user = await requireUser();
  const item = await db.orgItem.findUnique({ where: { id } });
  if (!item) return { user, item: null, ok: false };
  const ok = can(user, SECTION, "EDIT") || (ownerToo && item.ownerId === user.id);
  return { user, item, ok };
}

async function itemData(fd: FormData) {
  const type = String(fd.get("type") ?? "") as OrgItemType;
  if (!ORG_TYPE_LABELS[type]) return { error: "اختر النوع" };
  const title = str(fd, "title", 120);
  if (!title || title.length < 2) return { error: "اكتب اسم الرخصة أو الاشتراك" };
  const cost = moneyOf(fd, "cost");
  if (Number.isNaN(cost)) return { error: "التكلفة غير صحيحة" };
  const everyMonths = intOf(fd, "everyMonths"), seats = intOf(fd, "seats"), seatsUsed = intOf(fd, "seatsUsed"), remindDays = intOf(fd, "remindDays");
  if ([everyMonths, seats, seatsUsed, remindDays].some((n) => Number.isNaN(n))) return { error: "الدورة والمقاعد ومهلة التذكير أرقام صحيحة" };
  if (everyMonths !== null && (everyMonths < 1 || everyMonths > 120)) return { error: "دورة التجديد من شهر إلى 120 شهراً" };
  if (remindDays !== null && (remindDays < 7 || remindDays > 180)) return { error: "مهلة التذكير من 7 إلى 180 يوماً" };
  const startDate = dayOf(fd, "startDate"), expiryDate = dayOf(fd, "expiryDate");
  if (startDate && expiryDate && expiryDate <= startDate) return { error: "تاريخ الانتهاء بعد تاريخ البداية" };
  const website = str(fd, "website", 200);
  if (website && !/^https:\/\/[^\s]+$/i.test(website)) return { error: "الرابط يبدأ بـ https://" };
  const ownerId = str(fd, "ownerId", 40);
  if (ownerId && !(await db.user.findFirst({ where: { id: ownerId, active: true }, select: { id: true } }))) return { error: "المسؤول غير موجود" };
  return {
    data: {
      type, title, provider: str(fd, "provider", 100), reference: str(fd, "reference", 80), website, startDate, expiryDate,
      cost, everyMonths, autoRenew: fd.get("autoRenew") === "on", seats, seatsUsed, remindDays: remindDays ?? 30, ownerId, notes: str(fd, "notes", 1000),
    },
  };
}

export async function createOrgItem(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection(SECTION, "EDIT");
  const v = await itemData(fd);
  if ("error" in v) return { error: v.error };
  const item = await db.orgItem.create({ data: { ...v.data, createdById: user.id } });
  if (item.ownerId && item.ownerId !== user.id)
    await notify({ to: [item.ownerId], actorId: user.id, kind: "CUSTODY", href: `${BASE}/${item.id}`, title: `أصبحت مسؤولاً عن متابعة «${item.title}»` });
  refresh();
  redirect(`${BASE}/${item.id}`);
}

export async function updateOrgItem(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection(SECTION, "EDIT");
  const id = String(fd.get("id"));
  const cur = await db.orgItem.findUnique({ where: { id }, select: { id: true, ownerId: true } });
  if (!cur) return { error: "البند غير موجود" };
  const v = await itemData(fd);
  if ("error" in v) return { error: v.error };
  const item = await db.orgItem.update({ where: { id }, data: v.data });
  if (item.ownerId && item.ownerId !== cur.ownerId && item.ownerId !== user.id)
    await notify({ to: [item.ownerId], actorId: user.id, kind: "CUSTODY", href: `${BASE}/${item.id}`, title: `أصبحت مسؤولاً عن متابعة «${item.title}»` });
  refresh(id);
  return { success: "تم الحفظ" };
}

// إضافة البنود الأساسية الناقصة (بلا تواريخ) ليكملها المسؤول
export async function addBasics(_p: FormState, _fd: FormData): Promise<FormState> {
  const user = await requireSection(SECTION, "EDIT");
  const have = new Set((await db.orgItem.findMany({ select: { title: true } })).map((i) => i.title));
  const missing = ORG_BASICS.filter((b) => !have.has(b.title));
  if (!missing.length) return { success: "كل البنود الأساسية مضافة من قبل" };
  await db.orgItem.createMany({ data: missing.map((b) => ({ type: b.type, title: b.title, provider: b.provider || null, everyMonths: b.everyMonths, createdById: user.id })) });
  refresh();
  return { success: `أُضيف ${countText(missing.length, ["بند واحد", "بندان", "بنود", "بنداً"])} — أكمل تواريخها` };
}

export async function renewOrgItem(_p: FormState, fd: FormData): Promise<FormState> {
  const { user, item, ok } = await editable(String(fd.get("id")), true);
  if (!item || !ok) return { error: "غير مصرح" };
  if (item.status === "CANCELLED") return { error: "البند ملغى — أعد تفعيله أولاً" };
  const newExpiry = dayOf(fd, "newExpiry");
  if (!newExpiry) return { error: "حدد تاريخ الانتهاء الجديد" };
  const today = riyadhToday();
  if (newExpiry <= today) return { error: "تاريخ الانتهاء الجديد يكون بعد اليوم" };
  if (item.expiryDate && newExpiry <= item.expiryDate) return { error: "تاريخ الانتهاء الجديد بعد الحالي" };
  const cost = moneyOf(fd, "cost");
  if (Number.isNaN(cost)) return { error: "التكلفة غير صحيحة" };
  const asExpense = fd.get("asExpense") === "on";
  let method: PaymentMethod = "BANK_TRANSFER";
  if (asExpense) {
    if (!can(user, "accounts", "EDIT")) return { error: "تسجيل المصروف يحتاج صلاحية التعديل في الحسابات" };
    if (!cost || cost <= 0) return { error: "اكتب التكلفة لتسجيلها مصروفاً" };
    method = String(fd.get("method") ?? "BANK_TRANSFER") as PaymentMethod;
    if (!["BANK_TRANSFER", "CASH", "CARD", "CHEQUE", "OTHER"].includes(method)) return { error: "طريقة الدفع غير صحيحة" };
    const locked = await lockError(today);
    if (locked) return { error: locked };
  }
  const notes = str(fd, "notes", 300);
  await db.$transaction(async (tx) => {
    const exp = asExpense && cost
      ? await tx.expense.create({
          data: {
            date: today, category: ORG_EXPENSE_CATEGORY[item.type], description: `تجديد ${item.title} (${orgItemNumber(item.number)})`,
            payee: item.provider, amount: cost, method, notes, createdById: user.id,
          },
        })
      : null;
    await tx.orgItemRenewal.create({ data: { itemId: item.id, prevExpiry: item.expiryDate, newExpiry, cost, expenseId: exp?.id ?? null, notes, createdById: user.id } });
    await tx.orgItem.update({ where: { id: item.id }, data: { expiryDate: newExpiry, startDate: item.expiryDate && item.expiryDate >= today ? item.expiryDate : today, ...(cost !== null ? { cost } : {}) } });
  });
  // إبلاغ الشؤون الإدارية إن جدّده المسؤول من خارجها
  if (!can(user, SECTION, "EDIT")) {
    const staff = (await sectionUsers(SECTION, "EDIT")).filter((u) => u !== user.id);
    if (staff.length) await notify({ to: staff, actorId: user.id, kind: "CUSTODY", href: `${BASE}/${item.id}`, title: `تم تجديد «${item.title}»` });
  }
  refresh(item.id);
  return { success: asExpense ? "تم التجديد وسُجّل المصروف" : "تم التجديد" };
}

export async function setOrgItemStatus(_p: FormState, fd: FormData): Promise<FormState> {
  await requireSection(SECTION, "EDIT");
  const id = String(fd.get("id"));
  const cancel = fd.get("op") === "cancel";
  const reason = str(fd, "reason", 300);
  if (cancel && !reason) return { error: "اكتب سبب الإلغاء" };
  await db.orgItem.update({ where: { id }, data: cancel ? { status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason } : { status: "ACTIVE", cancelledAt: null, cancelReason: null } });
  refresh(id);
  return { success: cancel ? "أُلغي البند ولن يُذكَّر به" : "أُعيد تفعيله" };
}

export async function deleteOrgItem(fd: FormData) {
  await requireSection(SECTION, "MANAGE");
  const item = await db.orgItem.findUnique({ where: { id: String(fd.get("id")) }, select: { id: true, documents: { select: { storageKey: true } }, renewals: { where: { expenseId: { not: null } }, select: { id: true } } } });
  if (!item || item.renewals.length) return; // ما له مصروف مسجّل يُلغى ولا يُحذف
  await db.orgItem.delete({ where: { id: item.id } });
  for (const d of item.documents) await deleteStoredFile(d.storageKey).catch(() => {});
  refresh();
  redirect(BASE);
}

export async function uploadOrgDoc(_p: FormState, fd: FormData): Promise<FormState> {
  const { user, item, ok } = await editable(String(fd.get("id")), true);
  if (!item || !ok) return { error: "غير مصرح" };
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "اختر الملف" };
  if (file.size > MAX_FILE_BYTES) return { error: "حجم الملف يتجاوز 10 ميجابايت" };
  const buf = Buffer.from(await file.arrayBuffer());
  const t = detectType(buf);
  if (!t) return { error: "الملف يجب أن يكون PDF أو صورة" };
  const key = await saveFile(buf, t.ext);
  try {
    await db.document.create({ data: { type: "OTHER", fileName: file.name.slice(0, 200) || `copy.${t.ext}`, mimeType: t.mime, size: buf.length, storageKey: key, uploadedById: user.id, orgItemId: item.id } });
  } catch (e) {
    await deleteStoredFile(key).catch(() => {});
    throw e;
  }
  refresh(item.id);
  return { success: "رُفع الملف" };
}

export async function deleteOrgDoc(fd: FormData) {
  await requireSection(SECTION, "EDIT");
  const d = await db.document.findUnique({ where: { id: String(fd.get("docId")) }, select: { id: true, orgItemId: true, storageKey: true } });
  if (!d?.orgItemId) return;
  await db.document.delete({ where: { id: d.id } });
  await deleteStoredFile(d.storageKey).catch(() => {});
  refresh(d.orgItemId);
}
