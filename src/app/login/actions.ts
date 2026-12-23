"use server";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit, clientIp } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { LOCK_AFTER, LOCK_MINUTES, ipBlocked, ipFailed, lockText } from "@/lib/login-guard";
import { notify } from "@/lib/notifications";
import { alertAdmins } from "@/lib/security-alerts";
import { consumeRecovery, openSecret, verifyTotp } from "@/lib/security";
import { SESSION_COOKIE } from "@/lib/session";
import { startSession } from "@/lib/user-sessions";

const schema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
  code: z.string().trim().max(20).optional(),
});

// need2fa: كلمة المرور صحيحة والحساب يحتاج رمز التحقق — تعرض الصفحة خانة الرمز
export type LoginState = { error?: string; need2fa?: boolean } | undefined;

// تجزئة وهمية لمقارنة كلمة المرور حتى لو البريد غير موجود (حتى لا يكشف زمن الرد وجود الحساب)
const DUMMY_HASH = "$2b$10$ArGUW2VxXv7kOPaMZXvWDOLrOaKNEOPSDDq3yQOnoKfBL8emXsOFS";
const WRONG = "البريد الإلكتروني أو كلمة المرور غير صحيحة";

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "يرجى إدخال بريد إلكتروني وكلمة مرور صحيحين" };
  const { email, password, code } = parsed.data;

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
    if (ipFailed(ip)) await alertAdmins("device");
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
      await alertAdmins("account", user.id);
      return { error: `تم قفل الحساب مؤقتاً لمدة ${LOCK_MINUTES} دقيقة بسبب ${LOCK_AFTER} محاولات دخول خاطئة متتالية. يمكن لمدير النظام فك القفل.` };
    }
    await audit({ action: "LOGIN_FAILED", userId: user.id, userName: user.name, note: `كلمة مرور خاطئة (${u.failedLogins} من ${LOCK_AFTER})` });
    return { error: WRONG };
  }

  // الخطوة الثانية: رمز تطبيق المصادقة أو رمز احتياطي
  let viaRecovery = false;
  if (user.totpEnabledAt && user.totpSecret) {
    if (!code) return { need2fa: true };
    const secret = openSecret(user.totpSecret);
    const step = secret ? verifyTotp(secret, code, user.totpLastStep) : null;
    const rest = step == null ? consumeRecovery(user.recoveryCodes, code) : null;
    if (step == null && !rest) {
      if (ipFailed(ip)) await alertAdmins("device");
      const u = await db.user.update({ where: { id: user.id }, data: { failedLogins: { increment: 1 } }, select: { failedLogins: true } });
      if (u.failedLogins >= LOCK_AFTER) {
        await db.user.update({ where: { id: user.id }, data: { lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000), failedLogins: 0 } });
        await audit({ action: "LOCKED", userId: user.id, userName: user.name, model: "User", recordId: user.id, note: `${LOCK_AFTER} محاولات خاطئة متتالية (رمز التحقق) — قفل ${LOCK_MINUTES} دقيقة` });
        await alertAdmins("account", user.id);
        return { error: `تم قفل الحساب مؤقتاً لمدة ${LOCK_MINUTES} دقيقة بسبب ${LOCK_AFTER} محاولات خاطئة متتالية. يمكن لمدير النظام فك القفل.` };
      }
      await audit({ action: "LOGIN_FAILED", userId: user.id, userName: user.name, note: `رمز تحقق خاطئ (${u.failedLogins} من ${LOCK_AFTER})` });
      return { need2fa: true, error: "رمز التحقق غير صحيح أو انتهت صلاحيته. أدخل الرمز الظاهر الآن في التطبيق." };
    }
    if (step != null) await db.user.update({ where: { id: user.id }, data: { totpLastStep: step } });
    else { viaRecovery = true; await db.user.update({ where: { id: user.id }, data: { recoveryCodes: rest! } }); }
  }

  await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: now } });
  await audit({ action: "LOGIN", userId: user.id, userName: user.name, note: viaRecovery ? "برمز احتياطي" : user.totpEnabledAt ? "بالتحقق بخطوتين" : undefined });
  if (viaRecovery) {
    const left = user.recoveryCodes.length - 1;
    await notify({ to: [user.id], actorId: null, kind: "SECURITY", href: "/account#two-factor",
      title: left === 0 ? "دخلت برمز احتياطي — لم يبقَ لديك رموز احتياطية"
        : `دخلت برمز احتياطي — بقي لديك ${left === 1 ? "رمز واحد" : left === 2 ? "رمزان" : `${left} رموز`}`,
      body: left <= 2 ? "أنشئ رموزاً احتياطية جديدة من «حسابي» حتى لا تفقد الوصول." : null });
  }
  await startSession(user);
  redirect("/");
}

export async function logout() {
  const me = await getCurrentUser();
  if (me) await audit({ action: "LOGOUT", userId: me.id, userName: me.name });
  if (me?.sid) await db.userSession.update({ where: { id: me.sid }, data: { revokedAt: new Date(), revokedNote: "تسجيل خروج" } }).catch(() => {});
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect("/login");
}
