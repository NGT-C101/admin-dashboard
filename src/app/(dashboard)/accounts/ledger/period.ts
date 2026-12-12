import { dateKey, parseDateKey, riyadhToday } from "@/lib/time";

const isKey = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
/** الفترة من رابط الصفحة: الافتراضي من أول السنة حتى اليوم */
export function periodOf(sp: { from?: string; to?: string }) {
  const today = riyadhToday();
  const from = isKey(sp.from) ? parseDateKey(sp.from!) : new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
  const to = isKey(sp.to) ? parseDateKey(sp.to!) : today;
  return { from, to, query: `?from=${dateKey(from)}&to=${dateKey(to)}` };
}
