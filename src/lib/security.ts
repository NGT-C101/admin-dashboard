// أمان الحسابات: التحقق بخطوتين (TOTP)، الرموز الاحتياطية، سياسة الإلزام، ووصف الأجهزة
import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { db } from "./db";

// ===== سياسة الإلزام (تُحفظ في AppMeta) =====
export type TwoFactorPolicy = "none" | "admins" | "all";
export const POLICY_LABELS: Record<TwoFactorPolicy, string> = {
  none: "اختياري لكل المستخدمين",
  admins: "إلزامي لمديري النظام",
  all: "إلزامي لكل المستخدمين",
};
const POLICY_KEY = "security-2fa-policy";

export const getTwoFactorPolicy = cache(async (): Promise<TwoFactorPolicy> => {
  const row = await db.appMeta.findUnique({ where: { key: POLICY_KEY } });
  const v = row?.value as TwoFactorPolicy | undefined;
  return v && v in POLICY_LABELS ? v : "none";
});
export async function setTwoFactorPolicy(v: TwoFactorPolicy) {
  await db.appMeta.upsert({ where: { key: POLICY_KEY }, update: { value: v }, create: { key: POLICY_KEY, value: v } });
}
export function twoFactorRequired(policy: TwoFactorPolicy, isAdmin: boolean) {
  return policy === "all" || (policy === "admins" && isAdmin);
}

// ===== تشفير السر بمفتاح مشتق من SESSION_SECRET (لا يُحفظ السر نصاً في قاعدة البيانات) =====
function secretKey() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET غير مضبوط");
  return createHash("sha256").update(`totp:${s}`).digest();
}
export function sealSecret(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", secretKey(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}
export function openSecret(sealed: string): string | null {
  try {
    const [iv, tag, enc] = sealed.split(".").map((p) => Buffer.from(p, "base64url"));
    const d = createDecipheriv("aes-256-gcm", secretKey(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

// ===== TOTP (RFC 6238): 6 أرقام كل 30 ثانية =====
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function b32encode(buf: Buffer) {
  let bits = 0, val = 0, out = "";
  for (const byte of buf) {
    val = (val << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function b32decode(s: string) {
  let bits = 0, val = 0;
  const out: number[] = [];
  for (const ch of s.replace(/[\s=]/g, "").toUpperCase()) {
    const i = B32.indexOf(ch);
    if (i < 0) continue;
    val = (val << 5) | i; bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
export const newTotpSecret = () => b32encode(randomBytes(20));

function hotp(secret: string, counter: number) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", b32decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, "0");
}
const stepNow = (t = Date.now()) => Math.floor(t / 30_000);

// يرجع الخطوة الزمنية المطابقة (مع سماح ±30 ثانية) أو null. الخطوة المستخدمة سابقاً مرفوضة
export function verifyTotp(secret: string, code: string, lastStep?: number | null, t = Date.now()) {
  const c = code.replace(/\D/g, "");
  if (c.length !== 6) return null;
  const now = stepNow(t);
  for (const s of [now, now - 1, now + 1]) {
    if (lastStep != null && s <= lastStep) continue;
    const want = hotp(secret, s);
    if (timingSafeEqual(Buffer.from(want), Buffer.from(c))) return s;
  }
  return null;
}
export const totpNow = (secret: string, t = Date.now()) => hotp(secret, stepNow(t)); // للاختبار فقط

export function otpauthUrl(secret: string, email: string) {
  const label = encodeURIComponent(`NGT:${email}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=NGT&algorithm=SHA1&digits=6&period=30`;
}
export const groupSecret = (s: string) => s.match(/.{1,4}/g)!.join(" ");

// ===== الرموز الاحتياطية: 8 رموز تُعرض مرة واحدة وتُحفظ بصمتها فقط =====
const RC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // بدون الأحرف المتشابهة
export function newRecoveryCodes(n = 8) {
  return Array.from({ length: n }, () => {
    const b = randomBytes(8);
    const s = Array.from(b, (x) => RC[x % RC.length]).join("");
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
}
export const hashRecovery = (code: string) =>
  createHash("sha256").update(code.toUpperCase().replace(/[^A-Z0-9]/g, "")).digest("hex");

// يطابق رمزاً احتياطياً ويرجع القائمة بعد حذفه، أو null
export function consumeRecovery(stored: string[], code: string) {
  const h = hashRecovery(code);
  return stored.includes(h) ? stored.filter((x) => x !== h) : null;
}

// ===== وصف الجهاز من User-Agent =====
export function deviceLabel(ua?: string | null) {
  if (!ua) return "جهاز غير معروف";
  const os = /iPhone/.test(ua) ? "آيفون" : /iPad/.test(ua) ? "آيباد" : /Android/.test(ua) ? "أندرويد"
    : /Windows/.test(ua) ? "ويندوز" : /Mac OS X|Macintosh/.test(ua) ? "ماك" : /Linux/.test(ua) ? "لينكس" : "نظام آخر";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "متصفح آخر";
  return `${br} على ${os}`;
}
