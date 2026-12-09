"use server";

// المفوّضون عن العميل وفروع الشركات
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError } from "@/lib/forms";
import { num, optDate, optEmail, optId, text } from "@/lib/pr-form";

const check = z.string().optional().transform((v) => v === "on");
const repSchema = z.object({
  clientId: z.string().min(1),
  companyId: optId,
  name: z.string({ message: "يرجى كتابة الاسم" }).trim().min(2, "يرجى كتابة الاسم").max(150),
  role: text(80), nationalId: text(20), phone: text(30), email: optEmail, scope: text(500), notes: text(1000),
  canSign: check, primary: check, authExpiry: optDate,
});

export async function saveRep(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("clients", "EDIT");
  const p = repSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const d = p.data;
  if (d.companyId && !(await db.company.findFirst({ where: { id: d.companyId, clientId: d.clientId }, select: { id: true } }))) return { error: "الشركة لا تتبع هذا العميل" };
  const id = String(fd.get("id") ?? "");
  if (id && !(await db.clientRepresentative.findFirst({ where: { id, clientId: d.clientId }, select: { id: true } }))) return { error: "المفوّض غير موجود" };
  await db.$transaction(async (tx) => {
    // جهة اتصال رئيسية واحدة لكل عميل
    if (d.primary) await tx.clientRepresentative.updateMany({ where: { clientId: d.clientId, primary: true, NOT: id ? { id } : undefined }, data: { primary: false } });
    if (id) await tx.clientRepresentative.update({ where: { id }, data: d });
    else await tx.clientRepresentative.create({ data: d });
  });
  revalidatePath(`/clients/directory/${d.clientId}`);
  if (d.companyId) revalidatePath(`/clients/companies/${d.companyId}`);
  return { success: id ? "تم حفظ بيانات المفوّض" : "تمت إضافة المفوّض" };
}

export async function deleteRep(fd: FormData) {
  await requireSection("clients", "EDIT");
  const r = await db.clientRepresentative.findUnique({ where: { id: String(fd.get("id")) } });
  if (!r) return;
  await db.clientRepresentative.delete({ where: { id: r.id } });
  revalidatePath(`/clients/directory/${r.clientId}`);
}

const branchSchema = z.object({
  companyId: z.string().min(1),
  name: z.string({ message: "يرجى كتابة اسم الفرع" }).trim().min(2, "يرجى كتابة اسم الفرع").max(150),
  crNumber: text(20), city: text(60), address: text(200), managerName: text(100), phone: text(30), notes: text(1000),
  crExpiry: optDate, licenseExpiry: optDate, workersCount: num("عدد العمال غير صحيح", 100000, true),
});

export async function saveBranch(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("clients", "EDIT");
  const p = branchSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const id = String(fd.get("id") ?? "");
  if (id) {
    const b = await db.companyBranch.findFirst({ where: { id, companyId: p.data.companyId }, select: { id: true } });
    if (!b) return { error: "الفرع غير موجود" };
    await db.companyBranch.update({ where: { id }, data: p.data });
  } else await db.companyBranch.create({ data: p.data });
  revalidatePath(`/clients/companies/${p.data.companyId}`);
  return { success: id ? "تم حفظ الفرع" : "تمت إضافة الفرع" };
}

export async function deleteBranch(fd: FormData) {
  await requireSection("clients", "MANAGE");
  const b = await db.companyBranch.findUnique({ where: { id: String(fd.get("id")) } });
  if (!b) return;
  await db.companyBranch.delete({ where: { id: b.id } });
  revalidatePath(`/clients/companies/${b.companyId}`);
}
