// من لم يحضر اليوم: للتوزيع التلقائي وتنبيه معاملات الغائبين
// الغائب = يوم عمل، ولا إجازة معتمدة ولا مأمورية، ولم يسجّل حضوراً بعد مرور ساعة على بداية الدوام (بعد السماح)،
// وهو ممن يسجّلون الحضور فعلاً (له تسجيل خلال آخر 14 يوماً) — حتى لا يُستبعد من لا يستخدم الحضور أصلاً
import "server-only";
import { attendanceData } from "@/lib/attendance";
import { db } from "@/lib/db";
import { DAY_MS, hmToMinutes, riyadhHM, riyadhToday } from "@/lib/time";

export const ABSENT_AFTER_MIN = 60;

export async function absentEmployeeIds(employees: { id: string; hireDate: Date }[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (!employees.length) return out;
  const today = riyadhToday();
  const data = await attendanceData(employees.map((e) => e.id), today, today);
  const s = data.schedule;
  if (hmToMinutes(riyadhHM(new Date())) < hmToMinutes(s.start) + s.grace + ABSENT_AFTER_MIN) return out;
  const users = new Set((await db.attendance.groupBy({
    by: ["employeeId"], where: { employeeId: { in: employees.map((e) => e.id) }, date: { gte: new Date(today.getTime() - 14 * DAY_MS), lt: today } },
  })).map((r) => r.employeeId));
  for (const e of employees) if (users.has(e.id) && data.state(e, today).kind === "not-yet") out.add(e.id);
  return out;
}
