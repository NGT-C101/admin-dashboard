// مواقيت الصلاة في الرياض (تقويم أم القرى) — تُحسب محلياً بلا إنترنت
import { CalculationMethod, Coordinates, PrayerTimes } from "adhan";

const RIYADH = new Coordinates(24.7136, 46.6753);
export const PRAYER_NAMES = { fajr: "الفجر", sunrise: "الشروق", dhuhr: "الظهر", asr: "العصر", maghrib: "المغرب", isha: "العشاء" } as const;
type Key = keyof typeof PRAYER_NAMES;

/** مواقيت اليوم + فجر الغد (لعدّاد الصلاة القادمة بعد العشاء) */
export function riyadhPrayers(now = new Date()) {
  const params = CalculationMethod.UmmAlQura();
  // التاريخ المحلي في الرياض (UTC+3) كتاريخ تقويمي
  const local = new Date(now.getTime() + 3 * 3600_000);
  const day = new Date(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const t = new PrayerTimes(RIYADH, day, params);
  const next = new PrayerTimes(RIYADH, new Date(day.getTime() + 86400000), params);
  const keys: Key[] = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"];
  return {
    today: keys.map((k) => ({ key: k, name: PRAYER_NAMES[k], at: t[k].toISOString() })),
    tomorrowFajr: next.fajr.toISOString(),
  };
}
