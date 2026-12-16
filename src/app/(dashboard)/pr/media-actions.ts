"use server";

// سجل التغطية الإعلامية: ما نُشر عن الشركة في الصحافة والمنصات
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError } from "@/lib/forms";
import { notify, sectionUsers } from "@/lib/notifications";
import { savePrFiles } from "@/lib/pr-files";
import { date, num, optId, reqText, text, url } from "@/lib/pr-form";
import { deleteStoredFile } from "@/lib/storage";

const schema = z.object({
  date: date("يرجى إدخال تاريخ النشر"),
  outlet: reqText(2, 150, "يرجى كتابة اسم الوسيلة الإعلامية"),
  orgId: optId,
  clientId: optId,
  title: reqText(3, 300, "يرجى كتابة عنوان الخبر أو المادة"),
  url,
  kind: z.enum(["NEWS", "INTERVIEW", "ARTICLE", "SOCIAL", "TV", "RADIO", "OTHER"]),
  sentiment: z.enum(["POSITIVE", "NEUTRAL", "NEGATIVE"]),
  reach: num("عدد الوصول غير صحيح", 2_000_000_000, true),
  notes: text(2000),
});

export async function saveMention(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("pr", "EDIT");
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const id = String(fd.get("id") ?? "");
  const m = id
    ? await db.prMention.update({ where: { id }, data: p.data })
    : await db.prMention.create({ data: { ...p.data, createdById: user.id } });
  const err = await savePrFiles({ mentionId: m.id }, fd, user.id);
  // التغطية السلبية تُبلَّغ لمدير العلاقات العامة فوراً
  if (!id && m.sentiment === "NEGATIVE") {
    await notify({ to: await sectionUsers("pr", "MANAGE"), actorId: user.id, kind: "PR", href: `/pr/media?id=${m.id}`, title: `تغطية إعلامية سلبية في ${m.outlet}: ${m.title}`, body: m.notes ?? undefined });
  }
  revalidatePath("/pr/media");
  revalidatePath("/pr/overview");
  if (m.clientId) revalidatePath(`/clients/directory/${m.clientId}`);
  if (err) return { error: `حُفظت التغطية، لكن: ${err}` };
  return { success: id ? "تم حفظ التعديلات" : "تمت إضافة التغطية إلى السجل" };
}

export async function deleteMention(fd: FormData) {
  const user = await requireSection("pr", "EDIT");
  const m = await db.prMention.findUnique({ where: { id: String(fd.get("id")) }, include: { files: true } });
  if (!m || !(can(user, "pr", "MANAGE") || m.createdById === user.id)) return;
  await db.prMention.delete({ where: { id: m.id } });
  for (const f of m.files) await deleteStoredFile(f.storageKey);
  revalidatePath("/pr/media");
  revalidatePath("/pr/overview");
}
