// الورديات — منطق خالص (بلا قاعدة بيانات): الألوان، التحقق من الأوقات، الأسبوع، التغطية، التوزيع الجماعي
import type { SwapStatus } from "@prisma/client";
import { DAY_MS, dateKey, hmToMinutes } from "./time";

export const SHIFT_COLORS: Record<string, { label: string; cls: string }> = {
  sky: { label: "أزرق", cls: "bg-sky-100 text-sky-900 ring-sky-300" },
  emerald: { label: "أخضر", cls: "bg-emerald-100 text-emerald-900 ring-emerald-300" },
  amber: { label: "برتقالي", cls: "bg-amber-100 text-amber-900 ring-amber-300" },
  violet: { label: "بنفسجي", cls: "bg-violet-100 text-violet-900 ring-violet-300" },
  rose: { label: "وردي", cls: "bg-rose-100 text-rose-900 ring-rose-300" },
  indigo: { label: "كحلي", cls: "bg-indigo-100 text-indigo-900 ring-indigo-300" },
};
export const shiftCls = (color: string) => (SHIFT_COLORS[color] ?? SHIFT_COLORS.sky).cls;
export const REST_CLS = "bg-neutral-100 text-neutral-500 ring-neutral-200";

export const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const MAX_SHIFT_MIN = 12 * 60;
// وردية صحيحة: وقتان بصيغة HH:MM، النهاية بعد البداية في اليوم نفسه، ولا تتجاوز 12 ساعة
export function shiftError(start: string, end: string) {
  if (!HM.test(start) || !HM.test(end)) return "اكتب الوقت بصيغة 24 ساعة مثل 08:00";
  const d = hmToMinutes(end) - hmToMinutes(start);
  if (d <= 0) return "يجب أن تنتهي الوردية بعد بدايتها في اليوم نفسه (الورديات الليلية العابرة لمنتصف الليل غير مدعومة)";
  if (d > MAX_SHIFT_MIN) return "لا تتجاوز الوردية 12 ساعة";
  return null;
}
export const shiftHours = (start: string, end: string) => Math.round(((hmToMinutes(end) - hmToMinutes(start)) / 60) * 10) / 10;

// بداية الأسبوع (الأحد) لأي يوم
export function weekStart(day: Date) {
  return new Date(day.getTime() - day.getUTCDay() * DAY_MS);
}
export const weekDays = (start: Date) => Array.from({ length: 7 }, (_, i) => new Date(start.getTime() + i * DAY_MS));

// أيام فترة تطابق أيام الأسبوع المختارة (0=الأحد … 6=السبت)
export function expandDates(from: Date, to: Date, weekdays: number[]) {
  const out: Date[] = [];
  for (let t = from.getTime(); t <= to.getTime(); t += DAY_MS) {
    const d = new Date(t);
    if (weekdays.includes(d.getUTCDay())) out.push(d);
  }
  return out;
}
export const MAX_BULK_DAYS = 62;

// التغطية: عدد المعيّنين لكل وردية في كل يوم، والأيام الناقصة عن الحد الأدنى
export function coverage(
  assignments: { date: Date; shiftId: string | null }[],
  shifts: { id: string; name: string; minStaff: number }[],
  days: Date[],
) {
  const count = new Map<string, number>();
  for (const a of assignments) if (a.shiftId) count.set(`${dateKey(a.date)}|${a.shiftId}`, (count.get(`${dateKey(a.date)}|${a.shiftId}`) ?? 0) + 1);
  const at = (day: Date, shiftId: string) => count.get(`${dateKey(day)}|${shiftId}`) ?? 0;
  const short: { day: Date; shift: { id: string; name: string }; have: number; need: number }[] = [];
  // الجمعة والسبت لا يُحتسب نقصهما إلا إذا وُزّع أحد على الوردية فيهما (أي أنها تعمل ذلك اليوم)
  const required = (d: Date, id: string) => ![5, 6].includes(d.getUTCDay()) || at(d, id) > 0;
  for (const d of days) for (const s of shifts) if (s.minStaff > 0 && required(d, s.id) && at(d, s.id) < s.minStaff) short.push({ day: d, shift: s, have: at(d, s.id), need: s.minStaff });
  return { at, short, required };
}

export const SWAP_LABELS: Record<SwapStatus, { label: string; cls: string }> = {
  PENDING_PEER: { label: "بانتظار الزميل", cls: "bg-gold-100 text-navy-900" },
  PENDING_APPROVAL: { label: "بانتظار الاعتماد", cls: "bg-sky-50 text-sky-800" },
  APPROVED: { label: "معتمد", cls: "bg-emerald-50 text-emerald-800" },
  REJECTED: { label: "مرفوض", cls: "bg-rose-50 text-rose-700" },
  DECLINED: { label: "اعتذر الزميل", cls: "bg-neutral-100 text-neutral-600" },
  CANCELLED: { label: "ملغى", cls: "bg-neutral-100 text-neutral-500" },
};
export const OPEN_SWAP: SwapStatus[] = ["PENDING_PEER", "PENDING_APPROVAL"];

// وصف مختصر لما في اليوم: وردية، أو راحة، أو الدوام العام
export type DayPlan = { kind: "shift"; name: string; code: string; start: string; end: string; color: string } | { kind: "rest" } | { kind: "default" };
export function planText(p: DayPlan, def: { start: string; end: string }) {
  if (p.kind === "rest") return "راحة";
  if (p.kind === "shift") return `${p.name} ${p.start}–${p.end}`;
  return `الدوام العام ${def.start}–${def.end}`;
}

// أيام الإجازات المعتمدة لكل موظف (مفتاح: الموظف|اليوم) — لاستبعادها من التغطية
export function leaveDaySet(leaves: { employeeId: string; startDate: Date; endDate: Date }[], from: Date, to: Date) {
  const set = new Set<string>();
  for (const l of leaves) {
    const a = Math.max(l.startDate.getTime(), from.getTime()), b = Math.min(l.endDate.getTime(), to.getTime());
    for (let t = a; t <= b; t += DAY_MS) set.add(`${l.employeeId}|${dateKey(new Date(t))}`);
  }
  return set;
}

// أثر غياب موظف (إجازة) على تغطية ورديات أيامه: الورديات التي ستنزل عن الحد الأدنى
export function leaveShortfall(
  employeeId: string,
  days: Date[],
  assignments: { employeeId: string; date: Date; shiftId: string | null }[],
  shifts: { id: string; name: string; minStaff: number }[],
  away: Set<string>,
) {
  const keys = new Set(days.map(dateKey));
  const out: { day: Date; shift: { id: string; name: string }; have: number; need: number }[] = [];
  for (const a of assignments) {
    if (a.employeeId !== employeeId || !a.shiftId || !keys.has(dateKey(a.date))) continue;
    const s = shifts.find((x) => x.id === a.shiftId);
    if (!s || s.minStaff <= 0) continue;
    const k = dateKey(a.date);
    const have = assignments.filter((o) => o.shiftId === s.id && dateKey(o.date) === k && o.employeeId !== employeeId && !away.has(`${o.employeeId}|${k}`)).length;
    if (have < s.minStaff) out.push({ day: a.date, shift: { id: s.id, name: s.name }, have, need: s.minStaff });
  }
  return out.sort((x, y) => x.day.getTime() - y.day.getTime());
}
