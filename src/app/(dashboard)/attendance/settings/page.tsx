import { Trash2 } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { getScheduleSettings } from "@/lib/schedule";
import { parseDateKey } from "@/lib/time";
import { addHoliday, addRamadanPeriod, deleteHoliday, deleteRamadanPeriod, saveAttendanceCodes, updateSchedule } from "../actions";

export const metadata = { title: "إعدادات الحضور" };

export default async function AttendanceSettings() {
  const user = await requireSection("attendance");
  const manage = can(user, "attendance", "MANAGE");
  const [s, holidays, emps] = await Promise.all([
    getScheduleSettings(),
    db.holiday.findMany({ where: { endDate: { gte: new Date(Date.UTC(new Date().getUTCFullYear() - 1, 0, 1)) } }, orderBy: { startDate: "asc" } }),
    db.employee.findMany({ where: { status: { not: "TERMINATED" } }, orderBy: { fullName: "asc" }, select: { id: true, number: true, fullName: true, attendanceCode: true } }),
  ]);
  const ro = !manage;

  return (
    <div className="space-y-6">
      <PageHeader title="المواعيد والإعدادات" crumbs={[{ label: "الحضور والانصراف", href: "/attendance/today" }, { label: "الإعدادات" }]} />
      {ro && <p className="card p-3 text-sm text-neutral-600">للعرض فقط — التعديل لصاحب الإدارة الكاملة على قسم الحضور.</p>}
      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <section className="card p-5 space-y-3">
          <h2 className="font-semibold">مواعيد الدوام</h2>
          <p className="text-xs text-neutral-500">أيام العمل من الأحد إلى الخميس. يُحتسب التأخير بعد انقضاء دقائق السماح، والانصراف المبكر قبل نهاية الدوام بعد سماحه.</p>
          <ActionForm action={updateSchedule} submitLabel="حفظ" resetOnSuccess={false}>
            <fieldset disabled={ro} className="space-y-4">
              <FieldGrid>
                <Field label="بداية الدوام"><input type="time" name="start" defaultValue={s.start} required className="input" /></Field>
                <Field label="نهاية الدوام"><input type="time" name="end" defaultValue={s.end} required className="input" /></Field>
                <Field label="سماح التأخير (دقيقة)"><input type="number" name="grace" min={0} max={120} defaultValue={s.grace} className="input" /></Field>
                <Field label="سماح الانصراف المبكر (دقيقة)"><input type="number" name="earlyGrace" min={0} max={120} defaultValue={s.earlyGrace} className="input" /></Field>
                <Field label="دوام رمضان — من"><input type="time" name="ramadanStart" defaultValue={s.ramadan.start} required className="input" /></Field>
                <Field label="دوام رمضان — إلى"><input type="time" name="ramadanEnd" defaultValue={s.ramadan.end} required className="input" /></Field>
                <Field label="اقتراح العمل الإضافي بعد (دقيقة)"><input type="number" name="overtimeMinMinutes" min={0} max={600} defaultValue={s.overtimeMinMinutes} className="input" /></Field>
              </FieldGrid>
            </fieldset>
          </ActionForm>
        </section>

        <section className="card p-5 space-y-3">
          <h2 className="font-semibold">فترات شهر رمضان</h2>
          <p className="text-xs text-neutral-500">يُطبَّق دوام رمضان تلقائياً في هذه الأيام. أضف الفترة كل سنة حسب الإعلان الرسمي.</p>
          <ul className="divide-y divide-neutral-100 text-sm">
            {s.ramadan.periods.length === 0 && <li className="py-2 text-neutral-500">لا توجد فترات مسجّلة</li>}
            {s.ramadan.periods.map((p) => (
              <li key={p.from} className="flex items-center justify-between py-2">
                <span>{formatDate(parseDateKey(p.from))} ← {formatDate(parseDateKey(p.to))}</span>
                {manage && <form action={deleteRamadanPeriod}><input type="hidden" name="from" value={p.from} /><button className="text-rose-600" aria-label="حذف الفترة"><Trash2 size={15} /></button></form>}
              </li>
            ))}
          </ul>
          {manage && (
            <ActionForm action={addRamadanPeriod} submitLabel="إضافة فترة">
              <FieldGrid>
                <Field label="أول يوم"><DateField name="from" required /></Field>
                <Field label="آخر يوم"><DateField name="to" required /></Field>
              </FieldGrid>
            </ActionForm>
          )}
        </section>

        <section className="card p-5 space-y-3">
          <h2 className="font-semibold">العطلات الرسمية</h2>
          <p className="text-xs text-neutral-500">لا تُحتسب ضمن أيام الإجازة ولا الغياب. تُضاف إجازتا عيد الفطر وعيد الأضحى سنوياً حسب الإعلان الرسمي.</p>
          <ul className="divide-y divide-neutral-100 text-sm">
            {holidays.map((h) => (
              <li key={h.id} className="flex items-center justify-between py-2">
                <span><b>{h.name}</b> <span className="text-neutral-500">· {formatDate(h.startDate)}{h.endDate > h.startDate && ` ← ${formatDate(h.endDate)}`}</span></span>
                {manage && <form action={deleteHoliday}><input type="hidden" name="id" value={h.id} /><button className="text-rose-600" aria-label={`حذف ${h.name}`}><Trash2 size={15} /></button></form>}
              </li>
            ))}
          </ul>
          {manage && (
            <ActionForm action={addHoliday} submitLabel="إضافة عطلة">
              <FieldGrid>
                <Field label="الاسم"><input name="name" required placeholder="مثال: إجازة عيد الفطر" className="input" /></Field>
                <Field label="من"><DateField name="startDate" required /></Field>
                <Field label="إلى"><DateField name="endDate" required /></Field>
              </FieldGrid>
            </ActionForm>
          )}
        </section>

        <section className="card p-5 space-y-3">
          <h2 className="font-semibold">أرقام الموظفين في جهاز البصمة</h2>
          <p className="text-xs text-neutral-500">اكتب رقم كل موظف كما هو مسجّل في جهاز البصمة (AC-No أو User ID) حتى يُربط ملف الاستيراد بالموظف الصحيح.</p>
          <ActionForm action={saveAttendanceCodes} submitLabel="حفظ الأرقام" resetOnSuccess={false}>
            <fieldset disabled={ro}>
              <div className="max-h-96 overflow-y-auto divide-y divide-neutral-100">
                {emps.map((e) => (
                  <label key={e.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                    <span>{e.fullName} <span className="text-xs text-neutral-400">EMP-{String(e.number).padStart(4, "0")}</span></span>
                    <input name={`code_${e.id}`} defaultValue={e.attendanceCode ?? ""} dir="ltr" placeholder="—" className="input !py-1 w-28 text-center" aria-label={`رقم البصمة لـ ${e.fullName}`} />
                  </label>
                ))}
              </div>
            </fieldset>
          </ActionForm>
        </section>
      </div>
    </div>
  );
}
