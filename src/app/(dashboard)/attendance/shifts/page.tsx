// جدول الورديات الأسبوعي: توزيع الموظفين على الورديات، التغطية اليومية، النسخ والتوزيع الجماعي، واعتماد طلبات التبديل
import Link from "next/link";
import { AlertTriangle, ArrowLeftRight, CalendarRange, Users } from "lucide-react";
import EmployeeMultiPicker from "@/components/hr/EmployeeMultiPicker";
import ShiftCell from "@/components/shifts/ShiftCell";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { canDecideAtt } from "@/lib/attendance-requests";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { getScheduleSettings } from "@/lib/schedule";
import { REST_CLS, SWAP_LABELS, WEEKDAYS, coverage, leaveDaySet, shiftCls, weekDays, weekStart } from "@/lib/shifts";
import { DAY_MS, dateKey, parseDateKey, riyadhToday } from "@/lib/time";
import { bulkAssign, copyWeek, decideSwap } from "../shift-actions";

export const metadata = { title: "جدول الورديات" };

export default async function ShiftsPage({ searchParams }: { searchParams: Promise<{ week?: string; unit?: string }> }) {
  const user = await requireSection("attendance");
  const sp = await searchParams;
  const canEdit = can(user, "attendance", "EDIT");
  const today = riyadhToday();
  const start = weekStart(/^\d{4}-\d{2}-\d{2}$/.test(sp.week ?? "") ? parseDateKey(sp.week!) : today);
  const days = weekDays(start);
  const end = days[6];
  const unit = sp.unit ?? "";

  const [allEmps, shifts, settings, swaps] = await Promise.all([
    db.employee.findMany({ where: { status: { not: "TERMINATED" } }, select: { id: true, fullName: true, jobTitle: true, orgDepartment: true }, orderBy: [{ orgDepartment: "asc" }, { fullName: "asc" }] }),
    db.shift.findMany({ where: { active: true }, orderBy: [{ order: "asc" }, { start: "asc" }] }),
    getScheduleSettings(),
    db.shiftSwap.findMany({
      where: { status: "PENDING_APPROVAL" }, orderBy: { date: "asc" },
      include: { requester: { select: { id: true, fullName: true, manager: { select: { userId: true } } } }, peer: { select: { fullName: true } } },
    }),
  ]);
  const units = [...new Set(allEmps.map((e) => e.orgDepartment).filter((u): u is string => !!u))];
  const emps = unit ? allEmps.filter((e) => e.orgDepartment === unit) : allEmps;
  const [assigns, leaves] = await Promise.all([
    db.shiftAssignment.findMany({
      where: { employeeId: { in: emps.map((e) => e.id) }, date: { gte: start, lte: end } },
      select: { employeeId: true, date: true, shiftId: true, shift: { select: { code: true, name: true, color: true, active: true } } },
    }),
    db.leaveRequest.findMany({ where: { employeeId: { in: emps.map((e) => e.id) }, kind: "LEAVE", status: "APPROVED", startDate: { lte: end }, endDate: { gte: start } }, select: { employeeId: true, startDate: true, endDate: true } }),
  ]);
  // الموظف في إجازة معتمدة لا يُحتسب في تغطية ورديته ذلك اليوم
  const away = leaveDaySet(leaves, start, end);
  const at = new Map(assigns.map((a) => [`${a.employeeId}|${dateKey(a.date)}`, a]));
  // التغطية تُحسب للأيام التي وُضع لها جدول فقط (قبل بدء العمل بالورديات لا يُعدّ نقصاً)
  const planned = new Set(assigns.map((a) => dateKey(a.date)));
  const cov = coverage(assigns.filter((a) => !away.has(`${a.employeeId}|${dateKey(a.date)}`)), shifts, days.filter((d) => planned.has(dateKey(d))));
  const mySwaps = swaps.filter((s) => canDecideAtt(user, s.requester) && s.peerId !== user.employeeId);
  const options = shifts.map((s) => ({ id: s.id, code: s.code, name: s.name, cls: shiftCls(s.color) }));
  const q = (w: Date) => `/attendance/shifts?${new URLSearchParams({ week: dateKey(w), ...(unit ? { unit } : {}) })}`;
  const onRoster = new Set(assigns.map((a) => a.employeeId)).size;

  return (
    <div className="space-y-6">
      <PageHeader title="جدول الورديات" subtitle={`الأسبوع من ${formatDate(start)} إلى ${formatDate(end)} — بلا وردية = الدوام العام ${settings.start}–${settings.end}`}
        crumbs={[{ label: "الحضور والانصراف" }, { label: "جدول الورديات" }]}
        actions={can(user, "attendance", "MANAGE") ? <Link href="/attendance/shifts/settings" prefetch={false} className="btn-secondary">تعريف الورديات</Link> : undefined} />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Kpi label="الورديات المفعّلة" value={shifts.length} icon={CalendarRange} />
        <Kpi label="موظفون في جدول الأسبوع" value={onRoster} hint={`من ${emps.length}`} icon={Users} />
        <Kpi label="نقص في التغطية" value={cov.short.length} hint="وردية × يوم" tone={cov.short.length ? "text-rose-300" : "text-white"} icon={AlertTriangle} />
        <Kpi label="تبديل بانتظار الاعتماد" value={mySwaps.length} tone={mySwaps.length ? "text-gold-300" : "text-white"} icon={ArrowLeftRight} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link href={q(new Date(start.getTime() - 7 * DAY_MS))} prefetch={false} className="btn-secondary">→ الأسبوع السابق</Link>
        <Link href={q(weekStart(today))} prefetch={false} className="btn-secondary">هذا الأسبوع</Link>
        <Link href={q(new Date(start.getTime() + 7 * DAY_MS))} prefetch={false} className="btn-secondary">الأسبوع التالي ←</Link>
        <form className="flex items-center gap-2" action="/attendance/shifts">
          <input type="hidden" name="week" value={dateKey(start)} />
          <select name="unit" defaultValue={unit} aria-label="الإدارة" className="input w-48">
            <option value="">كل الإدارات</option>
            {units.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
          <button className="btn-secondary">عرض</button>
        </form>
        {canEdit && (
          <ActionForm action={copyWeek} submitLabel="نسخ جدول الأسبوع السابق" resetOnSuccess={false} className="flex items-center gap-2 ms-auto">
            <input type="hidden" name="week" value={dateKey(start)} />
            <label className="flex items-center gap-1 text-xs text-neutral-600"><input type="checkbox" name="overwrite" /> استبدال الموجود</label>
          </ActionForm>
        )}
      </div>

      {shifts.length === 0 && (
        <div className="card p-6 text-center text-neutral-600">لم تُعرَّف ورديات بعد. {can(user, "attendance", "MANAGE") ? <Link href="/attendance/shifts/settings" className="link">عرّف الورديات</Link> : "يعرّفها مسؤول الحضور"} (صباحية، مسائية…) ثم وزّع الموظفين عليها.</div>
      )}

      <section className="card overflow-x-auto p-0">
        <table className="table min-w-[56rem]">
          <thead>
            <tr>
              <th className="sticky start-0 z-10 bg-inherit">الموظف</th>
              {days.map((d) => (
                <th key={dateKey(d)} className={`text-center ${d.getTime() === today.getTime() ? "text-gold-700" : ""}`}>
                  {WEEKDAYS[d.getUTCDay()]}<span className="block text-[11px] font-normal text-neutral-500">{formatDate(d)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {emps.map((e) => (
              <tr key={e.id}>
                <td className="sticky start-0 z-10 bg-inherit"><b className="text-sm">{e.fullName}</b><span className="block text-xs text-neutral-500">{e.orgDepartment ?? e.jobTitle}</span></td>
                {days.map((d) => {
                  const a = at.get(`${e.id}|${dateKey(d)}`);
                  const value = a ? (a.shiftId ?? "REST") : "";
                  const past = d < today;
                  const off = away.has(`${e.id}|${dateKey(d)}`);
                  return (
                    <td key={dateKey(d)} className={`w-24 p-1 ${d.getTime() === today.getTime() ? "bg-gold-50/40" : ""}`}>
                      {off && <span className="mb-0.5 block rounded bg-sky-50 text-center text-[10px] font-semibold text-sky-800 ring-1 ring-sky-200" title="إجازة معتمدة — لا تُحتسب في التغطية">إجازة</span>}
                      {canEdit && !past ? (
                        <ShiftCell employeeId={e.id} day={dateKey(d)} value={a?.shift && !a.shift.active ? "" : value} options={options} restCls={REST_CLS} label={`${e.fullName} — ${WEEKDAYS[d.getUTCDay()]} ${formatDate(d)}`} />
                      ) : (
                        <span className={`block rounded-lg px-1 py-1.5 text-center text-xs font-semibold ring-1 ${a ? (a.shift ? shiftCls(a.shift.color) : REST_CLS) : "text-neutral-400 ring-neutral-100"}`} title={a?.shift?.name}>
                          {a ? (a.shift ? a.shift.code : "راحة") : "—"}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          {shifts.length > 0 && (
            <tfoot>
              {shifts.map((s) => (
                <tr key={s.id} className="text-xs">
                  <td className="sticky start-0 z-10 bg-inherit"><span className={`rounded-md px-1.5 py-0.5 ring-1 ${shiftCls(s.color)}`}>{s.code}</span> تغطية {s.name}{s.minStaff ? ` (الحد ${s.minStaff})` : ""}</td>
                  {days.map((d) => {
                    const n = cov.at(d, s.id);
                    const low = s.minStaff > 0 && planned.has(dateKey(d)) && cov.required(d, s.id) && n < s.minStaff;
                    return <td key={dateKey(d)} className={`text-center tabular-nums ${low ? "font-bold text-red-700" : "text-neutral-600"}`}>{n}{low ? ` / ${s.minStaff}` : ""}</td>;
                  })}
                </tr>
              ))}
            </tfoot>
          )}
        </table>
      </section>

      {canEdit && shifts.length > 0 && (
        <Collapsible label="توزيع جماعي على فترة">
          <ActionForm action={bulkAssign} submitLabel="توزيع" className="space-y-3">
            <EmployeeMultiPicker employees={emps} />
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="من"><DateField name="from" required defaultValue={dateKey(start)} /></Field>
              <Field label="إلى"><DateField name="to" required defaultValue={dateKey(end)} /></Field>
              <Field label="الوردية">
                <select name="value" className="input" defaultValue={shifts[0].id}>
                  {shifts.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.start}–{s.end})</option>)}
                  <option value="REST">راحة</option>
                  <option value="">الدوام العام (إزالة التوزيع)</option>
                </select>
              </Field>
            </div>
            <fieldset className="flex flex-wrap gap-3 text-sm">
              <legend className="mb-1 text-xs font-semibold text-neutral-600">أيام الأسبوع</legend>
              {WEEKDAYS.map((w, i) => <label key={i} className="flex items-center gap-1"><input type="checkbox" name="weekdays" value={i} defaultChecked={i <= 4} /> {w}</label>)}
            </fieldset>
          </ActionForm>
        </Collapsible>
      )}

      <section id="swaps" className="space-y-3">
        <h2 className="text-base font-bold">طلبات تبديل الورديات بانتظار الاعتماد</h2>
        {mySwaps.map((s) => (
          <div key={s.id} className="card flex flex-wrap items-center gap-3 p-4">
            <div className="flex-1 text-sm">
              <b>{s.requester.fullName}</b> ↔ <b>{s.peer.fullName}</b> — {WEEKDAYS[s.date.getUTCDay()]} {formatDate(s.date)}
              {s.reason && <span className="block text-xs text-neutral-600">{s.reason}</span>}
              <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] ${SWAP_LABELS[s.status].cls}`}>{SWAP_LABELS[s.status].label}</span>
            </div>
            <ActionForm action={decideSwap} submitLabel="حفظ القرار" className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={s.id} />
              <select name="decision" aria-label="القرار" className="input w-32" defaultValue="approve">
                <option value="approve">اعتماد</option>
                <option value="reject">رفض</option>
              </select>
              <input name="note" placeholder="ملاحظة (مطلوبة عند الرفض)" aria-label="ملاحظة" className="input w-56" />
            </ActionForm>
          </div>
        ))}
        {mySwaps.length === 0 && <p className="text-sm text-neutral-500">لا توجد طلبات بانتظار اعتمادك.</p>}
      </section>
    </div>
  );
}
