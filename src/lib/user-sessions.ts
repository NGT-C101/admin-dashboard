// جلسات الأجهزة: إنشاء جلسة عند الدخول، تنبيه الجهاز الجديد، والإنهاء
import "server-only";
import { cookies, headers } from "next/headers";
import { audit } from "./audit";
import { db } from "./db";
import { notify } from "./notifications";
import { deviceLabel } from "./security";
import { SESSION_COOKIE, encryptSession, sessionCookieOptions } from "./session";

async function requestMeta() {
  try {
    const h = await headers();
    const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim().slice(0, 64) || null;
    return { ip, userAgent: h.get("user-agent")?.slice(0, 400) ?? null };
  } catch {
    return { ip: null, userAgent: null };
  }
}

// تبدأ جلسة جهاز جديدة وتضع الكوكي. أول دخول من متصفح لم يُستخدم من قبل لهذا الحساب ← إشعار للمستخدم
export async function startSession(user: { id: string; name: string; sessionVersion: number }) {
  const { ip, userAgent } = await requestMeta();
  const [seen, any] = await Promise.all([
    userAgent ? db.userSession.findFirst({ where: { userId: user.id, userAgent }, select: { id: true } }) : null,
    db.userSession.findFirst({ where: { userId: user.id }, select: { id: true } }),
  ]);
  const s = await db.userSession.create({ data: { userId: user.id, ip, userAgent }, select: { id: true } });
  if (any && !seen) {
    const label = deviceLabel(userAgent);
    await audit({ action: "NEW_DEVICE", userId: user.id, userName: user.name, model: "UserSession", recordId: s.id, note: label });
    await notify({
      to: [user.id], actorId: null, kind: "SECURITY",
      title: `دخول إلى حسابك من جهاز جديد: ${label}`,
      body: "إذا لم تكن أنت، أنهِ هذه الجلسة من «أجهزتي» وغيّر كلمة المرور فوراً.",
      href: "/account#devices",
    });
  }
  await setSessionCookie(user.id, user.sessionVersion, s.id);
  return s.id;
}

export async function setSessionCookie(userId: string, v: number, sid: string | null) {
  const store = await cookies();
  store.set(SESSION_COOKIE, await encryptSession({ userId, v, ...(sid && { sid }) }), sessionCookieOptions);
}

// إنهاء جلسات مستخدم (كلها أو عدا جلسة معيّنة) في السجل — الإبطال الفعلي يتم بزيادة sessionVersion أو بالإنهاء هنا
export async function revokeSessions(userId: string, note: string, exceptSid?: string | null) {
  await db.userSession.updateMany({
    where: { userId, revokedAt: null, ...(exceptSid && { id: { not: exceptSid } }) },
    data: { revokedAt: new Date(), revokedNote: note },
  });
}

// الجلسات السارية: بدأت خلال آخر 8 ساعات (مدة صلاحية الكوكي) ولم تُنهَ
export function activeSessions(userId: string) {
  return db.userSession.findMany({
    where: { userId, revokedAt: null, createdAt: { gt: new Date(Date.now() - 8 * 3600_000) } },
    orderBy: { lastSeenAt: "desc" },
    take: 30,
  });
}
