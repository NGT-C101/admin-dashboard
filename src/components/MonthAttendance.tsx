import { type AttendanceData, attendanceData, commitmentRate, monthSummary } from "@/lib/attendance";
import { DAY_MS, dateKey, minutesText, monthBounds } from "@/lib/time";

const WEEKDAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const STYLE: Record<string, string> = {
  present: "bg-emerald-50 text-emerald-800", absent: "bg-rose-50 text-rose-700", leave: "bg-sky-50 text-sky-800",
  mission: "bg-amber-50 text-amber-800",
  holiday: "bg-violet-50 text-violet-700", weekend: "bg-neutral-50 text-neutral-400", "not-yet": "bg-neutral-50 text-neutral-600",
  future: "text-neutral-300", "before-hire": "text-neutral-300",
};

// تقويم حضور شهر لموظف
export default async function MonthAttendance({ employee, month, data: given }: { employee: { id: string; hireDate: Date }; month: string; data?: AttendanceData }) {
  const { start, end } = monthBounds(month);
  const last = new Date(end.getTime() - DAY_MS);
  const data = given ?? await attendanceData([employee.id], start, last);
  const sum = monthSummary(employee, start, last, data);
  const rate = commitmentRate(sum);
  const cells: React.ReactNode[] = [];
  for (let i = 0; i < start.getUTCDay(); i++) cells.push(<div key={`p${i}`} />);
  for (let t = start.getTime(); t <= last.getTime(); t += DAY_MS) {
    const day = new Date(t);
    const st = data.state(employee, day);
    const ot = data.otOn.get(`${employee.id}|${dateKey(day)}`);
    cells.push(
      <div key={t} className={`rounded-lg p-1.5 min-h-16 text-[11px] leading-tight ${STYLE[st.kind]} ${day.getTime() === data.today.getTime() ? "ring-2 ring-brand-600" : ""}`}>
        <div className="font-bold text-xs">{day.getUTCDate()}</div>
        {st.kind === "present" ? (
          <div dir="ltr" className="text-right">{st.checkIn}{st.checkOut ? `–${st.checkOut}` : ""}
            {st.late > 0 && <div className="text-amber-700" dir="rtl">تأخير {minutesText(st.late)}</div>}
            {st.early > 0 && <div className="text-rose-600" dir="rtl">مبكر {minutesText(st.early)}</div>}
            {st.mission && <div className="text-amber-800" dir="rtl">{st.mission.kind === "REMOTE" ? "عن بُعد" : "مأمورية"}</div>}
          </div>
        ) : !["future", "before-hire", "weekend"].includes(st.kind) && <div>{st.label}</div>}
        {ot ? <div className="text-emerald-700">+{minutesText(ot)}</div> : null}
      </div>,
    );
  }
  const tiles: [string, string | number][] = [
    ["أيام العمل", sum.workdays], ["حضور", sum.present], ["مأمورية / عن بُعد", sum.mission], ["إجازة", sum.leave], ["غياب", sum.absent],
    ["تأخير", `${sum.lateCount} (${minutesText(sum.lateMinutes)})`], ["انصراف مبكر", `${sum.earlyCount} (${minutesText(sum.earlyMinutes)})`],
    ["ساعات العمل", minutesText(sum.workedMinutes)], ["عمل إضافي معتمد", minutesText(sum.overtimeMinutes)], ["الالتزام", rate === null ? "—" : `${rate}%`],
  ];
  return (
    <div className="card p-4 space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-sm">
        {tiles.map(([l, v]) => (
          <div key={l} className="rounded-lg bg-neutral-50 p-2"><div className="font-bold">{v}</div><div className="text-xs text-neutral-500">{l}</div></div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {WEEKDAYS.map((w) => <div key={w} className="text-center text-xs text-neutral-500 pb-1">{w}</div>)}
        {cells}
      </div>
      {sum.missingOut > 0 && <p className="text-xs text-amber-700">أيام بدون تسجيل انصراف: {sum.missingOut} — يمكن تقديم طلب تصحيح بصمة.</p>}
    </div>
  );
}
