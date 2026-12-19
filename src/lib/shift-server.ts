import "server-only";
// الورديات على الخادم: جدول موظفين في فترة، والدوام الساري لموظف في يوم
import { db } from "./db";
import type { ScheduleSettings, WorkSchedule } from "./schedule";
import { type DayPlan, leaveDaySet, leaveShortfall } from "./shifts";
import { DAY_MS, dateKey } from "./time";

export type RosterEntry = { shiftId: string | null; shift: { name: string; code: string; start: string; end: string; grace: number | null; color: string } | null };

export async function rosterMap(employeeIds: string[], from: Date, to: Date) {
  if (!employeeIds.length) return new Map<string, RosterEntry>();
  const rows = await db.shiftAssignment.findMany({
    where: { employeeId: { in: employeeIds }, date: { gte: from, lte: to } },
    select: { employeeId: true, date: true, shiftId: true, shift: { select: { name: true, code: true, start: true, end: true, grace: true, color: true } } },
  });
  return new Map(rows.map((r) => [`${r.employeeId}|${dateKey(r.date)}`, { shiftId: r.shiftId, shift: r.shift }]));
}

// الدوام من الوردية (إن وُجدت) — وإلا undefined ليُستخدم الدوام العام
export function shiftSchedule(entry: RosterEntry | undefined, settings: Pick<ScheduleSettings, "grace">): (WorkSchedule & { ramadan: boolean; shift: string }) | undefined {
  if (!entry?.shift) return undefined;
  return { start: entry.shift.start, end: entry.shift.end, grace: entry.shift.grace ?? settings.grace, ramadan: false, shift: entry.shift.name };
}

export function dayPlan(entry: RosterEntry | undefined): DayPlan {
  if (!entry) return { kind: "default" };
  if (!entry.shift) return { kind: "rest" };
  return { kind: "shift", name: entry.shift.name, code: entry.shift.code, start: entry.shift.start, end: entry.shift.end, color: entry.shift.color };
}

// أثر طلبات إجازة معلّقة على تغطية الورديات: لكل طلب، الورديات التي ستنزل عن حدها الأدنى إن اعتُمد
export async function leaveCoverageImpact(reqs: { id: string; employeeId: string; startDate: Date; endDate: Date }[]) {
  const out = new Map<string, ReturnType<typeof leaveShortfall>>();
  if (!reqs.length) return out;
  const from = new Date(Math.min(...reqs.map((r) => r.startDate.getTime())));
  const to = new Date(Math.max(...reqs.map((r) => r.endDate.getTime())));
  const shifts = await db.shift.findMany({ where: { active: true, minStaff: { gt: 0 } }, select: { id: true, name: true, minStaff: true } });
  if (!shifts.length) return out;
  const [assigns, approved] = await Promise.all([
    db.shiftAssignment.findMany({ where: { date: { gte: from, lte: to }, shiftId: { in: shifts.map((s) => s.id) } }, select: { employeeId: true, date: true, shiftId: true } }),
    db.leaveRequest.findMany({ where: { kind: "LEAVE", status: "APPROVED", startDate: { lte: to }, endDate: { gte: from } }, select: { employeeId: true, startDate: true, endDate: true } }),
  ]);
  const away = leaveDaySet(approved, from, to);
  for (const r of reqs) {
    const days: Date[] = [];
    for (let t = r.startDate.getTime(); t <= r.endDate.getTime(); t += DAY_MS) days.push(new Date(t));
    const short = leaveShortfall(r.employeeId, days, assigns, shifts, away);
    if (short.length) out.set(r.id, short);
  }
  return out;
}
