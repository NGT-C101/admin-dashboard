"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { deleteStoredFile, detectType, saveFile } from "@/lib/storage";

// حفظ التوقيع المرسوم (PNG من لوحة الرسم). التوقيع القديم لا يُحذف إن استُخدم في توقيعات سابقة.
export async function saveMySignature(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const data = String(fd.get("image") ?? "");
  const m = data.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return { error: "يرجى رسم التوقيع أولاً" };
  const buf = Buffer.from(m[1], "base64");
  if (buf.length < 300) return { error: "التوقيع قصير جداً — ارسم توقيعك كاملاً" };
  if (buf.length > 400_000) return { error: "صورة التوقيع كبيرة جداً" };
  if (detectType(buf)?.mime !== "image/png") return { error: "صيغة التوقيع غير صحيحة" };
  const key = await saveFile(buf, "png");
  const old = await db.user.findUnique({ where: { id: user.id }, select: { signatureKey: true } });
  await db.user.update({ where: { id: user.id }, data: { signatureKey: key, signatureUpdatedAt: new Date() } });
  if (old?.signatureKey && !(await db.signature.count({ where: { imageKey: old.signatureKey } }))) await deleteStoredFile(old.signatureKey);
  await audit({ action: old?.signatureKey ? "UPDATE" : "CREATE", model: "User", recordId: user.id, note: old?.signatureKey ? "تحديث التوقيع الإلكتروني" : "رسم التوقيع الإلكتروني" });
  revalidatePath("/me");
  return { success: "تم حفظ توقيعك ✅ — ستستخدمه مع كلمة المرور لاعتماد الإقرارات" };
}
