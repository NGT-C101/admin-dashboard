// تسميات وأدوات عامة لخدمة العملاء (تعمل في المتصفح والخادم)
import type { ComplaintSeverity, ComplaintStatus } from "@prisma/client";

// متغيرات قوالب الرسائل
export const TEMPLATE_VARS = [
  { key: "اسم_العميل", hint: "اسم العميل" },
  { key: "رمز_العميل", hint: "CL-0001" },
  { key: "الشركة", hint: "اسم الشركة" },
  { key: "السجل_التجاري", hint: "رقم السجل" },
  { key: "انتهاء_السجل", hint: "تاريخ انتهاء السجل" },
  { key: "النطاق", hint: "نطاق المنشأة" },
  { key: "مدير_الحساب", hint: "الموظف المسؤول" },
  { key: "المدينة", hint: "مدينة العميل" },
  { key: "اسم_منشأتنا", hint: "اسم مكتبنا" },
] as const;
export type TemplateVars = Partial<Record<(typeof TEMPLATE_VARS)[number]["key"], string | null>>;

// {{اسم_العميل}} → القيمة (المتغير الفارغ يُستبدل بـ «—»)
export function renderTemplate(body: string, vars: TemplateVars) {
  return body.replace(/\{\{\s*([^}\s]+)\s*\}\}/g, (m, k: string) => (k in vars ? vars[k as keyof TemplateVars] || "—" : m));
}

export const TEMPLATE_CATEGORIES = ["تجديد", "تذكير", "تهنئة", "عرض", "متابعة", "عام"];

export const COMPLAINT_SEVERITY_LABELS: Record<ComplaintSeverity, string> = { LOW: "منخفضة", MEDIUM: "متوسطة", HIGH: "عالية" };
export const COMPLAINT_SEVERITY_STYLES: Record<ComplaintSeverity, string> = {
  LOW: "bg-neutral-100 text-neutral-700 ring-neutral-200",
  MEDIUM: "bg-amber-50 text-amber-700 ring-amber-200",
  HIGH: "bg-rose-50 text-rose-700 ring-rose-200",
};
export const COMPLAINT_STATUS_LABELS: Record<ComplaintStatus, string> = { OPEN: "مفتوحة", IN_PROGRESS: "قيد المعالجة", RESOLVED: "تم الحل" };
export const COMPLAINT_STATUS_STYLES: Record<ComplaintStatus, string> = {
  OPEN: "bg-rose-50 text-rose-700 ring-rose-200",
  IN_PROGRESS: "bg-sky-50 text-sky-700 ring-sky-200",
  RESOLVED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};
export const COMPLAINT_CHANNELS = ["مكالمة", "واتساب", "زيارة", "بريد إلكتروني", "استبيان", "أخرى"];
export const complaintCode = (n: number) => `CP-${String(n).padStart(4, "0")}`;
// مهلة الحل الافتراضية حسب الأهمية (بالأيام)
export const COMPLAINT_SLA_DAYS: Record<ComplaintSeverity, number> = { HIGH: 1, MEDIUM: 3, LOW: 7 };

export const DOC_STATE_LABELS = { ok: "متوفر", missing: "ناقص", expired: "منتهٍ" } as const;
export const DOC_STATE_STYLES = {
  ok: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  missing: "bg-rose-50 text-rose-700 ring-rose-200",
  expired: "bg-amber-50 text-amber-700 ring-amber-200",
} as const;
export type DocState = keyof typeof DOC_STATE_LABELS;

// العدد مع المعدود بالعربية: [مفرد، مثنى، جمع (3–10)، تمييز (11+)]
export function countAr(n: number, [one, two, few, many]: [string, string, string, string]) {
  return n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`;
}
export const CLIENTS_AR: [string, string, string, string] = ["عميل واحد", "عميلان", "عملاء", "عميلاً"];

// أسباب توقف العميل أو خسارته
export const LOST_REASONS = ["السعر", "تأخر الإنجاز", "جودة الخدمة", "انتقل إلى مكتب آخر", "أصبح ينجز معاملاته بنفسه", "أغلق نشاطه", "لم يعد بحاجة للخدمة", "صعوبة التواصل", "أخرى"];
