// القاعات والمستلزمات — منطق خالص: التحقق من الحجز والتعارض، التكرار الأسبوعي، شبكة اليوم، المخزون وإعادة الطلب
import type { SupplyCategory, SupplyMoveKind, SupplyRequestStatus } from "@prisma/client";
import { DAY_MS } from "./time";

export const roomBookingNumber = (n: number) => `MR-${String(n).padStart(4, "0")}`;
export const supplyRequestNumber = (n: number) => `SR-${String(n).padStart(4, "0")}`;

// ساعات الحجز المسموحة (بتوقيت السعودية) — شبكة اليوم تعرضها
export const DAY_START = 7, DAY_END = 22;
export const MIN_MINUTES = 15, MAX_MINUTES = 8 * 60, MAX_WEEKS = 12;

/** التحقق من وقت الحجز: start/end بالدقائق من بداية اليوم */
export function bookingError(startMin: number, endMin: number, startsAt: Date, now: Date) {
  if (!Number.isInteger(startMin) || !Number.isInteger(endMin)) return "حدد وقت البداية والنهاية";
  if (endMin <= startMin) return "وقت النهاية بعد البداية";
  if (startMin < DAY_START * 60 || endMin > DAY_END * 60) return `الحجز بين ${DAY_START}:00 و${DAY_END}:00`;
  const d = endMin - startMin;
  if (d < MIN_MINUTES) return `أقل مدة للحجز ${MIN_MINUTES} دقيقة`;
  if (d > MAX_MINUTES) return "أطول مدة للحجز 8 ساعات";
  if (startsAt.getTime() < now.getTime() - 5 * 60000) return "لا يمكن الحجز في وقت مضى";
  return null;
}

export const overlaps = (a: { startsAt: Date; endsAt: Date }, b: { startsAt: Date; endsAt: Date }) => a.startsAt < b.endsAt && b.startsAt < a.endsAt;

/** تواريخ التكرار الأسبوعي: اليوم نفسه ثم كل أسبوع (weeks مرات إجمالاً) */
export function weeklyDays(day: Date, weeks: number) {
  const n = Math.max(1, Math.min(MAX_WEEKS, Math.floor(weeks) || 1));
  return Array.from({ length: n }, (_, i) => new Date(day.getTime() + i * 7 * DAY_MS));
}

/** موضع الحجز في شبكة اليوم بالنسبة المئوية */
export function slotBox(startMin: number, endMin: number) {
  const span = (DAY_END - DAY_START) * 60;
  const s = Math.max(startMin, DAY_START * 60) - DAY_START * 60, e = Math.min(endMin, DAY_END * 60) - DAY_START * 60;
  return { start: (s / span) * 100, size: (Math.max(e - s, 0) / span) * 100 };
}

/** نسبة إشغال القاعات: دقائق الحجز ÷ (عدد القاعات × ساعات العمل × الأيام) */
export function utilization(bookedMinutes: number, rooms: number, days: number, hoursPerDay = 8) {
  const cap = rooms * days * hoursPerDay * 60;
  return cap > 0 ? Math.min(100, Math.round((bookedMinutes / cap) * 100)) : 0;
}

export const SUPPLY_CAT_LABELS: Record<SupplyCategory, string> = { STATIONERY: "قرطاسية", PRINTING: "أحبار وورق طباعة", HOSPITALITY: "ضيافة", CLEANING: "نظافة", OTHER: "أخرى" };
export const MOVE_LABELS: Record<SupplyMoveKind, string> = { IN: "إضافة", OUT: "صرف", ADJUST: "تسوية جرد" };
export const SR_LABELS: Record<SupplyRequestStatus, string> = { PENDING: "بانتظار الصرف", ISSUED: "تم الصرف", REJECTED: "مرفوض", CANCELLED: "ملغى" };
export const SR_STYLES: Record<SupplyRequestStatus, string> = {
  PENDING: "bg-amber-50 text-amber-800 ring-1 ring-amber-200", ISSUED: "bg-emerald-50 text-emerald-800", REJECTED: "bg-rose-50 text-rose-700", CANCELLED: "bg-neutral-100 text-neutral-500",
};

export const isLow = (i: { stock: number; minStock: number }) => i.minStock > 0 && i.stock <= i.minStock;
/** الكمية المقترحة للشراء: المحددة، وإلا ما يرفع الرصيد إلى ضعف حد الطلب */
export const suggestQty = (i: { stock: number; minStock: number; reorderQty: number | null }) => i.reorderQty ?? Math.max(i.minStock * 2 - i.stock, 1);

/** خطة الصرف: لكل بند المطلوب أو المتوفر أيهما أقل (أو الكمية التي حددها المسؤول بشرط ألا تتجاوزهما) */
export function issuePlan(lines: { itemId: string; qty: number }[], stock: Map<string, number>, override?: Map<string, number>) {
  return lines.map((l) => {
    const avail = Math.max(stock.get(l.itemId) ?? 0, 0);
    const want = override?.has(l.itemId) ? Math.max(0, Math.floor(override.get(l.itemId)!)) : l.qty;
    return { itemId: l.itemId, issued: Math.min(want, l.qty, avail) };
  });
}
