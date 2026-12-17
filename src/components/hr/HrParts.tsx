// مكونات طلبات الموارد البشرية ومهام التهيئة وإنهاء الخدمة
import { stripe } from "@/lib/status-stripe";
import Link from "next/link";
import type { EmployeeTask, HrRequest, LifecycleKind } from "@prisma/client";
import { CheckCircle2, Circle, FileText, Printer, Trash2, X } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import { Field, FieldGrid } from "@/components/ui/Field";
import { addTask, cancelHrRequest, deleteTask, handleHrRequest, startChecklist, submitHrRequest, toggleTask } from "@/app/(dashboard)/employees/hr-actions";
import { formatDate, formatDateTime, formatSAR } from "@/lib/format";
import { MODULE_COLORS } from "@/lib/module-colors";
import DateField from "@/components/ui/DateField";
import { OWNER_LABELS, OWNER_STYLES, taskState } from "@/lib/onboarding";
import { riyadhToday } from "@/lib/time";
import { HR_STATUS_LABELS, HR_STATUS_STYLES, HR_TYPE_HINTS, HR_TYPE_LABELS, LETTER_TYPES, LIFECYCLE_LABELS, hrNumber } from "@/lib/hr-requests";

export function HrRequestForm({ employees }: { employees?: { id: string; fullName: string }[] }) {
  return (
    <ActionForm action={submitHrRequest} submitLabel="إرسال الطلب">
      <FieldGrid>
        {employees && (
          <Field label="الموظف *">
            <select name="employeeId" required defaultValue={employees.length === 1 ? employees[0].id : ""} className="input">
              {employees.length > 1 && <option value="" disabled>اختر الموظف</option>}
              {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
            </select>
          </Field>
        )}
        <Field label="نوع الطلب *">
          <select name="type" required defaultValue="SALARY_CERT" className="input">
            {/* السلف لها نموذج ودورة مستقلة (السلف على الراتب) */}
            {Object.entries(HR_TYPE_LABELS).filter(([v]) => v !== "SALARY_ADVANCE").map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <Field label="الجهة الموجّه إليها (للخطابات)"><input name="addressee" placeholder="مثال: البنك الأهلي السعودي" className="input" /></Field>
        <Field label="تفاصيل" wide><textarea name="details" rows={2} placeholder="اختياري للخطابات، ومطلوب لتحديث البيانات والطلبات الأخرى" className="input" /></Field>
      </FieldGrid>
      <ul className="grid gap-1 text-xs text-neutral-500 sm:grid-cols-2">
        {Object.entries(HR_TYPE_HINTS).filter(([k]) => k !== "SALARY_ADVANCE").map(([k, h]) => <li key={k}><b className="text-neutral-700">{HR_TYPE_LABELS[k as keyof typeof HR_TYPE_LABELS]}:</b> {h}</li>)}
      </ul>
    </ActionForm>
  );
}

type Req = HrRequest & { employee: { id: string; fullName: string }; handledBy: { name: string } | null };

export function HrRequestRow({ r, manage, mine, showEmployee = true }: { r: Req; manage?: boolean; mine?: boolean; showEmployee?: boolean }) {
  const letter = LETTER_TYPES.includes(r.type);
  return (
    <li className="p-4 space-y-2" style={stripe(HR_STATUS_STYLES[r.status])}>
      <div className="flex flex-wrap items-start gap-3">
        <span className="size-10 shrink-0 rounded-xl flex items-center justify-center" style={{ background: MODULE_COLORS.employees.soft, color: MODULE_COLORS.employees.text }} aria-hidden="true"><FileText size={18} /></span>
        <div className="min-w-48 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span dir="ltr" className="text-xs font-semibold text-neutral-500">{hrNumber(r.number)}</span>
            {showEmployee && <Link href={`/employees/profiles/${r.employee.id}?tab=hr`} className="font-semibold text-navy-900 hover:underline">{r.employee.fullName}</Link>}
            <span className="font-semibold">{HR_TYPE_LABELS[r.type]}</span>
            <Badge className={HR_STATUS_STYLES[r.status]}>{HR_STATUS_LABELS[r.status]}</Badge>
          </div>
          <p className="text-sm text-neutral-700">
            {[r.addressee && `إلى: ${r.addressee}`, r.amount && `المبلغ: ${formatSAR(r.amount)}`, r.installments && `على ${r.installments} قسط`].filter(Boolean).join(" · ")}
          </p>
          {r.details && <p className="text-sm text-neutral-600 whitespace-pre-line">{r.details}</p>}
          <p className="text-xs text-neutral-400">{formatDateTime(r.createdAt)}{r.handledBy && ` · ${r.handledBy.name}`}{r.note ? `: ${r.note}` : ""}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {letter && r.status === "COMPLETED" && (manage || mine) && (
            <Link href={`/employees/requests/${r.id}/letter`} className="btn-secondary !py-1.5"><Printer size={15} /> الخطاب</Link>
          )}
          {mine && r.status === "PENDING" && (
            <form action={cancelHrRequest}><input type="hidden" name="id" value={r.id} />
              <button className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-rose-600 hover:bg-rose-50"><X size={13} /> إلغاء</button></form>
          )}
        </div>
      </div>
      {manage && (r.status === "PENDING" || r.status === "IN_PROGRESS") && (
        <ActionForm action={handleHrRequest} submitLabel="تنفيذ" className="flex flex-wrap items-center gap-2 rounded-xl bg-neutral-50 p-3">
          <input type="hidden" name="id" value={r.id} />
          <select name="status" defaultValue={letter ? "COMPLETED" : r.status === "PENDING" ? "IN_PROGRESS" : "COMPLETED"} className="input w-auto" aria-label="الإجراء">
            {r.status === "PENDING" && <option value="IN_PROGRESS">قيد التنفيذ</option>}
            <option value="COMPLETED">{letter ? "إصدار الخطاب وإكمال الطلب" : "مكتمل"}</option>
            <option value="REJECTED">رفض</option>
          </select>
          <input name="note" placeholder="ملاحظة للموظف (إلزامية عند الرفض)" className="input min-w-48 flex-1" />
        </ActionForm>
      )}
    </li>
  );
}

export function LifecycleCard({ employeeId, kind, tasks, canEdit, tickIds = [] }: { employeeId: string; kind: LifecycleKind; tasks: (EmployeeTask & { doneBy: { name: string } | null })[]; canEdit: boolean; tickIds?: string[] }) {
  const done = tasks.filter((t) => t.done).length;
  const today = riyadhToday();
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  return (
    <section className="card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{LIFECYCLE_LABELS[kind]}</h3>
        {tasks.length > 0 && <span className="text-sm text-neutral-600 tabular-nums">{done} من {tasks.length} ({pct}%)</span>}
      </div>
      {tasks.length === 0 ? (
        canEdit ? (
          <form action={startChecklist} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="id" value={employeeId} /><input type="hidden" name="kind" value={kind} />
            <p className="flex-1 text-sm text-neutral-600">{kind === "ONBOARDING" ? "قائمة جاهزة بخطوات استقبال الموظف الجديد (العقد، التأمينات، مُدد، العُهد، الحساب…)." : "قائمة جاهزة بخطوات إنهاء الخدمة وإخلاء الطرف (العُهد، المستحقات، التأمينات، شهادة الخبرة…)."}</p>
            <button className="btn-secondary">بدء القائمة</button>
          </form>
        ) : <p className="text-sm text-neutral-500">لم تبدأ بعد.</p>
      ) : (
        <>
          <div className="h-2 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
          <ul className="divide-y divide-neutral-100">
            {tasks.map((t) => { const st = taskState(t, today); return (
              <li key={t.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                {canEdit || tickIds.includes(t.id) ? (
                  <form action={toggleTask}><input type="hidden" name="taskId" value={t.id} />
                    <button className={t.done ? "text-emerald-600" : "text-neutral-300 hover:text-neutral-500"} aria-label={t.done ? "إلغاء الإنجاز" : "تم"}>
                      {t.done ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                    </button></form>
                ) : t.done ? <CheckCircle2 size={20} className="text-emerald-600" /> : <Circle size={20} className="text-neutral-300" />}
                <span className={`min-w-40 flex-1 ${t.done ? "text-neutral-400 line-through" : ""}`}>{t.title}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] ${OWNER_STYLES[t.owner]}`}>{OWNER_LABELS[t.owner]}</span>
                {!t.done && t.dueDate && <span className={`text-[11px] ${st === "late" ? "font-semibold text-red-700" : st === "today" ? "font-semibold text-amber-700" : "text-neutral-500"}`}>{st === "late" ? "متأخرة — " : st === "today" ? "اليوم — " : ""}{formatDate(t.dueDate)}</span>}
                {t.done && t.doneAt && <span className="text-[11px] text-neutral-400">{t.doneBy?.name} · {formatDate(t.doneAt)}</span>}
                {canEdit && <form action={deleteTask}><input type="hidden" name="taskId" value={t.id} /><button className="p-1 text-neutral-300 hover:text-rose-600" aria-label="حذف المهمة"><Trash2 size={14} /></button></form>}
              </li>
            ); })}
          </ul>
          {canEdit && (
            <ActionForm action={addTask} submitLabel="إضافة" className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={employeeId} /><input type="hidden" name="kind" value={kind} />
              <input name="title" placeholder="مهمة إضافية…" className="input min-w-48 flex-1" aria-label="مهمة إضافية" />
              <select name="owner" defaultValue="HR" className="input w-auto" aria-label="الجهة المسؤولة">{Object.entries(OWNER_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <DateField name="dueDate" ariaLabel="الموعد" />
            </ActionForm>
          )}
        </>
      )}
    </section>
  );
}
