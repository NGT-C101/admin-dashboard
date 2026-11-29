"use server";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit, clientIp } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { LOCK_AFTER, LOCK_MINUTES, ipBlocked, ipFailed, lockText } from "@/lib/login-guard";
import { SESSION_COOKIE, encryptSession, sessionCookieOptions } from "@/lib/session";

const schema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});

export type LoginState = { error?: string } | undefined;

// تجزئة وهمية لمقارنة كلمة المرور حتى لو البريد غير موجود (حتى لا يكشف زمن الرد وجود الحساب)
const DUMMY_HASH = "$2b$10$ArGUW2VxXv7kOPaMZXvWDOLrOaKNEOPSDDq3yQOnoKfBL8emXsOFS";
const WRONG = "البريد الإلكتروني أو كلمة المرور غير صحيحة";

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "يرجى إدخال بريد إلكتروني وكلمة مرور صحيحين" };
  const { email, password } = parsed.data;

  const ip = await clientIp();
  if (ipBlocked(ip)) return { error: "محاولات دخول خاطئة كثيرة من هذا الجهاز. يرجى المحاولة بعد ربع ساعة." };

  const user = await db.user.findUnique({ where: { email } });
  const now = new Date();
  if (user?.lockedUntil && user.lockedUntil > now) {
    await audit({ action: "LOGIN_FAILED", userId: user.id, userName: user.name, note: "محاولة أثناء القفل المؤقت" });
    return { error: `الحساب مقفل مؤقتاً بسبب محاولات دخول خاطئة متكررة. حاول مرة أخرى ${lockText(user.lockedUntil, now)}، أو تواصل مع مدير النظام لفك القفل.` };
  }

  const passOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !passOk || !user.active) {
    ipFailed(ip);
    if (!user) {
      await audit({ action: "LOGIN_FAILED", userId: null, userName: null, note: `بريد غير مسجّل: ${email}` });
      return { error: WRONG };
    }
    if (!user.active) {
      await audit({ action: "LOGIN_FAILED", userId: user.id, userName: user.name, note: "الحساب موقوف" });
      return { error: WRONG };
    }
    const u = await db.user.update({ where: { id: user.id }, data: { failedLogins: { increment: 1 } }, select: { failedLogins: true } });
    if (u.failedLogins >= LOCK_AFTER) {
      const until = new Date(now.getTime() + LOCK_MINUTES * 60_000);
      await db.user.update({ where: { id: user.id }, data: { lockedUntil: until, failedLogins: 0 } });
      await audit({ action: "LOCKED", userId: user.id, userName: user.name, model: "User", recordId: user.id, note: `${LOCK_AFTER} محاولات خاطئة متتالية — قفل ${LOCK_MINUTES} دقيقة` });
      return { error: `تم قفل الحساب مؤقتاً لمدة ${LOCK_MINUTES} دقيقة بسبب ${LOCK_AFTER} محاولات دخول خاطئة متتالية. يمكن لمدير النظام فك القفل.` };
    }
    await audit({ action: "LOGIN_FAILED", userId: user.id, userName: user.name, note: `كلمة مرور خاطئة (${u.failedLogins} من ${LOCK_AFTER})` });
    return { error: WRONG };
  }

  await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: now } });
  await audit({ action: "LOGIN", userId: user.id, userName: user.name });
  const store = await cookies();
  store.set(SESSION_COOKIE, await encryptSession({ userId: user.id, v: user.sessionVersion }), sessionCookieOptions);
  redirect("/");
}

export async function logout() {
  const me = await getCurrentUser();
  if (me) await audit({ action: "LOGOUT", userId: me.id, userName: me.name });
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect("/login");
}
