import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Download, Eye } from "lucide-react";
import { CertificateForm } from "@/components/hr/TrainingParts";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { daysText, daysUntil } from "@/lib/clients";
import { db } from "@/lib/db";
import { formatDate, formatDateTime } from "@/lib/format";
import { CERT_STATE_LABELS, CERT_STATE_STYLES, alertHorizon, canManageTraining, certNumber, certState, courseNumber, getTrainingSettings, hoursText } from "@/lib/training";
import { deleteCertificate, removeCertificateFile } from "../../../training-actions";

export default async function CertificatePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const c = await db.employeeCertificate.findUnique({
    where: { id },
    include: {
      employee: { select: { id: true, fullName: true, jobTitle: true } },
      addedBy: { select: { name: true } },
      enrollment: { select: { score: true, course: { select: { id: true, number: true, title: true } } } },
    },
  });
  if (!c) notFound();
  const own = c.employeeId === user.employeeId;
  if (!can(user, "employees", "VIEW") && !own) redirect("/");
  const hr = canManageTraining(user);
  const st = certState(c.expiresAt, alertHorizon(await getTrainingSettings()));
  const d = c.expiresAt ? daysUntil(c.expiresAt) : null;
  const n = certNumber(c.number);
  const fileUrl = `/api/training/certificates/${c.id}`;

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader title={c.name} crumbs={[{ label: "التدريب والشهادات", href: can(user, "employees", "VIEW") ? "/employees/training?tab=certs" : "/me" }, { label: n }]}
        actions={<Badge className={CERT_STATE_STYLES[st]}>{CERT_STATE_LABELS[st]}</Badge>} />

      <section className="card p-5 space-y-3">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div><dt className="inline text-neutral-500">الموظف: </dt><dd className="inline">{can(user, "employees", "VIEW") ? <Link href={`/employees/profiles/${c.employee.id}?tab=training`} className="link">{c.employee.fullName}</Link> : c.employee.fullName}</dd></div>
          <div><dt className="inline text-neutral-500">رقم السجل: </dt><dd className="inline" dir="ltr">{n}</dd></div>
          <div><dt className="inline text-neutral-500">الجهة المانحة: </dt><dd className="inline">{c.issuer ?? "—"}</dd></div>
          <div><dt className="inline text-neutral-500">رقم الشهادة: </dt><dd className="inline" dir="ltr">{c.certNumber ?? "—"}</dd></div>
          <div><dt className="inline text-neutral-500">تاريخ الإصدار: </dt><dd className="inline">{formatDate(c.issuedAt) || "—"}</dd></div>
          <div>
            <dt className="inline text-neutral-500">تاريخ الانتهاء: </dt>
            <dd className="inline">{c.expiresAt ? formatDate(c.expiresAt) : "لا تنتهي"}
              {d !== null && (d < 0 ? <b className="text-red-700"> (منتهية منذ {daysText(-d)})</b> : <span className={st === "soon" ? "text-amber-700 font-semibold" : "text-neutral-500"}> (متبقٍ {daysText(d)})</span>)}
            </dd>
          </div>
          <div><dt className="inline text-neutral-500">ساعات التدريب: </dt><dd className="inline">{c.hours ? hoursText(Number(c.hours)) : "—"}</dd></div>
          {c.enrollment && (
            <div><dt className="inline text-neutral-500">صدرت من الدورة: </dt><dd className="inline"><Link href={`/employees/training/${c.enrollment.course.id}`} className="link">{c.enrollment.course.title} ({courseNumber(c.enrollment.course.number)})</Link>{c.enrollment.score !== null && ` — الدرجة ${c.enrollment.score}/100`}</dd></div>
          )}
          {c.note && <div className="sm:col-span-2"><dt className="inline text-neutral-500">ملاحظات: </dt><dd className="inline">{c.note}</dd></div>}
          <div className="sm:col-span-2 text-xs text-neutral-500">سجّلها {c.addedBy.name} — {formatDateTime(c.createdAt)}</div>
        </dl>
        {c.storageKey ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-3">
            <span className="text-sm text-neutral-600">ملف الشهادة: {c.fileName}</span>
            <a href={fileUrl} target="_blank" rel="noopener" className="btn-secondary !py-1.5"><Eye size={15} /> عرض</a>
            <a href={`${fileUrl}?download`} className="btn-secondary !py-1.5"><Download size={15} /> تنزيل</a>
            {hr && <ConfirmForm action={removeCertificateFile} fields={{ id: c.id }} confirm="حذف ملف الشهادة؟" label="حذف الملف" className="text-xs text-rose-600 hover:underline" />}
          </div>
        ) : <p className="border-t border-neutral-100 pt-3 text-sm text-neutral-500">لم يُرفع ملف للشهادة بعد.</p>}
      </section>

      {hr && (
        <>
          <Collapsible label="تعديل الشهادة أو رفع ملفها" defaultOpen={!c.storageKey}><CertificateForm c={c} /></Collapsible>
          <div className="card p-4 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-neutral-600">حذف الشهادة من ملف الموظف{c.enrollment ? " (تبقى نتيجة الدورة كما هي)" : ""}</span>
            <ConfirmForm action={deleteCertificate} fields={{ id: c.id }} confirm="حذف الشهادة نهائياً مع ملفها؟" label="حذف الشهادة" />
          </div>
        </>
      )}
    </div>
  );
}
