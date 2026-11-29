"use server";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { type FormState, firstError } from "@/lib/forms";
import { SESSION_COOKIE, encryptSession, sessionCookieOptions } from "@/lib/session";

const schema = z
  .object({
    current: z.string().min(1, "يرجى إدخال كلمة المرور الحالية"),
    next: z.string().min(10, "يجب ألا تقل كلمة المرور الجديدة عن 10 أحرف"),
    confirm: z.string(),
  })
  .refine((d) => d.next === d.confirm, { message: "كلمة المرور الجديدة وتأكيدها غير متطابقين" })
  .refine((d) => d.next !== d.current, { message: "يجب أن تختلف كلمة المرور الجديدة عن الحالية" });

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser({ allowPasswordChange: true });
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };

  const user = await db.user.findUnique({ where: { id: me.id } });
  if (!user || !(await bcrypt.compare(parsed.data.current, user.passwordHash))) {
    return { error: "كلمة المرور الحالية غير صحيحة" };
  }
  // تغيير كلمة المرور يُنهي جلسات الأجهزة الأخرى، ويبقى هذا الجهاز مسجّلاً
  const u = await db.user.update({
    where: { id: me.id },
    data: { passwordHash: await bcrypt.hash(parsed.data.next, 10), mustChangePassword: false, sessionVersion: { increment: 1 } },
    select: { sessionVersion: true },
  });
  await renewCookie(me.id, u.sessionVersion);
  if (me.mustChangePassword) redirect("/");
  return { success: "تم تغيير كلمة المرور ✅ — وتم تسجيل الخروج من أي جهاز آخر" };
}

async function renewCookie(userId: string, v: number) {
  const store = await cookies();
  store.set(SESSION_COOKIE, await encryptSession({ userId, v }), sessionCookieOptions);
}

// تسجيل الخروج من كل الأجهزة الأخرى (يبقى هذا الجهاز)
export async function logoutOtherDevices(): Promise<FormState> {
  const me = await requireUser({ allowPasswordChange: true });
  const u = await db.user.update({ where: { id: me.id }, data: { sessionVersion: { increment: 1 } }, select: { sessionVersion: true } });
  await renewCookie(me.id, u.sessionVersion);
  await audit({ action: "REVOKE", model: "User", recordId: me.id, note: "تسجيل الخروج من الأجهزة الأخرى" });
  return { success: "تم تسجيل الخروج من كل الأجهزة الأخرى ✅" };
}
