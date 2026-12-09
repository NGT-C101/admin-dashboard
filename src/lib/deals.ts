// مسار المبيعات (ملف عادي — تستخدمه مكونات العميل أيضاً)
import type { DealStage } from "@prisma/client";

export const dealCode = (n: number) => `DL-${String(n).padStart(4, "0")}`;
export const OPEN_STAGES = ["NEW", "CONTACTED", "PROPOSAL", "NEGOTIATION"] as const satisfies readonly DealStage[];
export const STAGE_ORDER: DealStage[] = [...OPEN_STAGES, "WON", "LOST"];
export const DEAL_STAGE_LABELS: Record<DealStage, string> = {
  NEW: "جديدة", CONTACTED: "تم التواصل", PROPOSAL: "عرض سعر", NEGOTIATION: "تفاوض", WON: "مكسوبة", LOST: "خاسرة",
};
export const DEAL_STAGE_HINTS: Record<DealStage, string> = {
  NEW: "فرصة مسجّلة لم يُتواصل بشأنها بعد", CONTACTED: "تم التواصل وفهم الاحتياج", PROPOSAL: "أُرسل عرض سعر للعميل",
  NEGOTIATION: "مناقشة السعر والشروط", WON: "وافق العميل", LOST: "لم تتم",
};
export const DEAL_STAGE_STYLES: Record<DealStage, string> = {
  NEW: "bg-sky-50 text-sky-700 ring-sky-200",
  CONTACTED: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  PROPOSAL: "bg-amber-50 text-amber-800 ring-amber-200",
  NEGOTIATION: "bg-violet-50 text-violet-700 ring-violet-200",
  WON: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  LOST: "bg-rose-50 text-rose-700 ring-rose-200",
};
export const STAGE_ACCENT: Record<DealStage, string> = {
  NEW: "#38BDF8", CONTACTED: "#818CF8", PROPOSAL: "#D4A548", NEGOTIATION: "#A78BFA", WON: "#10B981", LOST: "#E11D48",
};
// احتمال الكسب لكل مرحلة (للقيمة المرجّحة)
export const STAGE_PROBABILITY: Record<DealStage, number> = { NEW: 0.1, CONTACTED: 0.25, PROPOSAL: 0.5, NEGOTIATION: 0.75, WON: 1, LOST: 0 };
export const LOST_REASONS = ["السعر مرتفع", "اختار منافساً", "لم يعد بحاجة للخدمة", "لا يوجد رد", "الخدمة خارج نطاقنا", "أخرى"];
export const isOpen = (s: DealStage) => (OPEN_STAGES as readonly string[]).includes(s);
// أيام بلا تحريك قبل اعتبار الصفقة راكدة
export const STALE_DAYS = 14;
