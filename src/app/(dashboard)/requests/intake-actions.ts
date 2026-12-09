"use server";

// طلبات العملاء الإلكترونية: إنشاء رابط «اطلب خدمة» وإيقافه، والاعتذار عن طلب
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { newRequestToken } from "@/lib/intake";

const page = "/requests/intake";

export async function makeRequestLink(fd: FormData) {
  await requireSection("requests", "EDIT");
  const c = await db.client.findFirst({ where: { id: String(fd.get("clientId") ?? ""), archivedAt: null }, select: { id: true, requestToken: true } });
  if (!c) return;
  // «رابط جديد» يُبطل القديم (عند تسريبه مثلاً)
  if (!c.requestToken || fd.get("rotate") === "1") await db.client.update({ where: { id: c.id }, data: { requestToken: newRequestToken() } });
  revalidatePath(page);
  redirect(`${page}?client=${c.id}`);
}

export async function stopRequestLink(fd: FormData) {
  await requireSection("requests", "EDIT");
  await db.client.updateMany({ where: { id: String(fd.get("clientId") ?? "") }, data: { requestToken: null } });
  revalidatePath(page);
}

export async function rejectIntake(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const note = String(fd.get("note") ?? "").trim().slice(0, 500);
  if (note.length < 5) return { error: "يرجى كتابة سبب الاعتذار ليظهر للعميل" };
  const done = await db.txIntake.updateMany({
    where: { id: String(fd.get("id") ?? ""), status: "NEW" },
    data: { status: "REJECTED", note, handledByName: user.name, handledAt: new Date() },
  });
  if (!done.count) return { error: "الطلب غير موجود أو تمت معالجته" };
  revalidatePath(page);
  return { success: "تم تسجيل الاعتذار ويظهر للعميل في صفحة طلباته" };
}
