// طلبات الموارد البشرية ومهام التعيين وإنهاء الخدمة: التسميات والقوائم الافتراضية
import type { HrRequestStatus, HrRequestType, LifecycleKind } from "@prisma/client";

export const hrNumber = (n: number) => `HR-${String(n).padStart(4, "0")}`;

export const HR_TYPE_LABELS: Record<HrRequestType, string> = {
  SALARY_CERT: "تعريف بالراتب",
  EMPLOYMENT_CERT: "تعريف بدون راتب",
  EXPERIENCE_CERT: "شهادة خبرة",
  SALARY_ADVANCE: "سلفة على الراتب",
  DATA_UPDATE: "تحديث بيانات",
  OTHER: "طلب آخر",
};
export const HR_TYPE_HINTS: Record<HrRequestType, string> = {
  SALARY_CERT: "خطاب رسمي بالمسمى الوظيفي وتاريخ الالتحاق وإجمالي الراتب، موجّه للجهة التي تحددها (بنك، سفارة…).",
  EMPLOYMENT_CERT: "خطاب رسمي يثبت أنك على رأس العمل دون ذكر الراتب.",
  EXPERIENCE_CERT: "شهادة بالمسمى الوظيفي ومدة الخدمة.",
  SALARY_ADVANCE: "مبلغ يُخصم من الراتب على أقساط شهرية بعد الموافقة.",
  DATA_UPDATE: "تغيير رقم الجوال أو العنوان أو الحالة الاجتماعية أو الحساب البنكي…",
  OTHER: "أي طلب آخر للموارد البشرية.",
};
// الأنواع التي تُصدر خطاباً مطبوعاً تلقائياً
export const LETTER_TYPES: HrRequestType[] = ["SALARY_CERT", "EMPLOYMENT_CERT", "EXPERIENCE_CERT"];

export const HR_STATUS_LABELS: Record<HrRequestStatus, string> = {
  PENDING: "جديد", IN_PROGRESS: "قيد التنفيذ", COMPLETED: "مكتمل", REJECTED: "مرفوض", CANCELLED: "ملغى",
};
export const HR_STATUS_STYLES: Record<HrRequestStatus, string> = {
  PENDING: "bg-amber-50 text-amber-800 ring-amber-200",
  IN_PROGRESS: "bg-sky-50 text-sky-700 ring-sky-200",
  COMPLETED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 ring-rose-200",
  CANCELLED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};

export const LIFECYCLE_LABELS: Record<LifecycleKind, string> = { ONBOARDING: "تهيئة الموظف الجديد", OFFBOARDING: "إنهاء الخدمة" };

// قوائم المهام الافتراضية (مستوحاة من ممارسات الموارد البشرية في المملكة)
export const DEFAULT_TASKS: Record<LifecycleKind, string[]> = {
  ONBOARDING: [
    "توقيع عقد العمل وتوثيقه في منصة قوى",
    "تسجيل الموظف في التأمينات الاجتماعية (GOSI)",
    "إضافة الموظف في نظام حماية الأجور (مُدد) وتسجيل الآيبان",
    "استلام صور الهوية/الإقامة والمؤهلات ورفعها في المستندات",
    "رفع صورة الموظف وطباعة بطاقة الموظف",
    "إنشاء حساب دخول على المنصة وتحديد الصلاحيات",
    "تحديد المدير المباشر والإدارة ورقم جهاز البصمة",
    "تسليم العُهد (حاسب، جوال، مفاتيح…) مع إقرار الاستلام",
    "التعريف بسياسات الشركة ولائحة تنظيم العمل",
    "متابعة نهاية فترة التجربة (90 يوماً) وتقييمها",
  ],
  OFFBOARDING: [
    "استلام خطاب الاستقالة أو إشعار إنهاء العقد",
    "استلام جميع العُهد وإخلاء طرف الأصول",
    "تسليم المعاملات الجارية لزميل (نقل المعاملات)",
    "إيقاف حساب الدخول على المنصة",
    "احتساب مكافأة نهاية الخدمة والمستحقات النهائية",
    "إنهاء الاشتراك في التأمينات الاجتماعية (GOSI)",
    "إنهاء العقد في منصة قوى / الخروج النهائي أو نقل الخدمات",
    "إصدار شهادة الخبرة",
    "مقابلة نهاية الخدمة وتسجيل الملاحظات",
  ],
};
