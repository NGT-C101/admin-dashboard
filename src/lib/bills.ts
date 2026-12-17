// فواتير الموردين (الذمم الدائنة): الترقيم، حالة الفاتورة، وأعمار الذمم — منطق صرف بلا قاعدة بيانات
export const billNumber = (n: number) => `BILL-${String(n).padStart(4, "0")}`;

const cents = (v: unknown) => Math.round(Number(v ?? 0) * 100);
export const billBalance = (b: { amount: unknown; paid: unknown }) => Math.max(0, cents(b.amount) - cents(b.paid)) / 100;

export type BillState = "cancelled" | "paid" | "overdue" | "partial" | "open";
export function billState(b: { status: "OPEN" | "CANCELLED"; amount: unknown; paid: unknown; dueDate: Date }, today: Date): BillState {
  if (b.status === "CANCELLED") return "cancelled";
  if (cents(b.paid) >= cents(b.amount)) return "paid";
  if (b.dueDate < today) return "overdue";
  return cents(b.paid) > 0 ? "partial" : "open";
}
export const BILL_STATE_LABELS: Record<BillState, string> = { open: "مستحقة", partial: "مسددة جزئياً", overdue: "متأخرة", paid: "مسددة", cancelled: "ملغاة" };
export const BILL_STATE_STYLES: Record<BillState, string> = {
  open: "bg-sky-50 text-sky-700 ring-sky-200", partial: "bg-violet-50 text-violet-700 ring-violet-200", overdue: "bg-rose-50 text-rose-700 ring-rose-200",
  paid: "bg-emerald-50 text-emerald-700 ring-emerald-200", cancelled: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};

/** شرائح أعمار الذمم حسب أيام التأخير عن الاستحقاق */
export const AGING_BUCKETS = ["غير مستحقة بعد", "1–30 يوماً", "31–60 يوماً", "61–90 يوماً", "أكثر من 90 يوماً"] as const;
export function agingBucket(dueDate: Date, today: Date): number {
  const late = Math.floor((today.getTime() - dueDate.getTime()) / 86_400_000);
  if (late <= 0) return 0;
  return late <= 30 ? 1 : late <= 60 ? 2 : late <= 90 ? 3 : 4;
}
