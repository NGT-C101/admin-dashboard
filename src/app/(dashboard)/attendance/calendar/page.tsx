import Link from "next/link";
import { notFound } from "next/navigation";
import EmployeeAvatar from "@/components/EmployeeAvatar";
import MonthAttendance from "@/components/MonthAttendance";
import { MonthField } from "@/components/ui/DateField";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { attendanceData, commitmentRate, monthSummary } from "@/lib/attendance";
import { db } from "@/lib/db";
import { DAY_MS, currentMonthKey, dateKey, minutesText, monthBounds, monthLabel } from "@/lib/time";

export const metadata = { title: "السجل الشهري للحضور" };

// خلية المصفوفة: حرف ولون لكل حالة
const CELL: Record<string, [string, string]> = {
  present: ["ح", "bg-emerald-500 text-white"], late: ["ت", "bg-amber-500 text-white"], absent: ["غ", "bg-rose-600 text-white"],
  leave: ["إ", "bg-sky-500 text-white"], mission: ["م", "bg-gold-500 text-navy-950"], holiday: ["ر", "bg-violet-200 text-violet-800"],
  weekend: ["", "bg-neutral-100"], "not-yet": ["·", "bg-neutral-100 text-neutral-500"], future: ["", "bg-white"], "before-hire": ["", "bg-white"],
};
const LEGEND: [string, string][] = [["present", "حاضر"], ["late", "متأخر"], ["absent", "غائب"], ["leave", "إجازة"], ["mission", "مأمورية / عن بُعد"], ["holiday", "عطلة رسمية"]];
const shift = (m: string, d: number) => { const [y, mo] = m.split("-").map(Number); const t = new Date(Date.UTC(y, mo - 1 + d, 1)); return t.toISOString().slice(0, 7); };

export default async function AttendanceCalendar({ searchParams }: { searchParams: Promise<{ month?: string; emp?: string }> }) {
  await requireSection("attendance");
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : currentMonthKey();
  const { start, end } = monthBounds(month);
  const last = new Date(end.getTime() - DAY_MS);
  const emps = await db.employee.findMany({
    where: { status: { not: "TERMINATED" } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, jobTitle: true, hireDate: true },
  });
  const data = await attendanceData(emps.map((e) => e.id), start, last);
  const days: Date[] = [];
  for (let t = start.getTime(); t <= last.getTime(); t += DAY_MS) days.push(new Date(t));
  const link = (m: string, emp?: string) => `/attendance/calendar?${new URLSearchParams({ month: m, ...(emp ? { emp } : {}) })}`;
  const emp = sp.emp ? emps.find((e) => e.id === sp.emp) : undefined;
  if (sp.emp && !emp) notFound();

  return (
    <div className="space-y-6">
      <PageHeader title={emp ? `سجل ${emp.fullName}` : "السجل الشهري"} crumbs={[{ label: "الحضور والانصراف", href: "/attendance/today" }, { label: "السجل الشهري", href: emp ? link(month) : undefined }, ...(emp ? [{ label: emp.fullName }] : [])]} />
      <div className="flex flex-wrap items-center gap-2">
        <Link href={link(shift(month, -1), emp?.id)} className="btn-secondary !py-1.5">→ الشهر السابق</Link>
        <form className="flex items-end gap-2">{emp && <input type="hidden" name="emp" value={emp.id} />}<MonthField name="month" defaultValue={month} /><button className="btn-secondary !py-1.5">عرض</button></form>
        <Link href={link(shift(month, 1), emp?.id)} className="btn-secondary !py-1.5">الشهر التالي ←</Link>
        <span className="text-sm font-semibold text-gold-300 mr-2">{monthLabel(month)}</span>
      </div>

      {emp ? (
        <div className="space-y-3">
          <div className="flex items-center gap-3 text-navy-100"><EmployeeAvatar name={emp.fullName} /><div><div className="font-semibold text-white">{emp.fullName}</div><div className="text-sm">{emp.jobTitle}</div></div></div>
          <MonthAttendance employee={emp} month={month} data={data} />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-3 text-xs text-navy-100">
            {LEGEND.map(([k, l]) => <span key={k} className="flex items-center gap-1.5"><span className={`inline-flex size-5 items-center justify-center rounded text-[10px] font-bold ${CELL[k][1]}`}>{CELL[k][0]}</span>{l}</span>)}
          </div>
          <div className="card overflow-x-auto p-0">
            <table className="border-separate border-spacing-0.5 text-[11px]">
              <thead>
                <tr>
                  <th className="sticky right-0 z-10 bg-white p-2 text-right text-xs font-semibold min-w-44">الموظف</th>
                  {days.map((d) => (
                    <th key={d.getTime()} className={`w-7 p-0.5 text-center font-normal ${d.getUTCDay() >= 5 ? "text-neutral-300" : "text-neutral-500"} ${d.getTime() === data.today.getTime() ? "text-brand-700 font-bold" : ""}`}>{d.getUTCDate()}</th>
                  ))}
                  <th className="p-2 text-xs font-semibold">الالتزام</th>
                </tr>
              </thead>
              <tbody>
                {emps.map((e) => {
                  const s = monthSummary(e, start, last, data);
                  const rate = commitmentRate(s);
                  return (
                    <tr key={e.id}>
                      <td className="sticky right-0 z-10 bg-white p-1.5"><Link href={link(month, e.id)} className="link text-xs font-medium">{e.fullName}</Link></td>
                      {days.map((d) => {
                        const st = data.state(e, d);
                        const key = st.kind === "present" ? (st.late ? "late" : st.mission ? "mission" : "present") : st.kind;
                        const [ch, cls] = CELL[key] ?? ["", ""];
                        const tip = `${dateKey(d)} — ${st.label}${st.kind === "present" ? ` ${st.checkIn}${st.checkOut ? `–${st.checkOut}` : ""}${st.late ? ` (تأخير ${minutesText(st.late)})` : ""}` : ""}`;
                        return <td key={d.getTime()} title={tip} className={`h-7 w-7 rounded text-center align-middle font-bold ${cls}`}>{ch}</td>;
                      })}
                      <td className={`px-2 text-xs font-semibold tabular-nums ${rate === null ? "text-neutral-400" : rate >= 95 ? "text-emerald-700" : rate >= 85 ? "text-amber-700" : "text-rose-600"}`}>{rate === null ? "—" : `${rate}%`}</td>
                    </tr>
                  );
                })}
                {emps.length === 0 && <tr><td colSpan={days.length + 2} className="py-10 text-center text-neutral-500">لا يوجد موظفون</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-navy-200">مرّر المؤشر على أي يوم لعرض التفاصيل، واضغط اسم الموظف لعرض تقويمه الكامل.</p>
        </>
      )}
    </div>
  );
}
