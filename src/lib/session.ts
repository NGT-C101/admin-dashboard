// تشفير وفك جلسة الدخول (تُستخدم في الـ middleware والسيرفر)
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "session";
const MAX_AGE_SECONDS = 60 * 60 * 8; // 8 ساعات

// v = إصدار الجلسة: يزيد عند تغيير كلمة المرور أو إنهاء الجلسات فتبطل الجلسات القديمة
// sid = جلسة الجهاز (UserSession) لإنهائها منفردة من «أجهزتي»
export type SessionPayload = { userId: string; v?: number; sid?: string };

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("يجب ألا يقل SESSION_SECRET عن 32 حرفاً");
  }
  return new TextEncoder().encode(secret);
}

export async function encryptSession(payload: SessionPayload) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(key());
}

export async function decryptSession(token?: string): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return typeof payload.userId === "string"
      ? { userId: payload.userId, v: typeof payload.v === "number" ? payload.v : 0, sid: typeof payload.sid === "string" ? payload.sid : undefined }
      : null;
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
  sameSite: "lax" as const,
  path: "/",
  maxAge: MAX_AGE_SECONDS,
};
