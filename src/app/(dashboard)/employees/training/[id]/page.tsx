import Link from "next/link";
import { notFound } from "next/navigation";
import { Award } from "lucide-react";
import EmployeeMultiPicker from "@/components/hr/EmployeeMultiPicker";
import { CompleteCourseForm, CourseForm, TraineeBadge } from "@/components/hr/TrainingParts";
import ActionForm from "@/components/ui/ActionForm";
import ConfirmForm from "@/components/ui/ConfirmForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatSAR } from "@/lib/format";
import {
  COURSE_VIEW_LABELS, COURSE_VIEW_STYLES, KIND_LABELS, canManageTraining, certNumber, courseNumber, courseView, hoursText,
} from "@/lib/training";
import { cancelCourse, deleteCourse, enrollTrainees, removeTrainee } from "../../training-actions";

export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSection("employees");
  const hr = canManageTraining(user);
  const { id } = await params;
  const c = await db.trainingCourse.findUnique({
    where: { id },
    include: {
      createdBy: { select: { name: true } },
      trainees: {
        orderBy: { employee: { fullName: "asc" } },
        include: { employee: { select: { id: true, fullName: true, jobTitle: true, orgDepartment: true } }, certificate: { select: { id: true, number: true, storageKey: true } } },
      },
    },
  });
  if (!c) notFound();
  const view = courseView(c);
  const n = courseNumber(c.number);
  const enrolled = new Set(c.trainees.map((t) => t.employeeId));
  const candidates = hr && c.status !== "CANCELLED"
    ? (await db.employee.findMany({ where: { status: { not: "TERMINATED" } }, orderBy: [{ orgDepartment: "asc" }, { fullName: "asc" }], select: { id: true, fullName: true, orgDepartment: true } })).filter((e) => !enrolled.has(e.id))
    : [];
  const active = c.trainees.filter((t) => t.status !== "WITHDRAWN");
  const done = c.trainees.filter((t) => t.status === "COMPLETED");
  const scores = done.map((t) => t.score).filter((x): x is number => x !== null);
  const perHead = c.cost && active.length ? Number(c.cost) / active.length : null;
  const ended = view === "AWAITING" || view === "COMPLETED";
  const hasCerts = c.trainees.some((t) => t.certificate);

  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader title={c.title} crumbs={[{ label: "التدريب والشهادات", href: "/employees/training" }, { label: n }]}
        actions={<Badge className={COURSE_VIEW_STYLES[view]}>{COURSE_VIEW_LABELS[view]}</Badge>} />

      <section className="card p-5 space-y-3">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div><dt className="inline text-neutral-500">رقم الدورة: </dt><dd className="inline" dir="ltr">{n}</dd></div>
          <div><dt className="inline text-neutral-500">النوع: </dt><dd className="inline">{KIND_LABELS[c.kind]}</dd></div>
          <div><dt className="inline text-neutral-500">الجهة المدرِّبة: </dt><dd className="inline">{c.provider ?? "—"}</dd></div>
          <div><dt className="inline text-neutral-500">المجال: </dt><dd className="inline">{c.category ?? "—"}</dd></div>
          <div><dt className="inline text-neutral-500">الموعد: </dt><dd className="inline">{formatDate(c.startDate)}{c.endDate && c.endDate.getTime() !== c.startDate.getTime() && ` ← ${formatDate(c.endDate)}`}</dd></div>
          <div><dt className="inline text-neutral-500">الساعات: </dt><dd className="inline">{c.hours ? hoursText(Number(c.hours)) : "—"}</dd></div>
          <div><dt className="inline text-neutral-500">المكان: </dt><dd className="inline">{c.location ?? "—"}</dd></div>
          <div><dt className="inline text-neutral-500">التكلفة: </dt><dd className="inline">{c.cost ? formatSAR(c.cost) : "—"}{perHead ? <span className="text-xs text-neutral-500"> ({formatSAR(perHead)} للمتدرب)</span> : null}</dd></div>
          <div><dt className="inline text-neutral-500">الشهادة: </dt><dd className="inline">{c.certName ? `${c.certName}${c.certValidMonths ? ` — صالحة ${c.certValidMonths} شهراً` : " — لا تنتهي"}` : "لا تُمنح شهادة"}</dd></div>
          <div className="sm:col-span-2 lg:col-span-3 text-xs text-neutral-500">أضافها {c.createdBy.name} — {formatDateTime(c.createdAt)}{c.completedAt && ` · رُصدت النتائج ${formatDateTime(c.completedAt)}`}</div>
        </dl>
        {c.description && <p className="whitespace-pre-line rounded-xl bg-neutral-50 p-3 text-sm">{c.description}</p>}
      </section>

      <section className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">المتدربون ({active.length})</h2>
          {c.status === "COMPLETED" && (
            <p className="text-sm text-neutral-600">أتمّ الدورة <b className="text-emerald-700">{done.length}</b> من {c.trainees.length}{scores.length > 0 && <> · متوسط الدرجات <b>{Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)}</b> من 100</>}</p>
          )}
        </div>
        {c.trainees.length === 0 ? <p className="text-sm text-neutral-500">لم يُسجَّل أحد بعد.</p> : (
          <ul className="divide-y divide-neutral-100">
            {c.trainees.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="min-w-48 flex-1">
                  <Link href={`/employees/profiles/${t.employee.id}?tab=training`} className="font-medium text-navy-900 hover:underline">{t.employee.fullName}</Link>
                  <span className="block text-xs text-neutral-500">{[t.employee.jobTitle, t.employee.orgDepartment].filter(Boolean).join(" — ")}</span>
                </span>
                <TraineeBadge s={t.status} />
                {t.score !== null && <span className="text-sm tabular-nums">{t.score} / 100</span>}
                {t.certificate && (
                  <Link href={`/employees/training/certs/${t.certificate.id}`} className="inline-flex items-center gap-1 text-xs text-gold-700 hover:underline">
                    <Award size={14} /> <span dir="ltr">{certNumber(t.certificate.number)}</span>
                  </Link>
                )}
                {hr && !t.certificate && (
                  <ConfirmForm action={removeTrainee} fields={{ id: t.id }} confirm={`حذف ${t.employee.fullName} من الدورة؟`} label="حذف من الدورة" className="text-xs text-rose-600 hover:underline" />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {hr && c.status !== "CANCELLED" && candidates.length > 0 && (
        <Collapsible label="تسجيل موظفين في الدورة">
          <ActionForm action={enrollTrainees} submitLabel="تسجيل المختارين">
            <input type="hidden" name="courseId" value={c.id} />
            <EmployeeMultiPicker employees={candidates} />
          </ActionForm>
        </Collapsible>
      )}

      {hr && c.status !== "CANCELLED" && c.trainees.length > 0 && (ended || c.status === "COMPLETED") && (
        <section className="card p-5 space-y-3">
          <h2 className="font-semibold">{c.status === "COMPLETED" ? "تصحيح النتائج" : "رصد النتائج وإنهاء الدورة"}</h2>
          <CompleteCourseForm courseId={c.id} trainees={c.trainees} again={c.status === "COMPLETED"} certName={c.certName} />
        </section>
      )}
      {hr && c.status === "PLANNED" && !ended && c.trainees.length > 0 && (
        <p className="text-sm text-navy-200">يظهر نموذج رصد النتائج بعد تاريخ نهاية الدورة ({formatDate(c.endDate ?? c.startDate)}).</p>
      )}

      {hr && c.status !== "CANCELLED" && (
        <Collapsible label="تعديل بيانات الدورة"><CourseForm c={c} /></Collapsible>
      )}

      {hr && (c.status === "PLANNED" || !hasCerts) && (
        <div className="grid gap-3 lg:grid-cols-2">
          {c.status === "PLANNED" && (
            <Collapsible label="إلغاء الدورة">
              <ActionForm action={cancelCourse} submitLabel="إلغاء الدورة وإبلاغ المتدربين" confirm="تأكيد إلغاء الدورة؟">
                <input type="hidden" name="courseId" value={c.id} />
                <Field label="سبب الإلغاء"><input name="reason" required className="input" /></Field>
              </ActionForm>
            </Collapsible>
          )}
          {!hasCerts && (
            <div className="card p-4 flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-neutral-600">حذف الدورة نهائياً (للإدخال الخاطئ)</span>
              <ConfirmForm action={deleteCourse} fields={{ courseId: c.id }} confirm="حذف الدورة نهائياً مع قائمة المتدربين؟" label="حذف الدورة" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
