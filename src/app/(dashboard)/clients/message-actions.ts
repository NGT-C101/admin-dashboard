"use server";

// قوالب رسائل العملاء
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError } from "@/lib/forms";
import { text } from "@/lib/pr-form";

const schema = z.object({
  title: z.string({ message: "يرجى كتابة عنوان القالب" }).trim().min(2, "يرجى كتابة عنوان القالب").max(120),
  category: text(40),
  body: z.string({ message: "يرجى كتابة نص الرسالة" }).trim().min(5, "نص الرسالة قصير جداً").max(2000, "نص الرسالة طويل جداً"),
});

export async function saveTemplate(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients", "EDIT");
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const id = String(fd.get("id") ?? "");
  if (id) {
    if (!(await db.messageTemplate.findUnique({ where: { id }, select: { id: true } }))) return { error: "القالب غير موجود" };
    await db.messageTemplate.update({ where: { id }, data: p.data });
  } else await db.messageTemplate.create({ data: { ...p.data, createdById: user.id } });
  revalidatePath("/clients/messages");
  if (id) redirect("/clients/messages");
  return { success: "تمت إضافة القالب" };
}

export async function toggleTemplate(fd: FormData) {
  await requireSection("clients", "MANAGE");
  const t = await db.messageTemplate.findUnique({ where: { id: String(fd.get("id")) } });
  if (!t) return;
  await db.messageTemplate.update({ where: { id: t.id }, data: { active: !t.active } });
  revalidatePath("/clients/messages");
}

export async function deleteTemplate(fd: FormData) {
  await requireSection("clients", "MANAGE");
  await db.messageTemplate.deleteMany({ where: { id: String(fd.get("id")) } });
  revalidatePath("/clients/messages");
}
