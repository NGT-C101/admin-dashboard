import "server-only";
// الورديات على الخادم: جدول موظفين في فترة، والدوام الساري لموظف في يوم
import { db } from "./db";
import type { ScheduleSettings, WorkSchedule } from "./schedule";
import type { DayPlan } from "./shifts";
import { dateKey } from "./time";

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
