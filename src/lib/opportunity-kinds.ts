// أنواع فرص البيع التلقائية (ملف عادي)
export type OppKind = "cr" | "workers" | "compliance" | "contract-end" | "no-contract" | "nitaqat" | "dormant" | "lead";
export const OPP_KINDS: Record<OppKind, { label: string; style: string }> = {
  cr: { label: "تجديد السجل التجاري", style: "bg-amber-50 text-amber-800 ring-amber-200" },
  workers: { label: "تجديد وثائق العمالة", style: "bg-sky-50 text-sky-700 ring-sky-200" },
  compliance: { label: "تجديد رخصة أو شهادة", style: "bg-violet-50 text-violet-700 ring-violet-200" },
  "contract-end": { label: "تجديد عقد", style: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  "no-contract": { label: "عقد خدمات سنوي", style: "bg-teal-50 text-teal-700 ring-teal-200" },
  nitaqat: { label: "تحسين نطاق المنشأة", style: "bg-rose-50 text-rose-700 ring-rose-200" },
  dormant: { label: "إعادة تنشيط عميل", style: "bg-neutral-100 text-neutral-700 ring-neutral-200" },
  lead: { label: "متابعة عميل محتمل", style: "bg-indigo-50 text-indigo-700 ring-indigo-200" },
};
