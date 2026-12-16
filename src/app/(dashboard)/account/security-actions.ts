"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import {
  getTwoFactorPolicy, hashRecovery, newRecoveryCodes, newTotpSecret, openSecret, sealSecret, twoFactorRequired, verifyTotp,
} from "@/lib/security";

export type CodesState = { error?: string; success?: string; codes?: string[] } | undefined;

// الخطوة 1: إنشاء سر جديد (غير مفعّل حتى يُؤكَّد برمز)
export async function startTwoFactor(): Promise<FormState> {
  const me = await requireUser({ allowPasswordChange: true });
  if (me.twoFactor) return { error: "التحقق بخطوتين مفعّل بالفعل" };
  await db.user.update({ where: { id: me.id }, data: { totpSecret: sealSecret(newTotpSecret()), totpLastStep: null } });
  revalidatePath("/account");
  return { success: "امسح الرمز بتطبيق المصادقة ثم أدخل الرمز الظاهر فيه" };
}

// الخطوة 2: تأكيد أول رمز → التفعيل وإصدار الرموز الاحتياطية (تُعرض مرة واحدة)
export async function confirmTwoFactor(_p: CodesState, fd: FormData): Promise<CodesState> {
  const me = await requireUser({ allowPasswordChange: true });
  const u = await db.user.findUnique({ where: { id: me.id }, select: { totpSecret: true, totpEnabledAt: true } });
  if (!u?.totpSecret || u.totpEnabledAt) return { error: "ابدأ التفعيل من جديد" };
  const secret = openSecret(u.totpSecret);
  const step = secret ? verifyTotp(secret, String(fd.get("code") ?? "")) : null;
  if (step == null) return { error: "الرمز غير صحيح. تأكد أن وقت جوالك مضبوط تلقائياً، وأدخل الرمز الظاهر الآن." };
  const codes = newRecoveryCodes();
  await db.user.update({ where: { id: me.id }, data: { totpEnabledAt: new Date(), totpLastStep: step, recoveryCodes: codes.map(hashRecovery) } });
  await audit({ action: "2FA_ON", model: "User", recordId: me.id, note: "تفعيل التحقق بخطوتين" });
  return { success: "تم تفعيل التحقق بخطوتين ✅", codes };
}

// رموز احتياطية جديدة (تُبطل القديمة) — تتطلب رمزاً من التطبيق
export async function regenerateRecovery(_p: CodesState, fd: FormData): Promise<CodesState> {
  const me = await requireUser({ allowPasswordChange: true });
  const u = await db.user.findUnique({ where: { id: me.id }, select: { totpSecret: true, totpEnabledAt: true, totpLastStep: true } });
  if (!u?.totpSecret || !u.totpEnabledAt) return { error: "التحقق بخطوتين غير مفعّل" };
  const secret = openSecret(u.totpSecret);
  const step = secret ? verifyTotp(secret, String(fd.get("code") ?? ""), u.totpLastStep) : null;
  if (step == null) return { error: "رمز التطبيق غير صحيح" };
  const codes = newRecoveryCodes();
  await db.user.update({ where: { id: me.id }, data: { totpLastStep: step, recoveryCodes: codes.map(hashRecovery) } });
  await audit({ action: "2FA_CODES", model: "User", recordId: me.id, note: "إنشاء رموز احتياطية جديدة" });
  return { success: "تم إنشاء رموز احتياطية جديدة، وأُبطلت القديمة", codes };
}

// إيقاف التحقق بخطوتين: كلمة المرور + رمز من التطبيق، وغير متاح إن كان إلزامياً
export async function disableTwoFactor(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser({ allowPasswordChange: true });
  if (twoFactorRequired(await getTwoFactorPolicy(), me.isAdmin)) return { error: "التحقق بخطوتين إلزامي لحسابك حسب سياسة المنشأة ولا يمكن إيقافه" };
  const u = await db.user.findUnique({ where: { id: me.id }, select: { passwordHash: true, totpSecret: true, totpLastStep: true } });
  if (!u || !(await bcrypt.compare(String(fd.get("password") ?? ""), u.passwordHash))) return { error: "كلمة المرور غير صحيحة" };
  const secret = u.totpSecret ? openSecret(u.totpSecret) : null;
  if (!secret || verifyTotp(secret, String(fd.get("code") ?? ""), u.totpLastStep) == null) return { error: "رمز التطبيق غير صحيح" };
  await db.user.update({ where: { id: me.id }, data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: [] } });
  await audit({ action: "2FA_OFF", model: "User", recordId: me.id, note: "إيقاف التحقق بخطوتين" });
  revalidatePath("/account");
  return { success: "تم إيقاف التحقق بخطوتين" };
}

// إلغاء تفعيل لم يكتمل (السر أُنشئ ولم يُؤكَّد)
export async function cancelTwoFactorSetup(): Promise<FormState> {
  const me = await requireUser({ allowPasswordChange: true });
  await db.user.updateMany({ where: { id: me.id, totpEnabledAt: null }, data: { totpSecret: null } });
  revalidatePath("/account");
  return { success: "تم الإلغاء" };
}

// إنهاء جلسة جهاز واحد من «أجهزتي»
export async function endDeviceSession(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser({ allowPasswordChange: true });
  const id = String(fd.get("sid") ?? "");
  if (id === me.sid) return { error: "هذه جلسة الجهاز الحالي — استخدم «تسجيل الخروج»" };
  const r = await db.userSession.updateMany({ where: { id, userId: me.id, revokedAt: null }, data: { revokedAt: new Date(), revokedNote: "أنهاها صاحب الحساب" } });
  if (!r.count) return { error: "الجلسة غير موجودة أو منتهية" };
  await audit({ action: "REVOKE", model: "UserSession", recordId: id, note: "إنهاء جلسة جهاز" });
  revalidatePath("/account");
  return { success: "تم إنهاء الجلسة" };
}
