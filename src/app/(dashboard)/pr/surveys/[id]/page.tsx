import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MessageCircle, RefreshCw } from "lucide-react";
import CopyLink from "@/components/pr/CopyLink";
import { LowBadge, PhoneAnswerForm, ScoreDots, SurveyAnswers, SurveyBadge } from "@/components/pr/SurveyParts";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, txNumber } from "@/lib/format";
import { CHANNEL_LABELS, canSendSurvey, canViewSurvey, surveyNumber, surveyUrl, surveyView } from "@/lib/surveys";
import { cancelSurvey, renewSurvey, resolveSurvey } from "../../survey-actions";

export default async function SurveyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ nophone?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const s = await db.survey.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, name: true, phone: true, accountManagerId: true, accountManager: { select: { name: true } } } },
      company: { select: { id: true, name: true } },
      transaction: { select: { id: true, title: true, number: true, confidential: true, assigneeId: true, participants: { select: { userId: true } } } },
      employee: { select: { name: true } },
      createdBy: { select: { name: true } },
      recordedBy: { select: { name: true } },
      resolvedBy: { select: { name: true } },
      followUp: { select: { id: true, followUpAt: true, followUpDone: true, assigneeId: true, assignee: { select: { name: true } } } },
    },
  });
  if (!s) notFound();
  if (!canViewSurvey(user, s)) redirect("/");
  const no = surveyNumber(s.number);
  const view = surveyView(s);
  const send = canSendSurvey(user) && (!s.transaction || canViewSurvey(user, s));
  const url = s.status === "PENDING" ? await surveyUrl(s.token) : null;
  const canResolve = s.low && !s.resolvedAt && (can(user, "pr", "EDIT") || user.id === s.client.accountManagerId || user.id === s.followUp?.assigneeId);
  const canCancel = s.status === "PENDING" && send && (s.createdById === user.id || can(user, "pr", "MANAGE"));

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader title={`استبيان رضا ${s.client.name}`} crumbs={[{ label: "استبيانات رضا العملاء", href: "/pr/surveys" }, { label: no }]}
        actions={<div className="flex flex-wrap gap-1"><SurveyBadge s={s} /><LowBadge s={s} /></div>} />

      <section className="card p-5">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div><dt className="inline text-neutral-500">رقم الاستبيان: </dt><dd className="inline" dir="ltr">{no}</dd></div>
          <div><dt className="inline text-neutral-500">العميل: </dt><dd className="inline"><Link href={`/clients/directory/${s.client.id}`} className="link">{s.client.name}</Link>{s.company && <> — <Link href={`/clients/companies/${s.company.id}`} className="link">{s.company.name}</Link></>}</dd></div>
          <div><dt className="inline text-neutral-500">المعاملة: </dt><dd className="inline">{s.transaction ? <Link href={`/requests/all/${s.transaction.id}`} className="link">{s.transaction.title} <span dir="ltr">({txNumber(s.transaction.number)})</span></Link> : "استبيان عام عن الخدمة"}</dd></div>
          <div><dt className="inline text-neutral-500">الموظف المقيَّم: </dt><dd className="inline">{s.employee?.name ?? "—"}</dd></div>
          <div><dt className="inline text-neutral-500">مدير حساب العميل: </dt><dd className="inline">{s.client.accountManager?.name ?? "—"}</dd></div>
          <div><dt className="inline text-neutral-500">أنشأه: </dt><dd className="inline">{s.createdBy.name} — {formatDateTime(s.createdAt)}</dd></div>
          {s.status === "PENDING" && <div><dt className="inline text-neutral-500">صلاحية الرابط حتى: </dt><dd className="inline">{formatDate(s.expiresAt)}</dd></div>}
          {s.status === "PENDING" && <div><dt className="inline text-neutral-500">الإرسال: </dt><dd className="inline">{s.sentAt ? `فُتحت رسالة واتساب ${formatDateTime(s.sentAt)}` : "لم يُرسل بعد"}</dd></div>}
          {s.answeredAt && <div><dt className="inline text-neutral-500">الإجابة: </dt><dd className="inline">{formatDateTime(s.answeredAt)} — {s.channel ? CHANNEL_LABELS[s.channel] : ""}{s.recordedBy ? ` (${s.recordedBy.name})` : ""}</dd></div>}
          {s.status === "CANCELLED" && <div className="sm:col-span-2"><dt className="inline text-neutral-500">سبب الإلغاء: </dt><dd className="inline">{s.cancelReason}</dd></div>}
        </dl>
      </section>

      {s.status === "PENDING" && url && send && (
        <section className="card p-5 space-y-3">
          <h2 className="font-semibold">رابط الاستبيان للعميل</h2>
          {view === "EXPIRED" ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-amber-700">انتهت صلاحية الرابط ولم يُجب العميل.</p>
              <ConfirmForm action={renewSurvey} fields={{ id: s.id }} confirm="تجديد صلاحية الرابط 14 يوماً؟" label="تجديد الرابط" className="btn-secondary !py-1.5" />
            </div>
          ) : (
            <>
              <CopyLink url={url} />
              {sp.nophone && <p className="text-sm text-red-600">لا يوجد رقم جوال صالح للعميل — انسخ الرابط وأرسله يدوياً، أو أضف الجوال في ملف العميل.</p>}
              <div className="flex flex-wrap gap-2">
                <a href={`/pr/surveys/${s.id}/whatsapp`} target="_blank" rel="noopener" className="btn-success"><MessageCircle size={16} /> إرسال على واتساب {s.client.phone && <span dir="ltr" className="text-xs opacity-80">{s.client.phone}</span>}</a>
                {s.sentAt && <span className="inline-flex items-center gap-1 text-xs text-neutral-500"><RefreshCw size={12} /> يمكن إعادة الإرسال كتذكير</span>}
              </div>
            </>
          )}
        </section>
      )}

      {s.status === "ANSWERED" && (
        <section className="card p-5 space-y-3">
          <h2 className="flex flex-wrap items-center gap-3 font-semibold">إجابات العميل <ScoreDots n={s.overall} /></h2>
          <SurveyAnswers s={s} />
        </section>
      )}

      {s.low && (
        <section className={`card p-5 space-y-3 ${s.resolvedAt ? "" : "ring-2 ring-red-500"}`}>
          <h2 className="font-semibold">معالجة التقييم المنخفض</h2>
          {s.followUp && (
            <p className="text-sm">
              متابعة في سجل التواصل مع {s.followUp.assignee?.name ?? "—"} — موعدها {s.followUp.followUpAt ? formatDateTime(s.followUp.followUpAt) : "—"}
              {" · "}<Link href={`/clients/directory/${s.client.id}?tab=communications`} className="link">فتح سجل التواصل</Link>
            </p>
          )}
          {s.resolvedAt ? (
            <div className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900">
              <p className="whitespace-pre-line">{s.resolution}</p>
              <p className="mt-1 text-xs text-sky-700">سجّلها {s.resolvedBy?.name ?? "—"} — {formatDateTime(s.resolvedAt)}</p>
            </div>
          ) : canResolve ? (
            <ActionForm action={resolveSurvey} submitLabel="تسجيل المعالجة وإغلاق المتابعة">
              <input type="hidden" name="id" value={s.id} />
              <Field label="ما الذي تم مع العميل؟ (اتصال، اعتذار، تصحيح، تعويض…)"><textarea name="resolution" rows={3} required className="input" /></Field>
            </ActionForm>
          ) : (
            <p className="text-sm font-semibold text-red-700">بانتظار تسجيل المعالجة من مسؤول المتابعة.</p>
          )}
        </section>
      )}

      {s.status === "PENDING" && send && (
        <div id="phone">
          <Collapsible label="تسجيل رد العميل هاتفياً"><PhoneAnswerForm id={s.id} /></Collapsible>
        </div>
      )}
      {canCancel && (
        <Collapsible label="إلغاء الاستبيان">
          <ActionForm action={cancelSurvey} submitLabel="إلغاء الاستبيان" confirm="تأكيد إلغاء الاستبيان؟ لن يعمل الرابط بعدها.">
            <input type="hidden" name="id" value={s.id} />
            <Field label="سبب الإلغاء"><input name="reason" required className="input" /></Field>
          </ActionForm>
        </Collapsible>
      )}
    </div>
  );
}
