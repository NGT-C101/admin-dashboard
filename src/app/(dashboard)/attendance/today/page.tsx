import Link from "next/link";
import EmployeeAvatar from "@/components/EmployeeAvatar";
import AttendanceWidget from "@/components/AttendanceWidget";
import AutoRefresh from "@/components/attendance/AutoRefresh";
import { ArrivalChart, Ring, SOURCE_LABELS, StateBadge, kpiTile } from "@/components/attendance/parts";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { MISSION_LABELS, attendanceData } from "@/lib/attendance";
import { db } from "@/lib/db";
import { formatDateLong } from "@/lib/format";
import { DAY_MS, dateKey, minutesText, parseDateKey, riyadhHM, riyadhToday } from "@/lib/time";
import { linkMyEmployee, saveAttendance } from "../actions";

export const metadata = { title: "لوحة الحضور اليوم" };

const FILTERS: [string, string][] = [
  ["all", "الكل"], ["present", "حاضر"], ["late", "متأخر"], ["early", "انصرف مبكراً"], ["mission", "مأمورية / عن بُعد"],
  ["leave", "إجازة"], ["absent", "غائب"], ["not-yet", "لم يسجّل بعد"], ["open", "لم يسجّل الانصراف"],
];

export default async function AttendanceToday({ searchParams }: { searchParams: Promise<{ date?: string; f?: string }> }) {
  const user = await requireSection("attendance");
  const sp = await searchParams;
  const canEdit = can(user, "attendance", "EDIT");
  const emps = await db.employee.findMany({
    where: { status: { not: "TERMINATED" } }, orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, jobTitle: true, hireDate: true, orgDepartment: true },
  });
  const today = riyadhToday();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? parseDateKey(sp.date!) : today;
  const isToday = day.getTime() === today.getTime();
  const data = await attendanceData(emps.map((e) => e.id), day, day);
  const sched = data.scheduleOn(day);
  const all = emps.map((e) => ({ e, st: data.state(e, day) }));
  const is = (k: string) => all.filter((r) => r.st.kind === k);
  const present = is("present");
  const late = present.filter((r) => r.st.kind === "present" && r.st.late > 0);
  const early = present.filter((r) => r.st.kind === "present" && r.st.early > 0);
  const open = present.filter((r) => r.st.kind === "present" && !r.st.checkOut);
  const missions = [...is("mission"), ...present.filter((r) => r.st.kind === "present" && r.st.mission)];
  const expected = all.filter((r) => !["weekend", "holiday", "before-hire", "future"].includes(r.st.kind)).length;
  const attendRate = expected ? Math.round(((present.length + is("mission").length + is("leave").length) / expected) * 100) : null;
  const f = sp.f ?? "all";
  const rows = f === "late" ? late : f === "early" ? early : f === "open" ? open : f === "mission" ? missions : f === "all" ? all : is(f);
  const nav = (d: number) => `/attendance/today?date=${dateKey(new Date(day.getTime() + d * DAY_MS))}`;
  const q = (k: string) => `/attendance/today?${new URLSearchParams({ ...(sp.date ? { date: sp.date } : {}), ...(k !== "all" ? { f: k } : {}) })}`;
  const count: Record<string, number> = {
    all: all.length, present: present.length, late: late.length, early: early.length, mission: missions.length,
    leave: is("leave").length, absent: is("absent").length, "not-yet": is("not-yet").length, open: open.length,
  };
  const myEmp = user.employeeId ? emps.find((e) => e.id === user.employeeId) : null;
  const unlinked = !user.employeeId && user.isAdmin ? await db.employee.findMany({ where: { userId: null, status: { not: "TERMINATED" } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, jobTitle: true } }) : [];

  return (
    <div className="space-y-6">
      {isToday && <AutoRefresh />}
      <PageHeader title="لوحة الحضور" crumbs={[{ label: "الحضور والانصراف" }, { label: "لوحة اليوم" }]} />
      {myEmp && isToday && <AttendanceWidget employeeId={myEmp.id} />}
      {!user.employeeId && isToday && (
        <div className="card p-5 space-y-3">
          <p className="font-semibold text-navy-900">أزرار الحضور والانصراف والإذن والإجازة تظهر هنا لمن له ملف موظف.</p>
          <p className="text-sm text-neutral-600">حسابك «{user.name}» غير مربوط بملف موظف، لذلك لا يمكنه تسجيل الحضور.</p>
          {user.isAdmin ? (
            <ActionForm action={linkMyEmployee} submitLabel="ربط حسابي وإظهار الأزرار" className="grid gap-3 sm:grid-cols-3 sm:items-end">
              <Field label="ملف موظف موجود (بدون حساب)">
                <select name="employeeId" defaultValue="" className="input">
                  <option value="">— إنشاء ملف جديد باسمي —</option>
                  {unlinked.map((e) => <option key={e.id} value={e.id}>{e.fullName} — {e.jobTitle}</option>)}
                </select>
              </Field>
              <Field label="المسمى الوظيفي (للملف الجديد)"><input name="jobTitle" placeholder="مثال: المدير العام" className="input" /></Field>
              <Field label="تاريخ المباشرة (للملف الجديد)"><DateField name="hireDate" defaultValue={dateKey(today)} /></Field>
            </ActionForm>
          ) : <p className="text-sm text-neutral-600">يرجى التواصل مع مدير النظام لربط حسابك بملفك الوظيفي.</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Link href={nav(-1)} className="btn-secondary !py-1.5">→ اليوم السابق</Link>
        <form className="flex gap-2"><DateField name="date" defaultValue={dateKey(day)} /><button className="btn-secondary !py-1.5">عرض</button></form>
        {!isToday && <Link href={nav(1)} className="btn-secondary !py-1.5">اليوم التالي ←</Link>}
        {!isToday && <Link href="/attendance/today" className="btn-secondary !py-1.5">اليوم</Link>}
        <span className="text-sm text-navy-100 mr-2">
          {formatDateLong(day)} · الدوام <span dir="ltr">{sched.start} – {sched.end}</span>{sched.ramadan && " (دوام رمضان)"} · سماح {sched.grace} دقيقة
          {isToday && <span className="mr-2 text-xs text-navy-300">تتحدّث اللوحة تلقائياً كل دقيقة</span>}
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] [&>*]:min-w-0">
        <div className="card-dark p-5 space-y-4">
          <Ring value={attendRate} label="نسبة الحضور (حضور + مأمورية + إجازة) من المتوقع حضورهم" />
          <div className="grid grid-cols-3 gap-2">
            {kpiTile("حاضر", present.length, "text-emerald-300")}
            {kpiTile("متأخر", late.length, late.length ? "text-amber-300" : "text-white")}
            {kpiTile("غائب", is("absent").length, is("absent").length ? "text-rose-300" : "text-white")}
            {kpiTile("مأمورية / عن بُعد", missions.length, "text-gold-300")}
            {kpiTile("إجازة", is("leave").length, "text-sky-300")}
            {kpiTile(isToday ? "لم يسجّل بعد" : "انصراف مبكر", isToday ? is("not-yet").length : early.length)}
          </div>
        </div>
        <ArrivalChart times={present.map((r) => (r.st.kind === "present" ? r.st.checkIn : "")).filter(Boolean)} start={sched.start} grace={sched.grace} />
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map(([k, label]) => (
          <Link key={k} href={q(k)} className={`rounded-full px-3 py-1.5 text-sm border ${f === k ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>
            {label} <span className="tabular-nums opacity-70">({count[k]})</span>
          </Link>
        ))}
      </div>

      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr><th>الموظف</th><th>الحالة</th><th>الحضور</th><th>الانصراف</th><th>ساعات العمل</th><th>التأخير</th><th>انصراف مبكر</th>{canEdit && <th>تعديل يدوي</th>}</tr>
          </thead>
          <tbody>
            {rows.map(({ e, st }) => {
              const rec = st.kind === "present" ? st.record : undefined;
              return (
                <tr key={e.id}>
                  <td>
                    <div className="flex items-center gap-2">
                      <EmployeeAvatar name={e.fullName} size="sm" />
                      <div><Link href={`/attendance/calendar?emp=${e.id}`} className="font-medium hover:underline">{e.fullName}</Link>
                        <div className="text-xs text-neutral-500">{e.jobTitle}</div></div>
                    </div>
                  </td>
                  <td>
                    <StateBadge st={st} />
                    {st.kind === "mission" && <div className="text-[11px] text-neutral-500 mt-0.5">{st.mission.place ?? MISSION_LABELS[st.mission.kind]}</div>}
                    {rec && rec.source !== "SELF" && <div className="text-[10px] text-neutral-400 mt-0.5">{SOURCE_LABELS[rec.source] ?? rec.source}{rec.note ? `: ${rec.note}` : ""}</div>}
                  </td>
                  <td dir="ltr" className="text-right tabular-nums">{st.kind === "present" ? st.checkIn : "—"}</td>
                  <td dir="ltr" className="text-right tabular-nums">{st.kind === "present" ? st.checkOut ?? "—" : "—"}</td>
                  <td className="tabular-nums">{st.kind === "present" && st.worked !== null ? minutesText(st.worked) : "—"}</td>
                  <td className={st.kind === "present" && st.late ? "text-amber-700 font-medium" : "text-neutral-400"}>{st.kind === "present" && st.late ? minutesText(st.late) : "—"}</td>
                  <td className={st.kind === "present" && st.early ? "text-rose-600 font-medium" : "text-neutral-400"}>{st.kind === "present" && st.early ? minutesText(st.early) : "—"}</td>
                  {canEdit && (
                    <td>
                      <ActionForm action={saveAttendance} submitLabel="حفظ" resetOnSuccess={false} className="flex items-center gap-1">
                        <input type="hidden" name="employeeId" value={e.id} /><input type="hidden" name="date" value={dateKey(day)} />
                        <input type="time" name="checkIn" defaultValue={rec?.checkIn ? riyadhHM(rec.checkIn) : ""} className="input !py-1 w-28" aria-label="الحضور" />
                        <input type="time" name="checkOut" defaultValue={rec?.checkOut ? riyadhHM(rec.checkOut) : ""} className="input !py-1 w-28" aria-label="الانصراف" />
                        <input name="note" placeholder="سبب التعديل" defaultValue={rec?.source === "MANUAL" ? rec.note ?? "" : ""} className="input !py-1 w-32" />
                      </ActionForm>
                    </td>
                  )}
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={8} className="py-10 text-center text-neutral-500">لا يوجد موظفون في هذا التصنيف</td></tr>}
          </tbody>
        </table>
      </div>
      {canEdit && <p className="text-xs text-navy-200">لحذف تسجيل حضور: امسح وقت الحضور واضغط حفظ. كل تعديل يدوي يُسجَّل باسم من قام به، ويتقدّم على بيانات جهاز البصمة.</p>}
    </div>
  );
}
