// مكونات التدريب والشهادات: نماذج الدورة والشهادة، صفوف القوائم، ورصد النتائج
import Link from "next/link";
import type { TraineeStatus, TrainingKind, TrainingStatus } from "@prisma/client";
import { Award, FileText, GraduationCap } from "lucide-react";
import EmployeeMultiPicker from "@/components/hr/EmployeeMultiPicker";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import FilePicker from "@/components/ui/FilePicker";
import { completeCourse, saveCertificate, saveCourse } from "@/app/(dashboard)/employees/training-actions";
import { daysText, daysUntil } from "@/lib/clients";
import { dateInputValue, formatDate, formatSAR } from "@/lib/format";
import { MODULE_COLORS } from "@/lib/module-colors";
import { stripe } from "@/lib/status-stripe";
import {
  CERT_STATE_LABELS, CERT_STATE_STYLES, COURSE_VIEW_LABELS, COURSE_VIEW_STYLES, KIND_LABELS, KIND_SHORT, TRAINEE_LABELS, TRAINEE_STYLES,
  TRAINING_CATEGORIES, certNumber, certState, courseNumber, courseView, hoursText,
} from "@/lib/training";

type EmpOpt = { id: string; fullName: string; orgDepartment: string | null };
const iconBox = (Icon: typeof Award) => (
  <span className="size-10 shrink-0 rounded-xl flex items-center justify-center" style={{ background: MODULE_COLORS.employees.soft, color: MODULE_COLORS.employees.text }} aria-hidden="true"><Icon size={18} /></span>
);

// ===== نموذج الدورة (إضافة / تعديل) =====
type CourseData = {
  id: string; title: string; provider: string | null; kind: TrainingKind; category: string | null; startDate: Date; endDate: Date | null;
  hours: unknown; cost: unknown; location: string | null; description: string | null; certName: string | null; certValidMonths: number | null;
};

export function CourseForm({ c, employees }: { c?: CourseData; employees?: EmpOpt[] }) {
  const v = (x: unknown) => (x === null || x === undefined ? "" : String(x));
  return (
    <ActionForm action={saveCourse} submitLabel={c ? "حفظ التعديلات" : "إضافة الدورة"} resetOnSuccess={!c}>
      {c && <input type="hidden" name="id" value={c.id} />}
      <FieldGrid>
        <Field label="اسم الدورة *" wide><input name="title" required defaultValue={c?.title} className="input" placeholder="مثال: الاستخدام المتقدم لمنصة قوى" /></Field>
        <Field label="نوع التدريب">
          <select name="kind" defaultValue={c?.kind ?? "INTERNAL"} className="input">
            {(Object.keys(KIND_LABELS) as TrainingKind[]).map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
          </select>
        </Field>
        <Field label="الجهة المدرِّبة أو المدرب"><input name="provider" defaultValue={c?.provider ?? ""} className="input" /></Field>
        <Field label="المجال">
          <select name="category" defaultValue={c?.category ?? ""} className="input">
            <option value="">—</option>
            {[...new Set([...TRAINING_CATEGORIES, ...(c?.category ? [c.category] : [])])].map((x) => <option key={x}>{x}</option>)}
          </select>
        </Field>
        <Field label="تاريخ البداية *"><DateField name="startDate" required defaultValue={dateInputValue(c?.startDate)} /></Field>
        <Field label="تاريخ النهاية"><DateField name="endDate" defaultValue={dateInputValue(c?.endDate)} /></Field>
        <Field label="عدد ساعات التدريب"><input name="hours" inputMode="decimal" defaultValue={v(c?.hours)} className="input" dir="ltr" /></Field>
        <Field label="التكلفة الإجمالية (ريال)"><input name="cost" inputMode="decimal" defaultValue={v(c?.cost)} className="input" dir="ltr" /></Field>
        <Field label="المكان أو الرابط"><input name="location" defaultValue={c?.location ?? ""} className="input" /></Field>
        <Field label="الشهادة الممنوحة عند الإتمام"><input name="certName" defaultValue={c?.certName ?? ""} className="input" placeholder="اتركه فارغاً إن لم تُمنح شهادة" /></Field>
        <Field label="صلاحية الشهادة (بالأشهر)"><input name="certValidMonths" inputMode="numeric" defaultValue={v(c?.certValidMonths)} className="input" dir="ltr" placeholder="فارغ = لا تنتهي" /></Field>
        <Field label="وصف الدورة ومحاورها" wide><textarea name="description" rows={3} defaultValue={c?.description ?? ""} className="input" /></Field>
      </FieldGrid>
      {employees && (
        <div className="space-y-1">
          <span className="text-sm text-neutral-600">الموظفون المرشحون (يصلهم إشعار بالتسجيل)</span>
          <EmployeeMultiPicker employees={employees} />
        </div>
      )}
    </ActionForm>
  );
}

// ===== صف دورة في القائمة =====
type CourseRowData = {
  id: string; number: number; title: string; provider: string | null; kind: TrainingKind; category: string | null; status: TrainingStatus;
  startDate: Date; endDate: Date | null; hours: unknown; cost: unknown; certName: string | null;
  trainees: { status: TraineeStatus }[];
};

export function CourseRow({ c }: { c: CourseRowData }) {
  const view = courseView(c);
  const done = c.trainees.filter((t) => t.status === "COMPLETED").length;
  const active = c.trainees.filter((t) => t.status !== "WITHDRAWN").length;
  return (
    <li>
      <Link href={`/employees/training/${c.id}`} className="flex flex-wrap items-start gap-3 p-4 hover:bg-neutral-50" style={stripe(COURSE_VIEW_STYLES[view])}>
        {iconBox(GraduationCap)}
        <span className="min-w-48 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span dir="ltr" className="text-xs font-semibold text-neutral-500 tabular-nums">{courseNumber(c.number)}</span>
            <span className="font-semibold text-navy-900">{c.title}</span>
            <Badge className={COURSE_VIEW_STYLES[view]}>{COURSE_VIEW_LABELS[view]}</Badge>
            {c.certName && <Badge className="bg-gold-100 text-gold-700 ring-gold-200">بشهادة</Badge>}
          </span>
          <span className="block text-xs text-neutral-500 mt-0.5">
            {KIND_SHORT[c.kind]}{c.provider && ` · ${c.provider}`}{c.category && ` · ${c.category}`}
          </span>
          <span className="block text-xs text-neutral-500">
            {formatDate(c.startDate)}{c.endDate && c.endDate.getTime() !== c.startDate.getTime() && ` ← ${formatDate(c.endDate)}`}
            {c.hours ? ` · ${hoursText(Number(c.hours))}` : ""}{c.cost ? ` · ${formatSAR(c.cost as never)}` : ""}
          </span>
        </span>
        <span className="text-left text-sm">
          <span className="block font-semibold text-navy-900 tabular-nums">{active} متدرب</span>
          {c.status === "COMPLETED" && <span className="block text-xs text-emerald-700">أتمّ {done}</span>}
        </span>
      </Link>
    </li>
  );
}

// ===== صف شهادة =====
type CertRowData = {
  id: string; number: number; name: string; issuer: string | null; issuedAt: Date | null; expiresAt: Date | null; storageKey: string | null;
  enrollmentId: string | null; employee: { id: string; fullName: string };
};

export function CertRow({ c, horizon, showEmployee = true, href }: { c: CertRowData; horizon: number; showEmployee?: boolean; href?: string | null }) {
  const st = certState(c.expiresAt, horizon);
  const d = c.expiresAt ? daysUntil(c.expiresAt) : null;
  const body = (
    <>
      {iconBox(Award)}
      <span className="min-w-48 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span dir="ltr" className="text-xs font-semibold text-neutral-500 tabular-nums">{certNumber(c.number)}</span>
          {showEmployee && <span className="font-semibold text-navy-900">{c.employee.fullName}</span>}
          <Badge className={CERT_STATE_STYLES[st]}>{CERT_STATE_LABELS[st]}</Badge>
          {c.enrollmentId && <Badge className="bg-indigo-50 text-indigo-700 ring-indigo-200">من دورة</Badge>}
          {c.storageKey && <FileText size={14} className="text-neutral-400" aria-label="مرفق ملف" />}
        </span>
        <span className="block text-sm text-neutral-700">{c.name}{c.issuer && <span className="text-neutral-500"> — {c.issuer}</span>}</span>
        <span className="block text-xs text-neutral-500">
          {c.issuedAt ? `صدرت ${formatDate(c.issuedAt)}` : "تاريخ الإصدار غير مسجّل"}
          {c.expiresAt && ` · تنتهي ${formatDate(c.expiresAt)}`}
          {d !== null && d >= 0 && st === "soon" && <b className="text-amber-700"> (متبقٍ {daysText(d)})</b>}
          {d !== null && d < 0 && <b className="text-red-700"> (منتهية منذ {daysText(-d)})</b>}
        </span>
      </span>
    </>
  );
  const cls = "flex flex-wrap items-start gap-3 p-4";
  return (
    <li>
      {href === null ? <div className={cls} style={stripe(CERT_STATE_STYLES[st])}>{body}</div>
        : <Link href={href ?? `/employees/training/certs/${c.id}`} className={`${cls} hover:bg-neutral-50`} style={stripe(CERT_STATE_STYLES[st])}>{body}</Link>}
    </li>
  );
}

// ===== نموذج الشهادة =====
type CertData = {
  id: string; employeeId: string; name: string; issuer: string | null; certNumber: string | null; issuedAt: Date | null; expiresAt: Date | null;
  hours: unknown; note: string | null; storageKey: string | null;
};

export function CertificateForm({ c, employees, employeeId }: { c?: CertData; employees?: { id: string; fullName: string }[]; employeeId?: string }) {
  return (
    <ActionForm action={saveCertificate} submitLabel={c ? "حفظ الشهادة" : "تسجيل الشهادة"} resetOnSuccess={!c}>
      {c && <input type="hidden" name="id" value={c.id} />}
      {(c || employeeId) && <input type="hidden" name="employeeId" value={c?.employeeId ?? employeeId} />}
      <FieldGrid>
        {!c && !employeeId && (
          <Field label="الموظف *">
            <select name="employeeId" required defaultValue="" className="input">
              <option value="" disabled>اختر الموظف</option>
              {employees?.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
            </select>
          </Field>
        )}
        <Field label="اسم الشهادة *"><input name="name" required defaultValue={c?.name} className="input" placeholder="مثال: شهادة الهيئة السعودية للمحاسبين" /></Field>
        <Field label="الجهة المانحة"><input name="issuer" defaultValue={c?.issuer ?? ""} className="input" /></Field>
        <Field label="رقم الشهادة"><input name="certNumber" defaultValue={c?.certNumber ?? ""} className="input" dir="ltr" /></Field>
        <Field label="تاريخ الإصدار"><DateField name="issuedAt" defaultValue={dateInputValue(c?.issuedAt)} /></Field>
        <Field label="تاريخ الانتهاء (فارغ = لا تنتهي)"><DateField name="expiresAt" defaultValue={dateInputValue(c?.expiresAt)} /></Field>
        <Field label="ساعات التدريب المعتمدة"><input name="hours" inputMode="decimal" defaultValue={c?.hours ? String(c.hours) : ""} className="input" dir="ltr" /></Field>
        <Field label="ملاحظات" wide><input name="note" defaultValue={c?.note ?? ""} className="input" /></Field>
      </FieldGrid>
      <div className="space-y-1">
        <span className="text-sm text-neutral-600">{c?.storageKey ? "استبدال ملف الشهادة" : "صورة الشهادة"} (PDF أو صورة، حتى 10 ميجا)</span>
        <FilePicker name="file" accept="application/pdf,image/jpeg,image/png,image/webp" label="اختيار ملف" />
      </div>
    </ActionForm>
  );
}

// ===== رصد النتائج =====
type Trainee = { id: string; status: TraineeStatus; score: number | null; employee: { id: string; fullName: string }; certificate: { id: string } | null };

export function CompleteCourseForm({ courseId, trainees, again, certName }: { courseId: string; trainees: Trainee[]; again: boolean; certName: string | null }) {
  return (
    <ActionForm action={completeCourse} submitLabel={again ? "حفظ تصحيح النتائج" : "رصد النتائج وإنهاء الدورة"} resetOnSuccess={false}
      confirm={certName && !again ? `ستصدر شهادة «${certName}» تلقائياً لكل من أتمّ الدورة. متابعة؟` : undefined}>
      <input type="hidden" name="courseId" value={courseId} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-right text-xs text-neutral-500"><th className="p-2">المتدرب</th><th className="p-2">النتيجة</th><th className="p-2">الدرجة من 100</th></tr></thead>
          <tbody className="divide-y divide-neutral-100">
            {trainees.map((t) => {
              const def = t.status === "ENROLLED" ? "COMPLETED" : t.status;
              return (
                <tr key={t.id}>
                  <td className="p-2 font-medium">{t.employee.fullName}</td>
                  <td className="p-2">
                    <div className="flex flex-wrap gap-3">
                      {(["COMPLETED", "ABSENT", "WITHDRAWN"] as const).map((s) => (
                        <label key={s} className="flex items-center gap-1.5 whitespace-nowrap">
                          <input type="radio" name={`res_${t.id}`} value={s} defaultChecked={def === s} className="size-4 accent-brand-600" /> {TRAINEE_LABELS[s]}
                        </label>
                      ))}
                    </div>
                  </td>
                  <td className="p-2"><input name={`score_${t.id}`} inputMode="numeric" defaultValue={t.score ?? ""} className="input !w-24" dir="ltr" aria-label={`درجة ${t.employee.fullName}`} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {certName && <p className="text-xs text-neutral-500">تصدر شهادة «{certName}» لمن أتمّ الدورة، وإذا غيّرت النتيجة لاحقاً تُلغى الشهادة التي لم يُرفع لها ملف.</p>}
    </ActionForm>
  );
}

export function TraineeBadge({ s }: { s: TraineeStatus }) {
  return <Badge className={TRAINEE_STYLES[s]}>{TRAINEE_LABELS[s]}</Badge>;
}
