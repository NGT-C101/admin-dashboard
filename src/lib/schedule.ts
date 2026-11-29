import "server-only";
import { db } from "./db";
import { dateKey } from "./time";

// مواعيد الدوام (من الأحد إلى الخميس) — دوام واحد للجميع، مع دوام خاص لشهر رمضان
export type WorkSchedule = { start: string; end: string; grace: number };
export type RamadanPeriod = { from: string; to: string }; // YYYY-MM-DD
export type ScheduleSettings = WorkSchedule & {
  ramadan: { start: string; end: string; periods: RamadanPeriod[] };
  earlyGrace: number; // دقائق السماح للانصراف المبكر
  overtimeMinMinutes: number; // أقل مدة بعد نهاية الدوام تُقترح كعمل إضافي
};
export const DEFAULT_SCHEDULE: ScheduleSettings = {
  start: "08:00", end: "17:00", grace: 15, earlyGrace: 0, overtimeMinMinutes: 30,
  ramadan: { start: "10:00", end: "15:00", periods: [] },
};
const KEY = "work-schedule";

export async function getScheduleSettings(): Promise<ScheduleSettings> {
  const row = await db.appMeta.findUnique({ where: { key: KEY } });
  try {
    const v = row ? JSON.parse(row.value) : {};
    return { ...DEFAULT_SCHEDULE, ...v, ramadan: { ...DEFAULT_SCHEDULE.ramadan, ...(v.ramadan ?? {}) } };
  } catch {
    return DEFAULT_SCHEDULE;
  }
}
// الدوام العادي (للتوافق مع الأجزاء القديمة)
export async function getSchedule(): Promise<WorkSchedule> {
  const s = await getScheduleSettings();
  return { start: s.start, end: s.end, grace: s.grace };
}
export async function saveScheduleSettings(s: ScheduleSettings) {
  const value = JSON.stringify(s);
  await db.appMeta.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}

export function isRamadan(day: Date, s: ScheduleSettings) {
  const k = dateKey(day);
  return s.ramadan.periods.some((p) => p.from <= k && k <= p.to);
}
// الدوام الساري في يوم معيّن
export function scheduleOn(day: Date, s: ScheduleSettings): WorkSchedule & { ramadan: boolean } {
  return isRamadan(day, s)
    ? { start: s.ramadan.start, end: s.ramadan.end, grace: s.grace, ramadan: true }
    : { start: s.start, end: s.end, grace: s.grace, ramadan: false };
}
