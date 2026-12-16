"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { requireAdmin, requireUser } from "@/lib/auth";
import { parseSectionPerms, raiseToSectionPerms } from "@/lib/section-perms";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { type FormState, firstError, optionalText, uniqueError } from "@/lib/forms";
import { canManageOrg, isOrgArt, isOrgIcon } from "@/lib/org";

async function guard() {
  const user = await requireUser();
  if (!canManageOrg(user)) throw new Error("غير مصرح");
  return user;
}
function refresh() {
  revalidatePath("/org", "layout");
}

const sectionSchema = z.object({
  id: optionalText,
  name: z.string().trim().min(2, "اسم القسم قصير جداً").max(60, "اسم القسم أطول من المسموح"),
  description: optionalText.refine((v) => !v || v.length <= 160, { message: "الوصف أطول من المسموح (160 حرفاً)" }),
  icon: z.string().transform((v) => (isOrgIcon(v) ? v : "building")),
  art: z.string().transform((v) => (isOrgArt(v) ? v : "admin-affairs")),
  order: z.coerce.number().int().min(0).max(999).default(0),
  managerId: optionalText,
});

export async function saveOrgSection(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await guard();
  const p = sectionSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: firstError(p.error) };
  const { id, ...data } = p.data;
  try {
    if (id) {
      const old = await db.orgSection.findUnique({ where: { id }, select: { name: true } });
      if (!old) return { error: "القسم غير موجود" };
      await db.$transaction(async (tx) => {
        await tx.orgSection.update({ where: { id }, data });
        // اسم القسم هو خانة «الإدارة» في ملفات الموظفين: نغيّره عندهم أيضاً
        if (old.name !== data.name) await tx.employee.updateMany({ where: { orgDepartment: old.name }, data: { orgDepartment: data.name } });
      });
    } else {
      await db.orgSection.create({ data });
    }
  } catch (e) {
    return { error: uniqueError(e, { name: "اسم القسم" }) ?? "حدث خطأ، يرجى المحاولة مرة أخرى" };
  }
  await audit({ action: id ? "تعديل قسم إداري" : "إضافة قسم إداري", userId: user.id, userName: user.name, model: "OrgSection", note: data.name });
  refresh();
  return { success: id ? "تم حفظ القسم" : "تمت إضافة القسم" };
}

export async function deleteOrgSection(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await guard();
  const id = String(formData.get("id") ?? "");
  const s = await db.orgSection.findUnique({ where: { id }, select: { name: true } });
  if (!s) return { error: "القسم غير موجود" };
  const n = await db.employee.count({ where: { orgDepartment: s.name, status: { not: "TERMINATED" } } });
  if (n > 0) return { error: `لا يمكن حذف القسم وفيه ${n} موظف — انقلهم لقسم آخر أولاً` };
  await db.orgSection.delete({ where: { id } });
  await audit({ action: "حذف قسم إداري", userId: user.id, userName: user.name, model: "OrgSection", note: s.name });
  refresh();
  return { success: "تم حذف القسم" };
}

const unitSchema = z.object({
  id: optionalText,
  sectionId: z.string().min(1),
  name: z.string().trim().min(2, "اسم الإدارة قصير جداً").max(60, "اسم الإدارة أطول من المسموح"),
  order: z.coerce.number().int().min(0).max(999).default(0),
  managerId: optionalText,
});

export async function saveOrgUnit(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await guard();
  const p = unitSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: firstError(p.error) };
  const { id, ...data } = p.data;
  try {
    if (id) await db.orgUnit.update({ where: { id }, data: { name: data.name, order: data.order, managerId: data.managerId } });
    else await db.orgUnit.create({ data });
  } catch (e) {
    return { error: uniqueError(e, { name: "اسم الإدارة في هذا القسم" }) ?? "حدث خطأ، يرجى المحاولة مرة أخرى" };
  }
  await audit({ action: id ? "تعديل إدارة" : "إضافة إدارة", userId: user.id, userName: user.name, model: "OrgUnit", note: data.name });
  refresh();
  return { success: id ? "تم حفظ الإدارة" : "تمت إضافة الإدارة" };
}

export async function deleteOrgUnit(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await guard();
  const id = String(formData.get("id") ?? "");
  const u = await db.orgUnit.findUnique({ where: { id }, select: { name: true } });
  if (!u) return { error: "الإدارة غير موجودة" };
  // الموظفون يبقون في القسم نفسه بدون إدارة محددة
  await db.orgUnit.delete({ where: { id } });
  await audit({ action: "حذف إدارة", userId: user.id, userName: user.name, model: "OrgUnit", note: u.name });
  refresh();
  return { success: "تم حذف الإدارة" };
}

// صلاحيات القسم الافتراضية (لمدير النظام فقط) — وتطبيقها على الأعضاء الحاليين عند الطلب
export async function saveSectionPerms(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const sec = await db.orgSection.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!sec) return { error: "القسم غير موجود" };
  const perms = parseSectionPerms(formData);
  await db.orgSection.update({ where: { id }, data: { defaultPerms: Object.keys(perms).length ? perms : Prisma.DbNull } });
  let changed = 0, people = 0;
  if (formData.get("applyNow") === "on") {
    const members = await db.employee.findMany({ where: { status: { not: "TERMINATED" }, userId: { not: null }, orgUnit: { sectionId: id } }, select: { userId: true } });
    for (const m of members) {
      const c = await raiseToSectionPerms(m.userId!, perms);
      if (c) { changed += c; people++; }
    }
  }
  await audit({ action: "UPDATE", userId: user.id, userName: user.name, model: "OrgSection", recordId: id, note: `صلاحيات القسم الافتراضية${people ? ` — رُفعت صلاحيات ${people} موظف` : ""}` });
  revalidatePath(`/org/${id}`);
  return { success: formData.get("applyNow") === "on" ? `حُفظت صلاحيات القسم، ورُفعت صلاحيات ${people} موظف (${changed} صلاحية)` : "حُفظت صلاحيات القسم — تُطبَّق على من يُضاف إليه من الآن" };
}

// مهلة رد القسم على الطلبات الداخلية (أيام عمل) — فارغ = بلا مهلة
export async function saveHandoffDays(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!canManageOrg(user)) return { error: "غير مسموح" };
  const id = String(formData.get("id") ?? "");
  const raw = String(formData.get("handoffDays") ?? "").trim();
  const n = Number(raw);
  if (raw && (!Number.isInteger(n) || n < 1 || n > 30)) return { error: "المهلة من 1 إلى 30 يوم عمل" };
  const sec = await db.orgSection.findUnique({ where: { id }, select: { id: true } });
  if (!sec) return { error: "القسم غير موجود" };
  await db.orgSection.update({ where: { id }, data: { handoffDays: raw ? n : null } });
  revalidatePath(`/org/${id}`);
  return { success: raw ? `مهلة الرد: ${n} ${n <= 10 ? "أيام" : "يوماً"} عمل` : "أُلغيت المهلة" };
}
