"use server";

// الالتزامات النظامية للشركة: حفظ بند (ثابت أو إضافي) — والسجل التجاري يُحفظ في بيانات الشركة نفسها
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { STANDARD } from "@/lib/compliance";
import { db } from "@/lib/db";
import { type FormState, firstError } from "@/lib/forms";
import { optDate, text } from "@/lib/pr-form";

const schema = z.object({
  companyId: z.string().min(1),
  key: z.string().min(1),
  title: text(120),
  number: text(60),
  issueDate: optDate,
  expiryDate: optDate,
  notApplicable: z.string().optional().transform((v) => v === "on" || v === "1"),
  notes: text(1000),
});

const back = (companyId: string) => {
  revalidatePath(`/clients/companies/${companyId}`);
  revalidatePath("/clients/compliance");
  revalidatePath("/clients/alerts");
};

export async function saveCompliance(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients", "EDIT");
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const { companyId, key, number, issueDate, expiryDate, notApplicable, notes } = p.data;
  if (issueDate && expiryDate && expiryDate < issueDate) return { error: "تاريخ الانتهاء قبل تاريخ الإصدار" };
  const company = await db.company.findUnique({ where: { id: companyId }, select: { id: true } });
  if (!company) return { error: "الشركة غير موجودة" };

  if (key === "CR") {
    await db.company.update({ where: { id: companyId }, data: { crNumber: number, crExpiry: expiryDate } });
    back(companyId);
    return { success: "تم تحديث بيانات السجل التجاري" };
  }
  const data = { number, issueDate, expiryDate, notApplicable, notes, updatedById: user.id };
  const std = STANDARD.find((s) => s.kind === key);
  if (std) {
    const existing = await db.companyCompliance.findFirst({ where: { companyId, kind: std.kind } });
    if (existing) await db.companyCompliance.update({ where: { id: existing.id }, data });
    else await db.companyCompliance.create({ data: { ...data, companyId, kind: std.kind, title: std.title } });
  } else {
    const title = p.data.title;
    if (!title || title.length < 2) return { error: "يرجى كتابة اسم البند" };
    if (STANDARD.some((s) => s.title === title)) return { error: "هذا البند موجود ضمن البنود الأساسية" };
    const dup = await db.companyCompliance.findFirst({ where: { companyId, title, NOT: key === "NEW" ? undefined : { id: key } }, select: { id: true } });
    if (dup) return { error: "يوجد بند بالاسم نفسه لهذه الشركة" };
    if (key === "NEW") await db.companyCompliance.create({ data: { ...data, companyId, kind: "OTHER", title } });
    else {
      const r = await db.companyCompliance.findFirst({ where: { id: key, companyId } });
      if (!r) return { error: "البند غير موجود" };
      await db.companyCompliance.update({ where: { id: key }, data: { ...data, title } });
    }
  }
  back(companyId);
  return { success: key === "NEW" ? "تمت إضافة البند" : "تم حفظ البند" };
}

export async function deleteCompliance(fd: FormData) {
  await requireSection("clients", "MANAGE");
  const r = await db.companyCompliance.findUnique({ where: { id: String(fd.get("id")) } });
  if (!r) return;
  await db.companyCompliance.delete({ where: { id: r.id } });
  back(r.companyId);
}
