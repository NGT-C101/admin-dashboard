// تدريب موظف وشهاداته: يُعرض في «خدماتي» (للموظف) وفي تبويب ملف الموظف (للموارد البشرية)
import Link from "next/link";
import { GraduationCap } from "lucide-react";
import { CertRow, CertificateForm, TraineeBadge } from "@/components/hr/TrainingParts";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { riyadhToday } from "@/lib/time";
import { COURSE_VIEW_LABELS, COURSE_VIEW_STYLES, KIND_SHORT, alertHorizon, courseView, getTrainingSettings, hoursText } from "@/lib/training";

export default async function EmployeeTraining({ employeeId, mode, canEdit = false }: { employeeId: string; mode: "self" | "hr"; canEdit?: boolean }) {
  const [enrollments, certs, settings] = await Promise.all([
    db.trainingEnrollment.findMany({
      where: { employeeId, course: { status: { not: "CANCELLED" } } },
      include: { course: { select: { id: true, number: true, title: true, provider: true, kind: true, status: true, startDate: true, endDate: true, hours: true, location: true } } },
      orderBy: { course: { startDate: "desc" } },
    }),
    db.employeeCertificate.findMany({ where: { employeeId }, orderBy: [{ expiresAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], include: { employee: { select: { id: true, fullName: true } } } }),
    getTrainingSettings(),
  ]);
  const self = mode === "self";
  if (self && !enrollments.length && !certs.length) return null;
  const today = riyadhToday();
  const yearStart = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
  const doneYear = enrollments.filter((t) => t.status === "COMPLETED" && t.course.status === "COMPLETED" && (t.course.endDate ?? t.course.startDate) >= yearStart);
  const hoursYear = doneYear.reduce((s, t) => s + Number(t.course.hours ?? 0), 0);
  const horizon = alertHorizon(settings);

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{self ? "🎓 تدريبي وشهاداتي" : "التدريب والشهادات"}</h2>
        {doneYear.length > 0 && <p className="text-sm text-navy-100">هذا العام: {doneYear.length === 1 ? "دورة واحدة" : `${doneYear.length} دورات`} مكتملة · {hoursText(hoursYear)} تدريب</p>}
      </div>

      <div className="card p-0">
        <h3 className="border-b border-neutral-100 px-4 py-3 text-sm font-semibold">الدورات</h3>
        {enrollments.length === 0 ? <p className="p-4 text-sm text-neutral-500">لا توجد دورات مسجّلة.</p> : (
          <ul className="divide-y divide-neutral-100">
            {enrollments.map((t) => {
              const view = courseView(t.course, today);
              const title = self ? <span className="font-medium text-navy-900">{t.course.title}</span>
                : <Link href={`/employees/training/${t.course.id}`} className="font-medium text-navy-900 hover:underline">{t.course.title}</Link>;
              return (
                <li key={t.id} className="flex flex-wrap items-start gap-3 p-4">
                  <GraduationCap size={18} className="mt-0.5 shrink-0 text-cyan-700" aria-hidden="true" />
                  <span className="min-w-48 flex-1">
                    {title}
                    <span className="block text-xs text-neutral-500">
                      {KIND_SHORT[t.course.kind]}{t.course.provider && ` · ${t.course.provider}`} · {formatDate(t.course.startDate)}
                      {t.course.endDate && t.course.endDate.getTime() !== t.course.startDate.getTime() && ` ← ${formatDate(t.course.endDate)}`}
                      {t.course.hours ? ` · ${hoursText(Number(t.course.hours))}` : ""}{t.course.location && view !== "COMPLETED" ? ` · ${t.course.location}` : ""}
                    </span>
                  </span>
                  {t.course.status === "COMPLETED" ? <TraineeBadge s={t.status} /> : <Badge className={COURSE_VIEW_STYLES[view]}>{COURSE_VIEW_LABELS[view]}</Badge>}
                  {t.score !== null && <span className="text-sm tabular-nums">{t.score} / 100</span>}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="card p-0">
        <h3 className="border-b border-neutral-100 px-4 py-3 text-sm font-semibold">الشهادات</h3>
        {certs.length === 0 ? <p className="p-4 text-sm text-neutral-500">لا توجد شهادات مسجّلة.</p> : (
          <ul className="divide-y divide-neutral-100">{certs.map((c) => <CertRow key={c.id} c={c} horizon={horizon} showEmployee={false} />)}</ul>
        )}
      </div>
      {self && <p className="text-xs text-navy-200">لإضافة شهادة حصلت عليها، أرسل نسخة منها إلى الموارد البشرية لتسجيلها في ملفك.</p>}
      {!self && canEdit && <Collapsible label="تسجيل شهادة لهذا الموظف"><CertificateForm employeeId={employeeId} /></Collapsible>}
    </section>
  );
}
