// تحويل قالب العقد إلى نص جاهز: ملء الخانات {{...}} من بيانات العقد والعميل والمنشأة، والمبلغ كتابةً
import type { ContractType } from "@prisma/client";

export type Clause = { title: string; body: string };
export type ContractContent = { title: string; preamble: string; clauses: Clause[] };
export type ContractVars = {
  repName?: string; repId?: string; repTitle?: string; phone?: string; // ممثل الطرف الثاني
  payDays?: number; renewNoticeDays?: number; cancelNoticeDays?: number;
  services?: string[]; // الخدمات المختارة (البند الثاني)
};
export const DEFAULT_VARS = { payDays: 5, renewNoticeDays: 30, cancelNoticeDays: 45, repTitle: "المدير العام" };

// الخانات المتاحة (للمساعدة عند تحرير القوالب)
export const PLACEHOLDERS: [string, string][] = [
  ["اليوم", "يوم التوقيع (الاثنين…)"], ["التاريخ_الهجري", "تاريخ العقد بالهجري"], ["تاريخ_العقد", "تاريخ العقد بالميلادي"],
  ["الطرف_الأول", "اسم المنشأة في العقود"], ["سجل_الطرف_الأول", "سجلنا التجاري"], ["مدينة_الطرف_الأول", "مدينتنا"],
  ["ممثل_الطرف_الأول", "اسم ممثلنا"], ["صفة_ممثل_الطرف_الأول", "صفته"], ["جوال_الطرف_الأول", "جوالنا"],
  ["الطرف_الثاني", "اسم شركة العميل (أو اسم العميل)"], ["سجل_الطرف_الثاني", "سجل شركة العميل"],
  ["ممثل_الطرف_الثاني", "ممثل العميل"], ["هوية_ممثل_الطرف_الثاني", "رقم الهوية / الإقامة"], ["نوع_هوية_الطرف_الثاني", "هوية وطنية أو إقامة"],
  ["صفة_ممثل_الطرف_الثاني", "صفته"], ["جوال_الطرف_الثاني", "جوال العميل"],
  ["قيمة_العقد", "القيمة بالأرقام"], ["قيمة_العقد_كتابة", "القيمة كتابةً"], ["مدة_العقد", "عدد الأشهر"],
  ["مهلة_السداد", "أيام السداد"], ["مهلة_عدم_التجديد", "إشعار عدم التجديد"], ["مهلة_الفسخ", "إشعار الفسخ"],
  ["الخدمات", "قائمة الخدمات المختارة"], ["عدد_البنود", "عدد بنود العقد كتابةً"],
];

// ===== الأعداد كتابةً بالعربية (حتى 999,999,999) =====
const ONES = ["", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة", "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر", "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر"];
const TENS = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];
const HUNDREDS = ["", "مائة", "مائتان", "ثلاثمائة", "أربعمائة", "خمسمائة", "ستمائة", "سبعمائة", "ثمانمائة", "تسعمائة"];

function below1000(n: number) {
  const parts: string[] = [];
  const h = Math.floor(n / 100), r = n % 100;
  if (h) parts.push(HUNDREDS[h]);
  if (r) parts.push(r < 20 ? ONES[r] : r % 10 ? `${ONES[r % 10]} و${TENS[Math.floor(r / 10)]}` : TENS[Math.floor(r / 10)]);
  return parts.join(" و");
}
// مجموعة الآلاف/الملايين مع تمييزها: ألف، ألفان، ثلاثة آلاف، أحد عشر ألفاً، مائة ألف…
function scaled(n: number, [one, two, plural, acc]: [string, string, string, string]) {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${below1000(n)} ${plural}`;
  const r = n % 100;
  // مائة ألف / مائة وثلاثة آلاف / مائة وأحد عشر ألفاً
  if (r >= 3 && r <= 10) return `${below1000(n)} ${plural}`;
  return `${below1000(n)} ${r >= 11 ? acc : one}`;
}
export function numberToArabicWords(value: number): string {
  const n = Math.floor(Math.abs(value));
  if (n === 0) return "صفر";
  const millions = Math.floor(n / 1_000_000), thousands = Math.floor((n % 1_000_000) / 1000), rest = n % 1000;
  const parts: string[] = [];
  if (millions) parts.push(scaled(millions, ["مليون", "مليونان", "ملايين", "مليوناً"]));
  if (thousands) parts.push(scaled(thousands, ["ألف", "ألفان", "آلاف", "ألفاً"]));
  if (rest) parts.push(below1000(rest));
  let s = parts.join(" و");
  const halalas = Math.round((Math.abs(value) - n) * 100);
  if (halalas) s += ` و${below1000(halalas)} هللة`;
  return s;
}
const COUNT_WORDS = ["", "بند واحد", "بندين", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة"];

// ===== الملء =====
export type FillContext = {
  date: Date;
  company: { contractName: string; crNumber: string; city: string; repName: string; repTitle: string; phone: string };
  partyName: string; partyCr: string | null;
  client: { name: string; nationalId: string | null; phone: string | null };
  value: number | null; months: number | null; vars: ContractVars; clausesCount: number;
};

const weekday = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { weekday: "long", timeZone: "Asia/Riyadh" });
const hijri = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-islamic-umalqura", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Riyadh" });
const greg = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Riyadh" });
const blank = (v: string | null | undefined) => (v && v.trim() ? v.trim() : "....................");
const money = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

export function fillValues(c: FillContext): Record<string, string> {
  const v = { ...DEFAULT_VARS, ...c.vars };
  const id = v.repId || c.client.nationalId || "";
  return {
    "اليوم": weekday.format(c.date), "التاريخ_الهجري": `${hijri.format(c.date)}`, "تاريخ_العقد": `${greg.format(c.date)} م`,
    "الطرف_الأول": blank(c.company.contractName), "سجل_الطرف_الأول": blank(c.company.crNumber), "مدينة_الطرف_الأول": blank(c.company.city),
    "ممثل_الطرف_الأول": blank(c.company.repName), "صفة_ممثل_الطرف_الأول": blank(c.company.repTitle), "جوال_الطرف_الأول": blank(c.company.phone),
    "الطرف_الثاني": blank(c.partyName), "سجل_الطرف_الثاني": blank(c.partyCr),
    "ممثل_الطرف_الثاني": blank(v.repName || c.client.name), "هوية_ممثل_الطرف_الثاني": blank(id),
    "نوع_هوية_الطرف_الثاني": id.startsWith("1") ? "هوية وطنية" : id.startsWith("2") ? "إقامة" : "هوية / إقامة",
    "صفة_ممثل_الطرف_الثاني": blank(v.repTitle), "جوال_الطرف_الثاني": blank(v.phone || c.client.phone),
    "قيمة_العقد": c.value != null ? money(c.value) : blank(null), "قيمة_العقد_كتابة": c.value != null ? numberToArabicWords(c.value) : blank(null),
    "مدة_العقد": c.months != null ? String(c.months) : blank(null),
    "مهلة_السداد": String(v.payDays), "مهلة_عدم_التجديد": String(v.renewNoticeDays), "مهلة_الفسخ": String(v.cancelNoticeDays),
    "الخدمات": (v.services ?? []).map((s) => `- ${s}`).join("\n"),
    "عدد_البنود": COUNT_WORDS[c.clausesCount] ?? String(c.clausesCount),
  };
}

export function fill(text: string, values: Record<string, string>) {
  return text.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (m, k: string) => (k in values ? values[k] : m));
}

// تقسيم النص المملوء إلى كتل للعرض
export type Block = { kind: "p" | "li" | "h" | "note"; text: string };
export function toBlocks(text: string): Block[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) =>
    l.startsWith("- ") ? { kind: "li" as const, text: l.slice(2) }
    : l.startsWith("## ") ? { kind: "h" as const, text: l.slice(3) }
    : l.startsWith("! ") ? { kind: "note" as const, text: l.slice(2) }
    : { kind: "p" as const, text: l });
}

// عدد الأشهر بين البداية والنهاية (تقريب لأقرب شهر)
export function monthsBetween(start: Date, end: Date | null) {
  if (!end) return null;
  const m = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + (end.getUTCMonth() - start.getUTCMonth()) + (end.getUTCDate() >= start.getUTCDate() - 1 ? 0 : -1);
  return Math.max(1, m);
}

export const TEMPLATE_TYPES: Record<ContractType, string> = { ONE_TIME: "خدمة واحدة", MONTHLY: "باقة شهرية", ANNUAL: "سنوي" };
