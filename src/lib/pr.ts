// العلاقات العامة: التسميات والألوان والترقيم وحالات الاتفاقيات (ملف عادي — تستخدمه مكونات العميل أيضاً)
import type {
  PrActivityKind, PrAgreementKind, PrCampaignStatus, PrContentStatus, PrContentType, PrEventKind, PrEventStatus,
  PrGuestStatus, PrMentionKind, PrOrgKind, PrPlatform, PrRelation, PrSentiment,
} from "@prisma/client";

const pad = (p: string, n: number) => `${p}-${String(n).padStart(4, "0")}`;
export const orgNumber = (n: number) => pad("ORG", n);
export const agreementNumber = (n: number) => pad("AGR", n);
export const eventNumber = (n: number) => pad("EVT", n);
export const campaignNumber = (n: number) => pad("CMP", n);
export const contentNumber = (n: number) => pad("CNT", n);

export const ORG_KIND_LABELS: Record<PrOrgKind, string> = {
  GOVERNMENT: "جهة حكومية", SEMI_GOV: "جهة شبه حكومية", PRIVATE: "قطاع خاص", CHAMBER: "غرفة تجارية / اتحاد",
  MEDIA: "جهة إعلامية", NONPROFIT: "جهة غير ربحية", EDUCATION: "جهة تعليمية", INTERNATIONAL: "جهة دولية", OTHER: "أخرى",
};
export const RELATION_LABELS: Record<PrRelation, string> = {
  STRATEGIC: "شريك استراتيجي", ACTIVE: "علاقة نشطة", PROSPECT: "علاقة محتملة", DORMANT: "علاقة خاملة",
};
export const RELATION_STYLES: Record<PrRelation, string> = {
  STRATEGIC: "bg-gold-100 text-gold-700 ring-gold-300",
  ACTIVE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  PROSPECT: "bg-sky-50 text-sky-700 ring-sky-200",
  DORMANT: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};
export const AGREEMENT_KIND_LABELS: Record<PrAgreementKind, string> = {
  MOU: "مذكرة تفاهم", PARTNERSHIP: "اتفاقية شراكة", SPONSORSHIP: "رعاية", SERVICE: "اتفاقية خدمات", MEMBERSHIP: "عضوية", OTHER: "أخرى",
};
export const ACTIVITY_KIND_LABELS: Record<PrActivityKind, string> = {
  MEETING: "اجتماع", VISIT: "زيارة", CALL: "اتصال", EMAIL: "بريد إلكتروني", LETTER: "خطاب رسمي", GIFT: "هدية / تهنئة", EVENT: "فعالية", OTHER: "أخرى",
};

// حالة الاتفاقية من تواريخها
export type AgreementState = "UPCOMING" | "ACTIVE" | "ENDING" | "EXPIRED" | "TERMINATED" | "OPEN";
export function agreementState(a: { startDate: Date; endDate: Date | null; noticeDays: number; terminatedAt: Date | null }, today: Date): AgreementState {
  if (a.terminatedAt) return "TERMINATED";
  if (a.startDate > today) return "UPCOMING";
  if (!a.endDate) return "OPEN";
  if (a.endDate < today) return "EXPIRED";
  return a.endDate.getTime() - today.getTime() <= a.noticeDays * 86400000 ? "ENDING" : "ACTIVE";
}
export const AGREEMENT_STATE_LABELS: Record<AgreementState, string> = {
  UPCOMING: "لم تبدأ", ACTIVE: "سارية", OPEN: "سارية (بلا تاريخ انتهاء)", ENDING: "تقترب من الانتهاء", EXPIRED: "منتهية", TERMINATED: "أُنهيت",
};
export const AGREEMENT_STATE_STYLES: Record<AgreementState, string> = {
  UPCOMING: "bg-sky-50 text-sky-700 ring-sky-200",
  ACTIVE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  OPEN: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  ENDING: "bg-amber-50 text-amber-800 ring-amber-200",
  EXPIRED: "bg-rose-50 text-rose-700 ring-rose-200",
  TERMINATED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};

export const EVENT_KIND_LABELS: Record<PrEventKind, string> = {
  HOSTED: "فعالية تنظمها الشركة", ATTENDED: "مشاركة في فعالية خارجية", CONFERENCE: "مؤتمر", EXHIBITION: "معرض",
  WORKSHOP: "ورشة عمل / ندوة", SPONSORSHIP: "رعاية", INTERNAL: "فعالية داخلية", OTHER: "أخرى",
};
export type EventView = "UPCOMING" | "RUNNING" | "AWAITING" | PrEventStatus;
export function eventView(e: { status: PrEventStatus; startAt: Date; endAt: Date | null }, now = new Date()): EventView {
  if (e.status !== "PLANNED") return e.status;
  if (e.startAt > now) return "UPCOMING";
  return (e.endAt ?? new Date(e.startAt.getTime() + 6 * 3600_000)) > now ? "RUNNING" : "AWAITING";
}
export const EVENT_VIEW_LABELS: Record<EventView, string> = {
  UPCOMING: "قادمة", RUNNING: "جارية الآن", AWAITING: "بانتظار تسجيل النتائج", PLANNED: "مخطط لها", DONE: "منتهية", CANCELLED: "ملغاة",
};
export const EVENT_VIEW_STYLES: Record<EventView, string> = {
  UPCOMING: "bg-sky-50 text-sky-700 ring-sky-200",
  RUNNING: "bg-violet-50 text-violet-700 ring-violet-200",
  AWAITING: "bg-amber-50 text-amber-800 ring-amber-200",
  PLANNED: "bg-sky-50 text-sky-700 ring-sky-200",
  DONE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  CANCELLED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};
export const GUEST_STATUS_LABELS: Record<PrGuestStatus, string> = {
  INVITED: "مدعو", CONFIRMED: "أكّد الحضور", ATTENDED: "حضر", DECLINED: "اعتذر", NO_SHOW: "لم يحضر",
};
export const GUEST_STATUS_STYLES: Record<PrGuestStatus, string> = {
  INVITED: "bg-neutral-100 text-neutral-700 ring-neutral-200",
  CONFIRMED: "bg-sky-50 text-sky-700 ring-sky-200",
  ATTENDED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  DECLINED: "bg-amber-50 text-amber-800 ring-amber-200",
  NO_SHOW: "bg-rose-50 text-rose-700 ring-rose-200",
};

export const PLATFORM_LABELS: Record<PrPlatform, string> = {
  X: "منصة X", INSTAGRAM: "إنستغرام", LINKEDIN: "لينكدإن", TIKTOK: "تيك توك", SNAPCHAT: "سناب شات", YOUTUBE: "يوتيوب",
  WHATSAPP: "واتساب", WEBSITE: "الموقع الإلكتروني", PRESS: "الصحافة", EMAIL: "البريد الإلكتروني", OTHER: "أخرى",
};
// لون مميز لكل منصة (نقطة صغيرة في التقويم)
export const PLATFORM_COLORS: Record<PrPlatform, string> = {
  X: "#111827", INSTAGRAM: "#d6249f", LINKEDIN: "#0a66c2", TIKTOK: "#25f4ee", SNAPCHAT: "#facc15", YOUTUBE: "#ff0000",
  WHATSAPP: "#25d366", WEBSITE: "#1f4b49", PRESS: "#78716c", EMAIL: "#7c3aed", OTHER: "#a8a29e",
};
export const CAMPAIGN_STATUS_LABELS: Record<PrCampaignStatus, string> = { PLANNED: "مخطط لها", ACTIVE: "جارية", DONE: "منتهية", CANCELLED: "ملغاة" };
export const CAMPAIGN_STATUS_STYLES: Record<PrCampaignStatus, string> = {
  PLANNED: "bg-sky-50 text-sky-700 ring-sky-200",
  ACTIVE: "bg-violet-50 text-violet-700 ring-violet-200",
  DONE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  CANCELLED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};
export const CONTENT_TYPE_LABELS: Record<PrContentType, string> = {
  POST: "منشور", VIDEO: "فيديو", REEL: "مقطع قصير", STORY: "قصة (ستوري)", ARTICLE: "مقال", PRESS_RELEASE: "بيان صحفي",
  DESIGN: "تصميم", NEWSLETTER: "نشرة بريدية", OTHER: "أخرى",
};
export const CONTENT_STATUS_LABELS: Record<PrContentStatus, string> = {
  IDEA: "فكرة", DRAFT: "قيد الإعداد", IN_REVIEW: "بانتظار الاعتماد", APPROVED: "معتمد للنشر", PUBLISHED: "نُشر", RETURNED: "أُعيد للتعديل", CANCELLED: "ملغى",
};
export const CONTENT_STATUS_STYLES: Record<PrContentStatus, string> = {
  IDEA: "bg-neutral-100 text-neutral-700 ring-neutral-200",
  DRAFT: "bg-sky-50 text-sky-700 ring-sky-200",
  IN_REVIEW: "bg-amber-50 text-amber-800 ring-amber-200",
  APPROVED: "bg-violet-50 text-violet-700 ring-violet-200",
  PUBLISHED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  RETURNED: "bg-rose-50 text-rose-700 ring-rose-200",
  CANCELLED: "bg-neutral-100 text-neutral-500 ring-neutral-200",
};
// لون شريط المادة في التقويم
export const CONTENT_STATUS_COLORS: Record<PrContentStatus, string> = {
  IDEA: "#a8a29e", DRAFT: "#0284c7", IN_REVIEW: "#d97706", APPROVED: "#7c3aed", PUBLISHED: "#059669", RETURNED: "#e11d48", CANCELLED: "#d6d3d1",
};

export const MENTION_KIND_LABELS: Record<PrMentionKind, string> = {
  NEWS: "خبر", INTERVIEW: "مقابلة", ARTICLE: "مقال", SOCIAL: "منصات التواصل", TV: "تلفزيون", RADIO: "إذاعة", OTHER: "أخرى",
};
export const SENTIMENT_LABELS: Record<PrSentiment, string> = { POSITIVE: "إيجابية", NEUTRAL: "محايدة", NEGATIVE: "سلبية" };
export const SENTIMENT_STYLES: Record<PrSentiment, string> = {
  POSITIVE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  NEUTRAL: "bg-neutral-100 text-neutral-700 ring-neutral-200",
  NEGATIVE: "bg-rose-50 text-rose-700 ring-rose-200",
};

// المناسبات السعودية الثابتة (للتقويم واقتراح المحتوى) — شهر/يوم ميلادي
export const SAUDI_OCCASIONS: { m: number; d: number; name: string }[] = [
  { m: 2, d: 22, name: "يوم التأسيس" },
  { m: 3, d: 11, name: "يوم العلم" },
  { m: 9, d: 23, name: "اليوم الوطني" },
  { m: 1, d: 1, name: "بداية العام الميلادي" },
];

export const enumKeys = <T extends string>(o: Record<T, string>) => Object.keys(o) as T[];

// قيمة حقل التاريخ والوقت بتوقيت الرياض: YYYY-MM-DDTHH:MM
export function riyadhInput(d?: Date | null) {
  if (!d) return undefined;
  return new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 16);
}
export const dayInput = (d?: Date | null) => (d ? d.toISOString().slice(0, 10) : undefined);

// حالة الحملة المعروضة: تُستنتج من تواريخها ما لم تُغلق أو تُلغَ
export type CampaignView = "UPCOMING" | "RUNNING" | "AWAITING" | "DONE" | "CANCELLED";
export function campaignView(c: { status: PrCampaignStatus; startDate: Date; endDate: Date | null }, today: Date): CampaignView {
  if (c.status === "DONE" || c.status === "CANCELLED") return c.status;
  if (c.startDate > today) return "UPCOMING";
  return c.endDate && c.endDate < today ? "AWAITING" : "RUNNING";
}
export const CAMPAIGN_VIEW_LABELS: Record<CampaignView, string> = {
  UPCOMING: "لم تبدأ", RUNNING: "جارية", AWAITING: "بانتظار تسجيل النتائج", DONE: "منتهية", CANCELLED: "ملغاة",
};
export const CAMPAIGN_VIEW_STYLES: Record<CampaignView, string> = {
  UPCOMING: "bg-sky-50 text-sky-700 ring-sky-200",
  RUNNING: "bg-violet-50 text-violet-700 ring-violet-200",
  AWAITING: "bg-amber-50 text-amber-800 ring-amber-200",
  DONE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  CANCELLED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};
// المواد التي يمكن تعديل نصها: قبل الاعتماد
export const CONTENT_EDITABLE = ["IDEA", "DRAFT", "RETURNED"] as const;
// معدل التفاعل = (إعجاب + مشاركة + تعليق) ÷ المشاهدات
export function engagementRate(c: { views: number | null; likes: number | null; shares: number | null; comments: number | null }) {
  if (!c.views) return null;
  return ((c.likes ?? 0) + (c.shares ?? 0) + (c.comments ?? 0)) / c.views;
}
