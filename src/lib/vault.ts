// بطاقات العميل: تُحفظ القيم نصاً عادياً بقرار المالك (2026-12-15). البطاقات القديمة المشفّرة (v1:…)
// تُفك مرة واحدة عند تشغيل الخادم (prisma/seed.ts) بمفتاح VAULT_KEY إن وُجد، ويُقرأ أي متبقٍّ منها هنا.
// لا يُستورد هذا الملف إلا في كود الخادم.
import "server-only";
import { createDecipheriv } from "node:crypto";
import type { GovKey } from "@/lib/gov-logos";

const PREFIX = "v1";

function key(): Buffer | null {
  const raw = process.env.VAULT_KEY?.trim();
  if (!raw) return null;
  const k = Buffer.from(raw, "base64");
  return k.length === 32 ? k : null;
}

// القيمة كما تُحفظ (بلا تشفير)
export const toStore = (plain: string): string => plain;

// القيمة للعرض: نص عادي كما هو، أو قيمة قديمة مشفّرة تُفك بالمفتاح
export function readValue(stored: string): string | null {
  const [v, iv, tag, ct] = stored.split(":");
  if (v !== PREFIX || !iv || !tag || ct == null) return stored;
  const k = key();
  if (!k) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
  } catch {
    return null; // مفتاح مختلف أو بيانات تالفة
  }
}

export type Platform = { key: string; name: string; gov: GovKey | null; phoneOnly?: boolean; phone?: boolean; desc?: string; url?: string };
/** نفاذ: الجوال المرتبط فقط — لا تُحفظ كلمة مرور نفاذ أبداً */
export const PLATFORMS: Platform[] = [
  { key: "nafath", name: "النفاذ الوطني الموحد", gov: "nafath", phone: true, desc: "الدخول الموحد للخدمات الحكومية", url: "https://www.iam.gov.sa" },
  { key: "balady", name: "بلدي", gov: "balady", desc: "منصة التراخيص والخدمات البلدية", url: "https://balady.gov.sa" },
  { key: "sbc", name: "المركز السعودي للأعمال", gov: "sbc", desc: "Saudi Business Center", url: "https://business.sa" },
  { key: "misa", name: "وزارة الاستثمار", gov: "misa", desc: "الخدمات والتراخيص الاستثمارية", url: "https://misa.gov.sa" },
  { key: "absher", name: "أبشر أعمال", gov: "absher", phone: true, desc: "خدمات الأعمال والجوازات", url: "https://business.absher.sa" },
  { key: "zatca", name: "هيئة الزكاة والضريبة والجمارك", gov: "zatca", desc: "الزكاة والضرائب والجمارك", url: "https://zatca.gov.sa" },
  { key: "qiwa", name: "قوى", gov: "qiwa", desc: "إدارة شؤون الموظفين والتوطين", url: "https://qiwa.sa" },
  { key: "muqeem", name: "مقيم", gov: "muqeem", desc: "خدمات المقيمين والإقامات", url: "https://muqeem.sa" },
  { key: "OTHER", name: "منصة أخرى", gov: null, desc: "منصة غير مدرجة" },
];
export const platformOf = (k: string) => PLATFORMS.find((p) => p.key === k) ?? PLATFORMS[PLATFORMS.length - 1];

