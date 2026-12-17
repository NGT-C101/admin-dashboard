import "server-only";
import type { Attendance, AttendanceMission, LeaveRequest } from "@prisma/client";
import { db } from "./db";
import { holidaySet, LEAVE_TYPE_LABELS } from "./leave";
import { getScheduleSettings, scheduleOn, type WorkSchedule } from "./schedule";
import { rosterMap, shiftSchedule } from "./shift-server";
import { DAY_MS, dateKey, hmToMinutes, isWeekend, riyadhHM, riyadhToday } from "./time";

export type Mission = Pick<AttendanceMission, "kind" | "startDate" | "endDate" | "startTime" | "endTime" | "place">;

export type DayState =
  | { kind: "weekend" | "holiday" | "future" | "before-hire"; label: string }
  | { kind: "leave"; label: string }
  | { kind: "mission"; label: string; mission: Mission; record?: Attendance }
  | {
    kind: "present"; label: string; checkIn: string; checkOut?: string; late: number; early: number; worked: number | null;
    record: Attendance; mission?: Mission;
  }
  | { kind: "absent" | "not-yet"; label: string };

export const MISSION_LABELS = { MISSION: "مأمورية", REMOTE: "عمل عن بُعد" } as const;

export function lateMinutes(checkIn: Date, s: WorkSchedule) {
  const m = hmToMinutes(riyadhHM(checkIn)) - hmToMinutes(s.start);
  return m > s.grace ? m : 0;
}
export function earlyMinutes(checkOut: Date, s: WorkSchedule, earlyGrace = 0) {
  const m = hmToMinutes(s.end) - hmToMinutes(riyadhHM(checkOut));
  return m > earlyGrace ? m : 0;
}
export function workedMinutes(r: Pick<Attendance, "checkIn" | "checkOut">) {
  return r.checkIn && r.checkOut ? Math.max(0, Math.round((r.checkOut.getTime() - r.checkIn.getTime()) / 60000)) : null;
}
// دقائق بعد نهاية الدوام (اقتراح عمل إضافي)
export function afterHoursMinutes(r: Pick<Attendance, "checkOut">, s: WorkSchedule) {
  if (!r.checkOut) return 0;
  return Math.max(0, hmToMinutes(riyadhHM(r.checkOut)) - hmToMinutes(s.end));
}
// المأمورية الجزئية تعفي من التأخير إذا بدأت قبل بداية الدوام، ومن الانصراف المبكر إذا انتهت بعد نهايته
const coversStart = (m: Mission | undefined, s: WorkSchedule) => !!m && (!m.startTime || hmToMinutes(m.startTime) <= hmToMinutes(s.start) + s.grace);
const coversEnd = (m: Mission | undefined, s: WorkSchedule) => !!m && (!m.endTime || hmToMinutes(m.endTime) >= hmToMinutes(s.end));

// حالة موظف في يوم معيّن
export function dayState(args: {
  day: Date; hireDate: Date; today: Date; schedule: WorkSchedule; holidays: Set<string>;
  record?: Attendance; leave?: Pick<LeaveRequest, "type">; mission?: Mission; earlyGrace?: number;
  trackingStart?: Date | null; // أول يوم اتسجّل فيه حضور على المنصة — قبله مفيش غياب
  roster?: "work" | "rest"; // من جدول الورديات: وردية معيّنة (يوم عمل ولو كان عطلة) أو راحة
}): DayState {
  const { day, hireDate, today, schedule, holidays, record, leave, mission, trackingStart } = args;
  if (record?.checkIn) {
    const late = coversStart(mission, schedule) ? 0 : lateMinutes(record.checkIn, schedule);
    const early = record.checkOut && !coversEnd(mission, schedule) && day.getTime() <= today.getTime()
      ? earlyMinutes(record.checkOut, schedule, args.earlyGrace) : 0;
    return {
      kind: "present", label: "حاضر", checkIn: riyadhHM(record.checkIn),
      checkOut: record.checkOut ? riyadhHM(record.checkOut) : undefined, late, early, worked: workedMinutes(record), record, mission,
    };
  }
  if (day < new Date(Date.UTC(hireDate.getUTCFullYear(), hireDate.getUTCMonth(), hireDate.getUTCDate()))) return { kind: "before-hire", label: "—" };
  if (args.roster === "rest") return { kind: "weekend", label: "راحة (جدول الورديات)" };
  if (args.roster !== "work" && isWeekend(day)) return { kind: "weekend", label: "عطلة أسبوعية" };
  if (args.roster !== "work" && holidays.has(dateKey(day))) return { kind: "holiday", label: "عطلة رسمية" };
  if (leave) return { kind: "leave", label: leave.type ? LEAVE_TYPE_LABELS[leave.type] : "إجازة" };
  if (mission) return { kind: "mission", label: MISSION_LABELS[mission.kind], mission, record };
  if (day > today) return { kind: "future", label: "—" };
  if (day.getTime() === today.getTime()) return { kind: "not-yet", label: "لم يسجّل بعد" };
  if (!trackingStart || day < trackingStart) return { kind: "before-hire", label: "—" };
  return { kind: "absent", label: "غائب" };
}

// بيانات الحضور لمجموعة موظفين في فترة
export async function attendanceData(employeeIds: string[], from: Date, to: Date) {
  const [records, leaves, missions, overtime, holidays, settings, first, roster] = await Promise.all([
    db.attendance.findMany({ where: { employeeId: { in: employeeIds }, date: { gte: from, lte: to } } }),
    db.leaveRequest.findMany({
      where: { employeeId: { in: employeeIds }, kind: "LEAVE", status: "APPROVED", startDate: { lte: to }, endDate: { gte: from } },
      select: { employeeId: true, type: true, startDate: true, endDate: true },
    }),
    db.attendanceMission.findMany({
      where: { employeeId: { in: employeeIds }, status: "APPROVED", startDate: { lte: to }, endDate: { gte: from } },
      select: { employeeId: true, kind: true, startDate: true, endDate: true, startTime: true, endTime: true, place: true },
    }),
    db.overtimeRequest.findMany({
      where: { employeeId: { in: employeeIds }, status: "APPROVED", date: { gte: from, lte: to } },
      select: { employeeId: true, date: true, approvedMinutes: true, minutes: true },
    }),
    holidaySet(from, to),
    getScheduleSettings(),
    db.attendance.aggregate({ _min: { date: true } }),
    rosterMap(employeeIds, from, to),
  ]);
  const rec = new Map(records.map((r) => [`${r.employeeId}|${dateKey(r.date)}`, r]));
  const leaveOn = (employeeId: string, day: Date) =>
    leaves.find((l) => l.employeeId === employeeId && l.startDate <= day && l.endDate >= day);
  const missionOn = (employeeId: string, day: Date) =>
    missions.find((m) => m.employeeId === employeeId && m.startDate <= day && m.endDate >= day);
  const otOn = new Map<string, number>();
  for (const o of overtime) {
    const k = `${o.employeeId}|${dateKey(o.date)}`;
    otOn.set(k, (otOn.get(k) ?? 0) + (o.approvedMinutes ?? o.minutes));
  }
  const today = riyadhToday();
  const entry = (employeeId: string, day: Date) => roster.get(`${employeeId}|${dateKey(day)}`);
  // الدوام الساري لموظف: ورديته في جدول الورديات، وإلا الدوام العام (أو دوام رمضان)
  const scheduleFor = (employeeId: string, day: Date) => shiftSchedule(entry(employeeId, day), settings) ?? scheduleOn(day, settings);
  return {
    rec, leaveOn, missionOn, otOn, holidays, settings, today, trackingStart: first._min.date, roster,
    schedule: scheduleOn(today, settings),
    scheduleOn: (day: Date) => scheduleOn(day, settings),
    scheduleFor,
    // حالة اليوم لموظف (اختصار لكل الصفحات)
    state(e: { id: string; hireDate: Date }, day: Date) {
      const r = entry(e.id, day);
      return dayState({
        day, hireDate: e.hireDate, today, schedule: scheduleFor(e.id, day), holidays, earlyGrace: settings.earlyGrace,
        record: rec.get(`${e.id}|${dateKey(day)}`), leave: leaveOn(e.id, day), mission: missionOn(e.id, day), trackingStart: first._min.date,
        roster: r ? (r.shift ? "work" : "rest") : undefined,
      });
    },
  };
}
export type AttendanceData = Awaited<ReturnType<typeof attendanceData>>;

export type MonthSummary = {
  workdays: number; present: number; absent: number; leave: number; mission: number;
  lateCount: number; lateMinutes: number; earlyCount: number; earlyMinutes: number;
  workedMinutes: number; missingOut: number; overtimeMinutes: number;
};

// ملخص فترة لموظف
export function monthSummary(e: { id: string; hireDate: Date }, from: Date, to: Date, data: AttendanceData): MonthSummary {
  const s: MonthSummary = {
    workdays: 0, present: 0, absent: 0, leave: 0, mission: 0, lateCount: 0, lateMinutes: 0, earlyCount: 0, earlyMinutes: 0,
    workedMinutes: 0, missingOut: 0, overtimeMinutes: 0,
  };
  // الملخص لحد النهارده بس (الإجازات المستقبلية بتظهر في التقويم ومش بتتحسب)
  const until = Math.min(to.getTime(), data.today.getTime());
  for (let t = from.getTime(); t <= until; t += DAY_MS) {
    const day = new Date(t);
    s.overtimeMinutes += data.otOn.get(`${e.id}|${dateKey(day)}`) ?? 0;
    const st = data.state(e, day);
    if (["weekend", "holiday", "future", "before-hire", "not-yet"].includes(st.kind)) continue;
    s.workdays++;
    if (st.kind === "present") {
      s.present++;
      if (st.late) { s.lateCount++; s.lateMinutes += st.late; }
      if (st.early) { s.earlyCount++; s.earlyMinutes += st.early; }
      if (st.worked !== null) s.workedMinutes += st.worked;
      else if (day.getTime() < data.today.getTime()) s.missingOut++;
    } else if (st.kind === "mission") s.mission++;
    else if (st.kind === "leave") s.leave++;
    else if (st.kind === "absent") s.absent++;
  }
  return s;
}

// نسبة الالتزام: (حضور + إجازة + مأمورية) ÷ أيام العمل
export const commitmentRate = (s: MonthSummary) => (s.workdays ? Math.round(((s.present + s.leave + s.mission) / s.workdays) * 100) : null);

export const STATE_STYLE: Record<string, string> = {
  present: "bg-emerald-50 text-emerald-700 ring-emerald-200", absent: "bg-rose-50 text-rose-700 ring-rose-200",
  leave: "bg-sky-50 text-sky-700 ring-sky-200", holiday: "bg-violet-50 text-violet-700 ring-violet-200",
  mission: "bg-amber-50 text-amber-800 ring-amber-200",
  weekend: "bg-neutral-100 text-neutral-500 ring-neutral-200", "not-yet": "bg-neutral-50 text-neutral-600 ring-neutral-200",
  future: "bg-neutral-50 text-neutral-400 ring-neutral-200", "before-hire": "bg-neutral-50 text-neutral-400 ring-neutral-200",
};

// اليوم الذي يُطلب له الإجازة بضغطة واحدة: اليوم إن لم يبدأ الموظف عمله وما زال الدوام قائماً، وإلا يوم العمل التالي
export async function quickLeaveDay(employeeId: string) {
  const today = riyadhToday();
  const [att, s] = await Promise.all([
    db.attendance.findUnique({ where: { employeeId_date: { employeeId, date: today } } }),
    getScheduleSettings(),
  ]);
  const until = new Date(today.getTime() + 40 * 86400000);
  const hol = await holidaySet(today, until);
  const ok = (d: Date) => !isWeekend(d) && !hol.has(dateKey(d));
  const endToday = hmToMinutes(scheduleOn(today, s).end);
  if (ok(today) && !att?.checkIn && hmToMinutes(riyadhHM(new Date())) < endToday) return today;
  for (let d = new Date(today.getTime() + 86400000); d <= until; d = new Date(d.getTime() + 86400000)) if (ok(d)) return d;
  return null;
}

