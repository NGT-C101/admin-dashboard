import { CheckCircle2, Clock } from "lucide-react";
import AttendanceButtons from "@/components/AttendanceButtons";
import { lateMinutes, quickLeaveDay } from "@/lib/attendance";
import { db } from "@/lib/db";
import { formatDate, formatDateLong } from "@/lib/format";
import { getScheduleSettings, scheduleOn } from "@/lib/schedule";
import { rosterMap, shiftSchedule } from "@/lib/shift-server";
import { dateKey, isWeekend, minutesText, riyadhHM, riyadhToday } from "@/lib/time";

// بطاقة تسجيل الحضور والانصراف للموظف
export default async function AttendanceWidget({ employeeId }: { employeeId: string }) {
  const today = riyadhToday();
  const [r, settings, roster] = await Promise.all([
    db.attendance.findUnique({ where: { employeeId_date: { employeeId, date: today } } }),
    getScheduleSettings(),
    rosterMap([employeeId], today, today),
  ]);
  const entry = roster.get(`${employeeId}|${dateKey(today)}`);
  const shift = shiftSchedule(entry, settings);
  const s = shift ?? scheduleOn(today, settings);
  const rest = !!entry && !entry.shift;
  const late = r?.checkIn ? lateMinutes(r.checkIn, s) : 0;
  const [openPerm, leaveDay] = await Promise.all([
    db.leaveRequest.findFirst({ where: { employeeId, kind: "PERMISSION", startDate: today, endTime: null, status: "PENDING" }, select: { startTime: true } }),
    quickLeaveDay(employeeId),
  ]);
  const leaveReq = leaveDay ? await db.leaveRequest.findFirst({
    where: { employeeId, kind: "LEAVE", status: { in: ["PENDING", "APPROVED"] }, startDate: { lte: leaveDay }, endDate: { gte: leaveDay } }, select: { id: true },
  }) : null;
  return (
    <div className="card p-5 flex flex-wrap items-center gap-5">
      <div className="size-12 rounded-2xl bg-navy-800 text-gold-300 flex items-center justify-center" aria-hidden="true"><Clock size={24} /></div>
      <div className="flex-1 min-w-48">
        <div className="font-semibold">حضوري اليوم — {formatDate(today)}</div>
        <div className="text-sm text-neutral-600">
          {rest ? "اليوم راحة حسب جدول الورديات" : <>{shift ? `وردية ${shift.shift}: ` : "الدوام "}من <span dir="ltr">{s.start}</span> إلى <span dir="ltr">{s.end}</span>{!shift && isWeekend(today) && " · اليوم عطلة أسبوعية"}</>}
        </div>
      </div>
      {r?.checkIn && (
        <div className="flex gap-6">
          <div>
            <div className="text-xs text-neutral-600">الحضور</div>
            <div dir="ltr" className="text-right text-xl font-bold tabular-nums">{riyadhHM(r.checkIn)}</div>
          </div>
          {r.checkOut && (
            <div>
              <div className="text-xs text-neutral-600">الانصراف</div>
              <div dir="ltr" className="text-right text-xl font-bold tabular-nums">{riyadhHM(r.checkOut)}</div>
            </div>
          )}
          <span className={`self-center rounded-full px-3 py-1 text-xs font-semibold ${late > 0 ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}>
            {late > 0 ? `تأخير ${minutesText(late)}` : "في الموعد"}
          </span>
        </div>
      )}
      {r?.checkOut && (
        <span className="inline-flex items-center gap-1.5 text-sm text-emerald-800 font-semibold"><CheckCircle2 size={18} /> تم تسجيل الحضور والانصراف</span>
      )}
      <AttendanceButtons
        checkedIn={!!r?.checkIn} checkedOut={!!r?.checkOut} permissionSince={openPerm?.startTime ?? null}
        leaveDayLabel={leaveDay ? formatDateLong(leaveDay) : null} leaveRequested={!!leaveReq}
      />
    </div>
  );
}
