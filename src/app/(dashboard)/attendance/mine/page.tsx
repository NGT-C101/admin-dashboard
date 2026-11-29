import Link from "next/link";
import { redirect } from "next/navigation";
import AttendanceWidget from "@/components/AttendanceWidget";
import MonthAttendance from "@/components/MonthAttendance";
import { CorrectionForm, MissionForm, OvertimeForm, RequestCard, type ReqRow, correctionRow, missionRow, overtimeRow } from "@/components/attendance/parts";
import Collapsible from "@/components/ui/Collapsible";
import { MonthField } from "@/components/ui/DateField";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getScheduleSettings, scheduleOn } from "@/lib/schedule";
import { currentMonthKey, dateKey, monthLabel, riyadhToday } from "@/lib/time";

export const metadata = { title: "حضوري وطلباتي" };
const shift = (m: string, d: number) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo - 1 + d, 1)).toISOString().slice(0, 7); };

// الخدمة الذاتية: تسجيل الحضور، تقويمي، وطلبات التصحيح والمأمورية والعمل الإضافي
export default async function MyAttendance({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await requireUser();
  if (!user.employeeId) redirect("/");
  const e = await db.employee.findUnique({ where: { id: user.employeeId }, select: { id: true, fullName: true, hireDate: true, status: true } });
  if (!e) redirect("/");
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : currentMonthKey();
  const INC = { employee: { select: { id: true, fullName: true } }, decidedBy: { select: { name: true } } } as const;
  const [corr, mis, ot, settings] = await Promise.all([
    db.attendanceCorrection.findMany({ where: { employeeId: e.id }, include: INC, orderBy: { createdAt: "desc" }, take: 20 }),
    db.attendanceMission.findMany({ where: { employeeId: e.id }, include: INC, orderBy: { createdAt: "desc" }, take: 20 }),
    db.overtimeRequest.findMany({ where: { employeeId: e.id }, include: INC, orderBy: { createdAt: "desc" }, take: 20 }),
    getScheduleSettings(),
  ]);
  const rows: ReqRow[] = [...corr.map(correctionRow), ...mis.map(missionRow), ...ot.map(overtimeRow)]
    .map((r) => ({ ...r, canCancel: true }))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const today = riyadhToday();
  const sched = scheduleOn(today, settings);
  const active = e.status !== "TERMINATED";

  return (
    <div className="space-y-6">
      <PageHeader title="حضوري وطلباتي" crumbs={[{ label: "خدماتي", href: "/me" }, { label: "الحضور" }]} />
      {active && <AttendanceWidget employeeId={e.id} />}
      {sched.ramadan && <p className="card p-3 text-sm text-navy-900">دوام رمضان مُفعَّل اليوم: من <span dir="ltr">{sched.start}</span> إلى <span dir="ltr">{sched.end}</span>.</p>}

      {active && (
        <div className="space-y-3">
          <Collapsible label="نسيت البصمة؟ طلب تصحيح"><CorrectionForm today={dateKey(today)} /></Collapsible>
          <Collapsible label="طلب مأمورية أو عمل عن بُعد"><MissionForm today={dateKey(today)} /></Collapsible>
          <Collapsible label="طلب عمل إضافي"><OvertimeForm today={dateKey(today)} /></Collapsible>
        </div>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <h2 className="text-lg font-semibold ml-2">تقويم حضوري — {monthLabel(month)}</h2>
          <Link href={`/attendance/mine?month=${shift(month, -1)}`} className="btn-secondary !py-1.5">→ السابق</Link>
          <form className="flex items-end gap-2"><MonthField name="month" defaultValue={month} /><button className="btn-secondary !py-1.5">عرض</button></form>
          <Link href={`/attendance/mine?month=${shift(month, 1)}`} className="btn-secondary !py-1.5">التالي ←</Link>
        </div>
        <MonthAttendance employee={e} month={month} />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">طلباتي</h2>
        <div className="card">
          {rows.length === 0 ? <p className="p-6 text-center text-neutral-500">لا توجد طلبات</p>
            : <ul className="divide-y divide-neutral-100">{rows.map((r) => <RequestCard key={`${r.kind}${r.id}`} r={r} showEmployee={false} />)}</ul>}
        </div>
      </section>
    </div>
  );
}
