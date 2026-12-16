"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { type FormState, firstError } from "@/lib/forms";
import { parsePermissions, savePermissions } from "@/lib/permissions";
import { notify } from "@/lib/notifications";
import { POLICY_LABELS, setTwoFactorPolicy, type TwoFactorPolicy } from "@/lib/security";
import { revokeSessions } from "@/lib/user-sessions";

export type { FormState } from "@/lib/forms";

const accountSchema = z.object({
  name: z.string().trim().min(2, "الاسم قصير جداً"),
  email: z.string().trim().toLowerCase().email("البريد الإلكتروني غير صحيح"),
  password: z.string().min(10, "يجب ألا تقل كلمة المرور المؤقتة عن 10 أحرف"),
});

// حساب مستقل (من غير ملف موظف) — مثلاً لمدير نظام أو مستشار خارجي
export async function createAccount(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const parsed = accountSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  if (await db.user.findUnique({ where: { email: parsed.data.email } })) return { error: "البريد الإلكتروني مستخدم مسبقاً" };
  const perms = parsePermissions(formData);
  let id = "";
  await db.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: { name: parsed.data.name, email: parsed.data.email, passwordHash: await bcrypt.hash(parsed.data.password, 10), mustChangePassword: true },
    });
    id = u.id;
    await savePermissions(tx, u.id, perms);
  });
  redirect(`/settings/users/${id}`);
}

export async function updateAccess(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = String(formData.get("id"));
  const perms = parsePermissions(formData);
  // مدير النظام ما يقدرش يشيل الصلاحية من نفسه عشان المنصة ما تفضلش من غير مدير
  if (id === admin.id && !perms.isAdmin) return { error: "لا يمكنك إلغاء صلاحية مدير النظام عن حسابك" };
  await db.$transaction((tx) => savePermissions(tx, id, perms));
  revalidatePath(`/settings/users/${id}`);
  revalidatePath("/settings/users");
  return { success: "تم حفظ الصلاحيات ✅" };
}

export async function toggleUserActive(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id"));
  if (id === admin.id) return;
  const user = await db.user.findUnique({ where: { id } });
  if (!user) return;
  await db.user.update({ where: { id }, data: { active: !user.active } });
  revalidatePath(`/settings/users/${id}`);
  revalidatePath("/settings/users");
}

// كلمة مرور مؤقتة: المستخدم هيُطلب منه يغيّرها أول ما يدخل
export async function resetUserPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = String(formData.get("id"));
  const password = String(formData.get("password") ?? "");
  if (password.length < 10) return { error: "يجب ألا تقل كلمة المرور المؤقتة عن 10 أحرف" };
  await db.user.update({
    where: { id },
    // كلمة المرور الجديدة تُنهي كل جلساته المفتوحة وتفك أي قفل مؤقت
    data: {
      passwordHash: await bcrypt.hash(password, 10), mustChangePassword: id !== admin.id,
      ...(id !== admin.id && { sessionVersion: { increment: 1 } }), failedLogins: 0, lockedUntil: null,
    },
  });
  if (id !== admin.id) await revokeSessions(id, "كلمة مرور مؤقتة من مدير النظام");
  return { success: "تم تعيين كلمة المرور المؤقتة ✅ — سيُطلب من المستخدم تغييرها عند الدخول" };
}

// فك القفل المؤقت بعد محاولات الدخول الخاطئة
export async function unlockUser(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id"));
  const u = await db.user.update({ where: { id }, data: { lockedUntil: null, failedLogins: 0 }, select: { name: true } });
  await audit({ action: "UNLOCK", model: "User", recordId: id, note: u.name });
  revalidatePath(`/settings/users/${id}`);
  revalidatePath("/settings/users");
}

// إنهاء كل جلسات المستخدم (مثلاً عند فقد جهاز) — سيُطلب منه الدخول من جديد
export async function revokeUserSessions(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id"));
  if (id === admin.id) return;
  const u = await db.user.update({ where: { id }, data: { sessionVersion: { increment: 1 } }, select: { name: true } });
  await revokeSessions(id, "أنهاها مدير النظام");
  await audit({ action: "REVOKE", model: "User", recordId: id, note: u.name });
  revalidatePath(`/settings/users/${id}`);
}

// إنهاء جلسة جهاز واحد لمستخدم
export async function endUserSession(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id"));
  const sid = String(formData.get("sid"));
  await db.userSession.updateMany({ where: { id: sid, userId: id, revokedAt: null }, data: { revokedAt: new Date(), revokedNote: "أنهاها مدير النظام" } });
  await audit({ action: "REVOKE", model: "UserSession", recordId: sid, note: "إنهاء جلسة جهاز" });
  revalidatePath(`/settings/users/${id}`);
}

// إعادة ضبط التحقق بخطوتين (فقد الجوال والرموز الاحتياطية) — يعيد إعداده عند الدخول التالي إن كان إلزامياً
export async function resetTwoFactor(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id"));
  if (id === admin.id) return;
  const u = await db.user.update({
    where: { id },
    data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: [], sessionVersion: { increment: 1 } },
    select: { name: true },
  });
  await revokeSessions(id, "إعادة ضبط التحقق بخطوتين");
  await audit({ action: "2FA_RESET", model: "User", recordId: id, note: u.name });
  await notify({ to: [id], actorId: admin.id, kind: "SECURITY", href: "/account#two-factor", title: "أعاد مدير النظام ضبط التحقق بخطوتين لحسابك", body: "فعّله من جديد من «حسابي»." });
  revalidatePath(`/settings/users/${id}`);
}

// سياسة التحقق بخطوتين للمنشأة
export async function saveTwoFactorPolicy(_prev: FormState, formData: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const v = String(formData.get("policy")) as TwoFactorPolicy;
  if (!(v in POLICY_LABELS)) return { error: "اختيار غير صحيح" };
  if (v !== "none" && !admin.twoFactor) return { error: "فعّل التحقق بخطوتين لحسابك أولاً من «حسابي» قبل إلزامه على الآخرين" };
  await setTwoFactorPolicy(v);
  await audit({ action: "SAVE", model: "AppMeta", recordId: "security-2fa-policy", note: POLICY_LABELS[v] });
  revalidatePath("/settings/users");
  return { success: `تم الحفظ: ${POLICY_LABELS[v]}` };
}

// إعدادات التوزيع التلقائي للمعاملات: الإدراج + الخدمات التي يتولاها (فارغة = كل الخدمات)
export async function saveAutoAssign(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const id = String(formData.get("id"));
  const autoAssign = formData.get("autoAssign") === "on";
  const serviceIds = formData.getAll("serviceIds").map(String).filter(Boolean);
  const valid = serviceIds.length ? await db.serviceType.findMany({ where: { id: { in: serviceIds } }, select: { id: true } }) : [];
  await db.user.update({
    where: { id },
    data: { autoAssign, assignableServices: { set: valid.map((s) => ({ id: s.id })) } },
  });
  revalidatePath(`/settings/users/${id}`);
  revalidatePath("/settings/users");
  return { success: autoAssign ? "تم إدراج الموظف في التوزيع التلقائي" : "تم استبعاد الموظف من التوزيع التلقائي" };
}
