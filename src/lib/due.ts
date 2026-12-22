// لون موعد التسليم يتدرج حسب الأيام المتبقية (بتوقيت الرياض): أخضر ← أصفر ← برتقالي ← أحمر
import { DAY_MS, riyadhToday } from "@/lib/time";

export type DueTone = "ok" | "near" | "soon" | "today" | "late";

export function dueDays(due: Date, now = new Date()) {
  return Math.round((riyadhToday(due).getTime() - riyadhToday(now).getTime()) / DAY_MS);
}

export function dueTone(days: number): DueTone {
  if (days < 0) return "late";
  if (days === 0) return "today";
  if (days <= 2) return "soon";
  if (days <= 7) return "near";
  return "ok";
}

const n = (x: number) => (x === 1 ? "يوم واحد" : x === 2 ? "يومان" : x <= 10 ? `${x} أيام` : `${x} يوماً`);

export function dueLabel(days: number) {
  if (days < 0) return `متأخر ${n(-days)}`;
  if (days === 0) return "الموعد اليوم";
  if (days === 1) return "الموعد غداً";
  return `باقٍ ${n(days)}`;
}
