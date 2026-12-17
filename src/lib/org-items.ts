// تراخيص الشركة واشتراكاتها — منطق خالص: الحالة، التكلفة الشهرية والسنوية، موعد التجديد التالي، البنود الأساسية
import type { OrgItemType } from "@prisma/client";
import { DAY_MS } from "./time";

export const ORG_TYPE_LABELS: Record<OrgItemType, string> = {
  LICENSE: "رخصة / سجل", CERTIFICATE: "شهادة", SUBSCRIPTION: "اشتراك", DOMAIN: "نطاق واستضافة", INSURANCE: "تأمين", CONTRACT: "عقد خدمة", OTHER: "أخرى",
};
// فئة المصروف عند تسجيل تكلفة التجديد (من فئات المصروفات المعتمدة)
export const ORG_EXPENSE_CATEGORY: Record<OrgItemType, string> = {
  LICENSE: "رسوم حكومية على المكتب", CERTIFICATE: "رسوم حكومية على المكتب", SUBSCRIPTION: "اشتراكات وأنظمة", DOMAIN: "اشتراكات وأنظمة",
  INSURANCE: "تأمين", CONTRACT: "أخرى", OTHER: "أخرى",
};
export const CYCLES: { months: number; label: string }[] = [
  { months: 1, label: "شهري" }, { months: 3, label: "ربع سنوي" }, { months: 6, label: "نصف سنوي" }, { months: 12, label: "سنوي" }, { months: 24, label: "كل سنتين" }, { months: 36, label: "كل 3 سنوات" }, { months: 60, label: "كل 5 سنوات" },
];
export const cycleLabel = (m: number | null) => (m ? CYCLES.find((c) => c.months === m)?.label ?? `كل ${m} شهراً` : "غير دوري");

export const orgItemNumber = (n: number) => `LS-${String(n).padStart(4, "0")}`;

export type OrgState = "cancelled" | "nodate" | "expired" | "soon" | "ok";
export const ORG_STATE_LABELS: Record<OrgState, string> = { cancelled: "ملغى", nodate: "بلا تاريخ", expired: "منتهٍ", soon: "قريب الانتهاء", ok: "ساري" };
export const ORG_STATE_STYLES: Record<OrgState, string> = {
  cancelled: "bg-neutral-100 text-neutral-500", nodate: "bg-neutral-100 text-neutral-600 ring-1 ring-neutral-200",
  expired: "bg-rose-50 text-rose-700 ring-1 ring-rose-200", soon: "bg-amber-50 text-amber-800 ring-1 ring-amber-200", ok: "bg-emerald-50 text-emerald-800",
};
export const orgDaysTo = (d: Date, today: Date) => Math.round((d.getTime() - today.getTime()) / DAY_MS);

export function orgState(i: { status: string; expiryDate: Date | null; remindDays: number }, today: Date): OrgState {
  if (i.status === "CANCELLED") return "cancelled";
  if (!i.expiryDate) return "nodate";
  const left = orgDaysTo(i.expiryDate, today);
  return left < 0 ? "expired" : left <= i.remindDays ? "soon" : "ok";
}

// التكلفة الشهرية المكافئة (للبنود الدورية فقط)
export function monthlyCost(i: { cost: number | null; everyMonths: number | null; status?: string }) {
  if (i.status === "CANCELLED" || i.cost === null || !i.everyMonths) return 0;
  return Math.round((i.cost / i.everyMonths) * 100) / 100;
}
export const annualCost = (i: { cost: number | null; everyMonths: number | null; status?: string }) => Math.round(monthlyCost(i) * 12 * 100) / 100;

// تاريخ الانتهاء المقترح عند التجديد: الانتهاء الحالي (أو اليوم إن انتهى منذ زمن) + الدورة، مع تثبيت آخر الشهر
export function nextExpiry(prev: Date | null, everyMonths: number | null, today: Date): Date | null {
  if (!everyMonths) return null;
  const base = prev && prev.getTime() >= today.getTime() - 30 * DAY_MS ? prev : today;
  const y = base.getUTCFullYear(), m = base.getUTCMonth() + everyMonths, d = base.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last)));
}

// المقاعد: زيادة على المشترك به أو هدر واضح (أقل من 70% مستخدم)
export function seatsState(seats: number | null, used: number | null): "over" | "idle" | "ok" | null {
  if (!seats || used === null) return null;
  if (used > seats) return "over";
  return used < seats * 0.7 ? "idle" : "ok";
}

// مرحلة التذكير: مبكر (ضمن مهلة التذكير) ثم 7 أيام ثم الانتهاء — لكل تاريخ انتهاء مرة واحدة
export function reminderStage(expiry: Date, remindDays: number, today: Date): "early" | "7" | "expired" | null {
  const left = orgDaysTo(expiry, today);
  if (left < 0) return left >= -30 ? "expired" : null; // لا تذكير لما انتهى منذ أكثر من شهر
  if (left <= 7) return "7";
  return left <= remindDays ? "early" : null;
}

// البنود الأساسية لمنشأة سعودية (تُضاف ناقصةً بلا تواريخ ليُكملها المسؤول)
export const ORG_BASICS: { type: OrgItemType; title: string; provider: string; everyMonths: number | null }[] = [
  { type: "LICENSE", title: "السجل التجاري", provider: "وزارة التجارة", everyMonths: 12 },
  { type: "LICENSE", title: "رخصة البلدية (رخصة المحل)", provider: "بلدي", everyMonths: 12 },
  { type: "LICENSE", title: "ترخيص الدفاع المدني", provider: "المديرية العامة للدفاع المدني", everyMonths: 12 },
  { type: "SUBSCRIPTION", title: "اشتراك الغرفة التجارية", provider: "الغرفة التجارية", everyMonths: 12 },
  { type: "CERTIFICATE", title: "شهادة الزكاة", provider: "هيئة الزكاة والضريبة والجمارك", everyMonths: 12 },
  { type: "CERTIFICATE", title: "شهادة ضريبة القيمة المضافة", provider: "هيئة الزكاة والضريبة والجمارك", everyMonths: null },
  { type: "CERTIFICATE", title: "شهادة التأمينات الاجتماعية", provider: "التأمينات الاجتماعية", everyMonths: 3 },
  { type: "CERTIFICATE", title: "شهادة السعودة", provider: "قوى", everyMonths: 3 },
  { type: "CERTIFICATE", title: "العنوان الوطني", provider: "سبل", everyMonths: null },
  { type: "SUBSCRIPTION", title: "اشتراك مقيم", provider: "مقيم", everyMonths: 12 },
  { type: "SUBSCRIPTION", title: "اشتراك قوى", provider: "قوى", everyMonths: 12 },
  { type: "DOMAIN", title: "نطاق الموقع الإلكتروني", provider: "", everyMonths: 12 },
];
