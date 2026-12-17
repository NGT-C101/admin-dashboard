import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Department, PermLevel, User } from "@prisma/client";
import { db } from "./db";
import { SESSION_COOKIE, decryptSession } from "./session";
import { findSection, type Section } from "./nav";
import { getTwoFactorPolicy, twoFactorRequired } from "./security";

export type CurrentUser = Pick<User, "id" | "name" | "email" | "role" | "mustChangePassword"> & {
  sid: string | null; // جلسة هذا الجهاز
  twoFactor: boolean; // التحقق بخطوتين مفعّل
  isAdmin: boolean;
  perms: Partial<Record<Department, PermLevel>>;
  employeeId: string | null;
};

const RANK: Record<PermLevel, number> = { VIEW: 1, EDIT: 2, MANAGE: 3 };

// المستخدم الحالي وصلاحياته (أو null لو غير مسجّل الدخول)
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const store = await cookies();
  const session = await decryptSession(store.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true, name: true, email: true, role: true, active: true, mustChangePassword: true, sessionVersion: true,
      permissions: { select: { section: true, level: true } },
      employee: { select: { id: true } },
      totpEnabledAt: true,
      ...(session.sid && { sessions: { where: { id: session.sid }, select: { revokedAt: true, lastSeenAt: true } } }),
    },
  });
  // الحساب موقوف، أو الجلسة أُبطلت (تغيير كلمة المرور / إنهاء الجلسات)
  if (!user || !user.active || (session.v ?? 0) !== user.sessionVersion) return null;
  // جلسة الجهاز أُنهيت من «أجهزتي» أو من مدير النظام
  const dev = session.sid ? (user as { sessions?: { revokedAt: Date | null; lastSeenAt: Date }[] }).sessions?.[0] : undefined;
  if (session.sid && (!dev || dev.revokedAt)) return null;
  // آخر نشاط: يُحدَّث كل 5 دقائق على الأكثر
  if (dev && Date.now() - dev.lastSeenAt.getTime() > 5 * 60_000) {
    db.userSession.update({ where: { id: session.sid! }, data: { lastSeenAt: new Date() } }).catch(() => {});
  }
  return {
    id: user.id, name: user.name, email: user.email, role: user.role, mustChangePassword: user.mustChangePassword,
    isAdmin: user.role === "ADMIN",
    perms: Object.fromEntries(user.permissions.map((p) => [p.section, p.level])),
    employeeId: user.employee?.id ?? null,
    sid: session.sid ?? null,
    twoFactor: !!user.totpEnabledAt,
  };
});

// لمسارات الـAPI: نفس قيود requireUser (تغيير كلمة المرور الإجباري والتحقق الثنائي الإلزامي)
// لكن بترجع null بدل التحويل، عشان المسار يرد 401.
export async function getApiUser() {
  const user = await getCurrentUser();
  if (!user) return null;
  if (user.mustChangePassword) return null;
  if (!user.twoFactor && twoFactorRequired(await getTwoFactorPolicy(), user.isAdmin)) return null;
  return user;
}

// روابط GET اللي بتسجّل حاجة (فتح واتساب مع تسجيل التواصل): نرفض لو جاية من موقع تاني (CSRF)
// المتصفحات الحديثة بترسل Sec-Fetch-Site؛ none = رابط مكتوب أو مفضّلة
export function isCrossSiteRequest(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  return site !== null && site !== "same-origin" && site !== "none";
}

// allowPasswordChange: صفحة "حسابي" مسموحة حتى لو لازم يغيّر كلمة المرور
export async function requireUser(opts: { allowPasswordChange?: boolean } = {}) {
  const user = await getCurrentUser();
  // الكوكي سليم لكن الجلسة لم تعد صالحة → صفحة الدخول تحذفه (middleware)
  if (!user) redirect("/login?expired=1");
  if (user.mustChangePassword && !opts.allowPasswordChange) redirect("/account?first=1");
  // التحقق بخطوتين إلزامي حسب سياسة المنشأة ولم يُفعَّل بعد → صفحة حسابي لتفعيله
  if (!user.twoFactor && !opts.allowPasswordChange && twoFactorRequired(await getTwoFactorPolicy(), user.isAdmin)) redirect("/account?setup2fa=1");
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (!user.isAdmin) redirect("/");
  return user;
}

// هل المستخدم عنده المستوى ده (أو أعلى) على القسم؟
export function can(user: CurrentUser, section: Pick<Section, "department"> | string, level: PermLevel = "VIEW") {
  if (user.isAdmin) return true;
  const dept = typeof section === "string" ? findSection(section)?.department : section.department;
  const have = dept ? user.perms[dept] : undefined;
  return !!have && RANK[have] >= RANK[level];
}

export function canAccess(user: CurrentUser, section: Pick<Section, "department">) {
  return can(user, section, "VIEW");
}

// لازم يكون عنده المستوى المطلوب على القسم، وإلا يرجع للرئيسية
export async function requireSection(slug: string, level: PermLevel = "VIEW") {
  const user = await requireUser();
  if (!can(user, slug, level)) redirect("/");
  return user;
}

export type { Department, PermLevel };
