// تحية حسب الوقت (بتوقيت الرياض في الخادم، وبوقت الجهاز في صفحة الدخول)
export type DayPart = "morning" | "day" | "evening";

export function dayPart(hour: number): DayPart {
  if (hour >= 4 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "day";
  return "evening";
}

export const GREETING: Record<DayPart, string> = {
  morning: "صباح الخير",
  day: "طاب يومك",
  evening: "مساء الخير",
};

export function riyadhHour(d = new Date()) {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Riyadh" }).format(d)) % 24;
}
