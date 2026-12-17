// تعريف الورديات: الاسم، الاختصار، الوقت، السماح، اللون، والحد الأدنى للتغطية
import type { Shift } from "@prisma/client";
import ActionForm from "@/components/ui/ActionForm";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { getScheduleSettings } from "@/lib/schedule";
import { SHIFT_COLORS, shiftCls, shiftHours } from "@/lib/shifts";
import { saveShift, toggleShift } from "../../shift-actions";

export const metadata = { title: "تعريف الورديات" };

function ShiftFields({ s }: { s?: Shift }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-7">
      {s && <input type="hidden" name="id" value={s.id} />}
      <Field label="الاسم"><input name="name" defaultValue={s?.name} required maxLength={40} placeholder="صباحية" className="input" /></Field>
      <Field label="الاختصار"><input name="code" defaultValue={s?.code} required maxLength={3} placeholder="ص" className="input" /></Field>
      <Field label="من"><input name="start" type="time" defaultValue={s?.start ?? "08:00"} required className="input" dir="ltr" /></Field>
      <Field label="إلى"><input name="end" type="time" defaultValue={s?.end ?? "16:00"} required className="input" dir="ltr" /></Field>
      <Field label="السماح (دقيقة)"><input name="grace" type="number" min={0} max={120} defaultValue={s?.grace ?? ""} placeholder="العام" className="input" /></Field>
      <Field label="أقل تغطية يومية"><input name="minStaff" type="number" min={0} max={200} defaultValue={s?.minStaff ?? 0} className="input" /></Field>
      <Field label="اللون">
        <select name="color" defaultValue={s?.color ?? "sky"} className="input">
          {Object.entries(SHIFT_COLORS).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
        </select>
      </Field>
    </div>
  );
}

export default async function ShiftSettingsPage() {
  await requireSection("attendance", "MANAGE");
  const [shifts, settings] = await Promise.all([db.shift.findMany({ orderBy: [{ active: "desc" }, { order: "asc" }] }), getScheduleSettings()]);
  return (
    <div className="space-y-6">
      <PageHeader title="تعريف الورديات" subtitle={`الموظف بلا وردية في الجدول يتبع الدوام العام (${settings.start}–${settings.end}، سماح ${settings.grace} دقيقة)`}
        crumbs={[{ label: "الحضور والانصراف" }, { label: "جدول الورديات", href: "/attendance/shifts" }, { label: "تعريف الورديات" }]} />
      {shifts.map((s) => (
        <section key={s.id} className={`card p-5 space-y-3 ${s.active ? "" : "opacity-60"}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold">
              <span className={`rounded-md px-2 py-0.5 text-xs ring-1 ${shiftCls(s.color)}`}>{s.code}</span>{s.name}
              <span className="text-xs font-normal text-neutral-500" dir="ltr">{s.start}–{s.end}</span>
              <span className="text-xs font-normal text-neutral-500">· {shiftHours(s.start, s.end)} ساعة</span>
              {!s.active && <span className="text-xs font-normal text-neutral-500">(موقوفة)</span>}
            </h2>
            <form action={toggleShift}><input type="hidden" name="id" value={s.id} /><button className="btn-secondary text-xs">{s.active ? "إيقاف" : "تفعيل"}</button></form>
          </div>
          <ActionForm action={saveShift} submitLabel="حفظ" resetOnSuccess={false}><ShiftFields s={s} /></ActionForm>
        </section>
      ))}
      <section className="card p-5 space-y-3">
        <h2 className="font-semibold">وردية جديدة</h2>
        <ActionForm action={saveShift} submitLabel="إضافة"><ShiftFields /></ActionForm>
        <p className="text-xs text-neutral-500">الوردية تنتهي في اليوم نفسه ولا تتجاوز 12 ساعة. إيقاف الوردية لا يحذف أيامها السابقة من الجدول.</p>
      </section>
    </div>
  );
}
