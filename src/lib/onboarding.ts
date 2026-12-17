// قوائم التهيئة وإنهاء الخدمة — تسميات وحسابات خالصة (تُختبر دون قاعدة بيانات)
import type { LifecycleKind, ProbationDecision, TaskOwner } from "@prisma/client";

const DAY = 86_400_000;

export const OWNER_LABELS: Record<TaskOwner, string> = {
  HR: "الموارد البشرية", MANAGER: "المدير المباشر", EMPLOYEE: "الموظف", IT: "تقنية المعلومات", ADMIN: "الشؤون الإدارية", ACCOUNTS: "الحسابات",
};
export const OWNER_STYLES: Record<TaskOwner, string> = {
  HR: "bg-sky-50 text-sky-800", MANAGER: "bg-violet-50 text-violet-800", EMPLOYEE: "bg-gold-100 text-navy-900",
  IT: "bg-indigo-50 text-indigo-800", ADMIN: "bg-amber-50 text-amber-800", ACCOUNTS: "bg-emerald-50 text-emerald-800",
};

// القالب الافتراضي: الخطوة، مسؤولها، وموعدها بالأيام من المباشرة (أو من بدء إنهاء الخدمة)
export const DEFAULT_TEMPLATE: Record<LifecycleKind, { title: string; owner: TaskOwner; dueOffset: number }[]> = {
  ONBOARDING: [
    { title: "توقيع عقد العمل وتوثيقه في منصة قوى", owner: "HR", dueOffset: 0 },
    { title: "إنشاء حساب دخول على المنصة وتحديد الصلاحيات", owner: "IT", dueOffset: 0 },
    { title: "تحديد المدير المباشر والإدارة ورقم جهاز البصمة", owner: "HR", dueOffset: 0 },
    { title: "تسليم العُهد (حاسب، جوال، مفاتيح…) مع إقرار الاستلام", owner: "ADMIN", dueOffset: 1 },
    { title: "تسجيل الموظف في التأمينات الاجتماعية (GOSI)", owner: "HR", dueOffset: 3 },
    { title: "استلام صور الهوية/الإقامة والمؤهلات ورفعها في المستندات", owner: "HR", dueOffset: 3 },
    { title: "رفع صورة الموظف وطباعة بطاقة الموظف", owner: "HR", dueOffset: 5 },
    { title: "إضافة الموظف في نظام حماية الأجور (مُدد) وتسجيل الآيبان", owner: "ACCOUNTS", dueOffset: 7 },
    { title: "التعريف بالفريق وسياسات الشركة ولائحة تنظيم العمل", owner: "MANAGER", dueOffset: 5 },
    { title: "الاطلاع على لائحة تنظيم العمل وسياسة أمن المعلومات", owner: "EMPLOYEE", dueOffset: 7 },
    { title: "وضع أهداف الشهر الأول للموظف", owner: "MANAGER", dueOffset: 7 },
    { title: "متابعة نهاية فترة التجربة (90 يوماً) وتقييمها", owner: "MANAGER", dueOffset: 75 },
  ],
  OFFBOARDING: [
    { title: "استلام خطاب الاستقالة أو إشعار إنهاء العقد", owner: "HR", dueOffset: 0 },
    { title: "تسليم المعاملات الجارية لزميل (نقل المعاملات)", owner: "MANAGER", dueOffset: 0 },
    { title: "استلام جميع العُهد وإخلاء طرف الأصول", owner: "ADMIN", dueOffset: 0 },
    { title: "إيقاف حساب الدخول على المنصة", owner: "IT", dueOffset: 0 },
    { title: "مقابلة نهاية الخدمة وتسجيل الملاحظات", owner: "HR", dueOffset: 0 },
    { title: "احتساب مكافأة نهاية الخدمة والمستحقات النهائية", owner: "ACCOUNTS", dueOffset: 3 },
    { title: "إنهاء الاشتراك في التأمينات الاجتماعية (GOSI)", owner: "HR", dueOffset: 3 },
    { title: "إنهاء العقد في منصة قوى / الخروج النهائي أو نقل الخدمات", owner: "HR", dueOffset: 5 },
    { title: "إصدار شهادة الخبرة", owner: "HR", dueOffset: 5 },
  ],
};

export const dueFrom = (base: Date, offset: number) => new Date(base.getTime() + offset * DAY);

export function taskState(t: { done: boolean; dueDate: Date | null }, today: Date): "done" | "late" | "today" | "open" {
  if (t.done) return "done";
  if (!t.dueDate) return "open";
  if (t.dueDate < today) return "late";
  return t.dueDate.getTime() === today.getTime() ? "today" : "open";
}

// فترة التجربة: لا تزيد على 180 يوماً من المباشرة (المادة 53 من نظام العمل، بالتمديد باتفاق مكتوب)
export const PROBATION_MAX_DAYS = 180;
export const maxProbationEnd = (hireDate: Date) => new Date(hireDate.getTime() + (PROBATION_MAX_DAYS - 1) * DAY);
export function extensionError(hireDate: Date, currentEnd: Date | null, newEnd: Date | null) {
  if (!newEnd) return "يرجى تحديد التاريخ الجديد لنهاية التجربة";
  if (currentEnd && newEnd <= currentEnd) return "يجب أن يكون التاريخ الجديد بعد نهاية التجربة الحالية";
  if (newEnd > maxProbationEnd(hireDate)) return "لا تتجاوز فترة التجربة 180 يوماً من تاريخ المباشرة (المادة 53 من نظام العمل)";
  return null;
}

export const DECISION_LABELS: Record<ProbationDecision, { label: string; cls: string }> = {
  CONFIRMED: { label: "تم التثبيت", cls: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200" },
  EXTENDED: { label: "تم تمديد التجربة", cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200" },
  NOT_CONFIRMED: { label: "عدم التثبيت", cls: "bg-rose-50 text-rose-700 ring-1 ring-rose-200" },
};

// هل فترة التجربة الحالية محسومة؟ (تثبيت/عدم تثبيت، أو تمديد لم يحن موعده بعد)
export function probationOpen(probationEnd: Date | null, last: { decision: ProbationDecision; newEnd: Date | null } | null) {
  if (!probationEnd) return false;
  if (!last) return true;
  if (last.decision !== "EXTENDED") return false;
  return !!last.newEnd && last.newEnd.getTime() === probationEnd.getTime(); // مُدّدت: تنتظر قراراً جديداً عند نهايتها
}

// «خطوة / خطوتان / 3 خطوات / 11 خطوة»
export function stepsLabel(n: number) {
  if (n === 1) return "خطوة واحدة";
  if (n === 2) return "خطوتان";
  return n >= 3 && n <= 10 ? `${n} خطوات` : `${n} خطوة`;
}
