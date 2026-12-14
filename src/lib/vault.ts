// تشفير بطاقات العميل (AES-256-GCM) بمفتاح موجود على الخادم فقط: متغير البيئة VAULT_KEY (32 بايت base64)
// لا يُستورد هذا الملف إلا في كود الخادم. فقدان المفتاح = تعذّر فك البيانات المحفوظة، فاحتفظ بنسخة منه خارج الخادم.
import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { GovKey } from "@/lib/gov-logos";

const PREFIX = "v1";

function key(): Buffer | null {
  const raw = process.env.VAULT_KEY?.trim();
  if (!raw) return null;
  const k = Buffer.from(raw, "base64");
  return k.length === 32 ? k : null;
}
export const vaultReady = () => key() !== null;

export function seal(plain: string): string {
  const k = key();
  if (!k) throw new Error("VAULT_KEY غير مضبوط");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [PREFIX, iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}

export function open(sealed: string): string | null {
  const k = key();
  const [v, iv, tag, ct] = sealed.split(":");
  if (!k || v !== PREFIX || !iv || !tag || ct == null) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
  } catch {
    return null; // مفتاح مختلف أو بيانات تالفة
  }
}

export type Platform = { key: string; name: string; gov: GovKey | null; phoneOnly?: boolean; phone?: boolean };
/** نفاذ: الجوال المرتبط فقط — لا تُحفظ كلمة مرور نفاذ أبداً */
export const PLATFORMS: Platform[] = [
  { key: "nafath", name: "نفاذ", gov: "nafath", phoneOnly: true },
  { key: "balady", name: "بلدي", gov: "balady" },
  { key: "sbc", name: "المركز السعودي للأعمال", gov: "sbc" },
  { key: "misa", name: "وزارة الاستثمار", gov: "misa" },
  { key: "absher", name: "أبشر أعمال", gov: "absher", phone: true },
  { key: "zatca", name: "الزكاة والضريبة والجمارك", gov: "zatca" },
  { key: "qiwa", name: "قوى", gov: "qiwa" },
  { key: "muqeem", name: "مقيم", gov: "muqeem" },
  { key: "OTHER", name: "منصة أخرى", gov: null },
];
export const platformOf = (k: string) => PLATFORMS.find((p) => p.key === k) ?? PLATFORMS[PLATFORMS.length - 1];

