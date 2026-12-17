// ملف المرشح: البيانات والسيرة، تغيير المرحلة، المقابلات وتقييمها، الملاحظات، والتعيين
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FileText, MessageCircle } from "lucide-react";
import { StageChip } from "@/components/recruit/RecruitParts";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { whatsappLink } from "@/lib/clients";
import { db } from "@/lib/db";
import { formatDate, formatDateTime } from "@/lib/format";
import { MODE_LABELS, REJECT_REASONS, SOURCE_LABELS, STAGE, VERDICT, candidateNumber, interviewSummary, jobNumber } from "@/lib/recruitment";
import { dateKey } from "@/lib/time";
import { addCandidateNote, attachCandidateFile, cancelInterview, hireCandidate, interviewFeedback, moveStage, scheduleInterview } from "../../../recruitment-actions";

export const metadata = { title: "مرشح للتوظيف" };

export default async function CandidatePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const c = await db.candidate.findUnique({
    where: { id: (await params).id },
    include: {
      job: { select: { id: true, number: true, title: true, hiringManagerId: true, status: true } },
      referredBy: { select: { name: true } }, employee: { select: { id: true, fullName: true } },
      documents: { select: { id: true, fileName: true, title: true, createdAt: true }, orderBy: { createdAt: "asc" } },
      interviews: { include: { interviewer: { select: { name: true } } }, orderBy: { at: "asc" } },
      notes: { include: { author: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!c) notFound();
  const view = can(user, "employees", "VIEW"), edit = can(user, "employees", "EDIT");
  const manage = edit || c.job.hiringManagerId === user.id;
  const interviewer = c.interviews.some((i) => i.interviewerId === user.id);
  if (!view && !manage && !interviewer) redirect("/");
  // المقابِل يرى تقييمات زملائه بعد أن يُسلّم تقييمه (تجنّب التأثر)
  const myPending = c.interviews.some((i) => i.interviewerId === user.id && i.status === "SCHEDULED");
  const seeOthers = manage || view || !myPending;
  const iv = interviewSummary(c.interviews);
  const open = !["HIRED", "REJECTED", "WITHDRAWN"].includes(c.stage);
  const users = manage ? await db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [];
  const next = c.interviews.find((i) => i.status === "SCHEDULED");
  const wa = whatsappLink(c.phone);
  const waInvite = wa && next ? `${wa}?text=${encodeURIComponent(`السلام عليكم ${c.fullName}،\nنشكر اهتمامك بوظيفة «${c.job.title}» لدى ${BRAND.company}.\nيسعدنا دعوتك لمقابلة ${MODE_LABELS[next.mode]} بتاريخ ${formatDateTime(next.at)}${next.place ? `\nالمكان/الرابط: ${next.place}` : ""}\nنرجو تأكيد الحضور بالرد على هذه الرسالة.`)}` : null;
  const waRegret = wa && c.stage === "REJECTED" ? `${wa}?text=${encodeURIComponent(`السلام عليكم ${c.fullName}،\nنشكر اهتمامك بوظيفة «${c.job.title}» لدى ${BRAND.company} ووقتك معنا.\nبعد دراسة الطلبات، نعتذر عن عدم المضي في طلبك لهذه الوظيفة، وسنحتفظ ببياناتك للفرص القادمة. نتمنى لك التوفيق.`)}` : null;

  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader title={c.fullName} subtitle={`${candidateNumber(c.number)} · ${c.job.title}`}
        crumbs={[{ label: "التوظيف", href: "/employees/recruitment" }, { label: jobNumber(c.job.number), href: `/employees/recruitment/${c.job.id}` }, { label: candidateNumber(c.number) }]} />

      <section className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <StageChip s={c.stage} />
          <span className="text-xs text-neutral-500">منذ {formatDate(c.stageChangedAt)}</span>
          {iv.count > 0 && seeOthers && <span className="text-sm">متوسط المقابلات <b>{iv.avg}/5</b> في {iv.count}</span>}
          {c.employee && <Link href={`/employees/profiles/${c.employee.id}`} prefetch={false} className="link text-sm">ملف الموظف ←</Link>}
          {c.rejectReason && <span className="text-sm text-rose-700">السبب: {c.rejectReason}</span>}
        </div>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {[
            ["الجوال", <span key="p" dir="ltr">{c.phone}</span>], ["البريد", c.email ?? "—"], ["المسمى الحالي", c.currentTitle ?? "—"],
            ["الخبرة", c.yearsExp != null ? `${c.yearsExp} سنوات` : "—"], ["مدة الإشعار", c.noticeDays != null ? `${c.noticeDays} يوماً` : "—"],
            ["الجنسية / المدينة", [c.nationality, c.city].filter(Boolean).join(" · ") || "—"],
            ["المصدر", `${SOURCE_LABELS[c.source]}${c.referredBy ? ` — ${c.referredBy.name}` : ""}`], ["تاريخ التقديم", formatDate(c.createdAt)],
            ["المباشرة المتفق عليها", c.startDate ? formatDate(c.startDate) : "—"],
          ].map(([k, v]) => <div key={k as string}><dt className="text-xs text-neutral-500">{k}</dt><dd>{v}</dd></div>)}
        </dl>
        {c.coverNote && <p className="rounded-xl bg-neutral-50 p-3 text-sm whitespace-pre-line">{c.coverNote}</p>}
        <div className="flex flex-wrap gap-2">
          {c.documents.map((d) => (
            <a key={d.id} href={`/api/files/${d.id}`} target="_blank" className="flex items-center gap-1.5 rounded-xl border border-neutral-200 px-3 py-1.5 text-sm hover:bg-neutral-50">
              <FileText size={15} /> {d.title ?? d.fileName}
            </a>
          ))}
          {waInvite && <a href={waInvite} target="_blank" className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-sm text-white"><MessageCircle size={15} /> دعوة المقابلة عبر واتساب</a>}
          {waRegret && <a href={waRegret} target="_blank" className="flex items-center gap-1.5 rounded-xl border border-neutral-300 px-3 py-1.5 text-sm"><MessageCircle size={15} /> رسالة اعتذار مهذبة</a>}
        </div>
        {manage && (
          <ActionForm action={attachCandidateFile} submitLabel="رفع" className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="id" value={c.id} />
            <Field label="مرفق (شهادة، نموذج تقييم…)"><input name="title" maxLength={100} placeholder="عنوان المرفق" className="input" /></Field>
            <input type="file" name="files" required accept="application/pdf,image/jpeg,image/png,image/webp" className="input w-auto" />
          </ActionForm>
        )}
      </section>

      {manage && open && (
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="card p-5 space-y-3">
            <h2 className="font-semibold">نقل المرشح</h2>
            <ActionForm action={moveStage} submitLabel="نقل" className="space-y-3">
              <input type="hidden" name="id" value={c.id} />
              <Field label="إلى مرحلة">
                <select name="stage" required defaultValue="" className="input">
                  <option value="" disabled>اختر</option>
                  {(["NEW", "SCREENING", "INTERVIEW", "OFFER", "REJECTED", "WITHDRAWN"] as const).filter((s) => s !== c.stage).map((s) => <option key={s} value={s}>{STAGE[s].label}</option>)}
                </select>
              </Field>
              <Field label="السبب (مطلوب عند الاستبعاد)">
                <input name="reason" list="reject-reasons" maxLength={300} className="input" />
                <datalist id="reject-reasons">{REJECT_REASONS.map((r) => <option key={r} value={r} />)}</datalist>
              </Field>
              <Field label="تاريخ المباشرة (عند العرض الوظيفي)"><DateField name="startDate" defaultValue={c.startDate ? dateKey(c.startDate) : ""} /></Field>
            </ActionForm>
          </div>
          {c.stage === "OFFER" && edit ? (
            <div className="card p-5 space-y-3 ring-2 ring-emerald-500/40">
              <h2 className="font-semibold">تعيين المرشح</h2>
              <p className="text-sm text-neutral-600">يُنشأ ملف موظف بالاسم والجوال والإدارة والمسمى، وفترة تجربة 90 يوماً، وقائمة مهام التهيئة، وتنتقل السيرة الذاتية لمستنداته. أكمل بقية البيانات من ملفه.</p>
              <ActionForm action={hireCandidate} submitLabel="تعيين وإنشاء ملف الموظف" tone="success" confirm={`تعيين ${c.fullName} وإنشاء ملفه؟`} className="space-y-3">
                <input type="hidden" name="id" value={c.id} />
                <Field label="تاريخ المباشرة *"><DateField name="startDate" required defaultValue={c.startDate ? dateKey(c.startDate) : ""} /></Field>
              </ActionForm>
            </div>
          ) : (
            <div className="card p-5 space-y-3">
              <h2 className="font-semibold">جدولة مقابلة</h2>
              <ActionForm action={scheduleInterview} submitLabel="جدولة وإبلاغ المقابِل" className="space-y-3">
                <input type="hidden" name="id" value={c.id} />
                <Field label="الموعد *"><DateField name="at" withTime required /></Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="المقابِل *"><select name="interviewerId" required defaultValue={c.job.hiringManagerId ?? ""} className="input"><option value="" disabled>اختر</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
                  <Field label="النوع"><select name="mode" className="input">{Object.entries(MODE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                </div>
                <Field label="المكان أو رابط الاجتماع"><input name="place" maxLength={300} className="input" /></Field>
              </ActionForm>
            </div>
          )}
        </section>
      )}

      <section className="card p-5 space-y-3">
        <h2 className="font-semibold">المقابلات</h2>
        <ul className="space-y-3">
          {c.interviews.map((i) => {
            const mine = i.interviewerId === user.id;
            return (
              <li key={i.id} className="rounded-xl border border-neutral-200 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span><b>{formatDateTime(i.at)}</b> · {MODE_LABELS[i.mode]} · {i.interviewer.name}{i.place ? ` · ${i.place}` : ""}</span>
                  <span className="flex items-center gap-2">
                    {i.status === "CANCELLED" && <span className="text-xs text-neutral-500">ملغاة</span>}
                    {i.status === "DONE" && (seeOthers || mine) && i.verdict && <span className={`text-sm font-semibold ${VERDICT[i.verdict].cls}`}>{VERDICT[i.verdict].label} · {i.score}/5</span>}
                    {i.status === "SCHEDULED" && manage && <ConfirmForm action={cancelInterview} fields={{ id: i.id }} confirm="إلغاء المقابلة وإبلاغ المقابِل؟" label="إلغاء" className="text-xs text-red-700 hover:underline" />}
                  </span>
                </div>
                {i.status === "DONE" && (seeOthers || mine) && i.feedback && <p className="text-sm whitespace-pre-line text-neutral-700">{i.feedback}</p>}
                {i.status === "SCHEDULED" && (mine || edit) && (
                  <ActionForm action={interviewFeedback} submitLabel="حفظ تقييم المقابلة" className="space-y-2 rounded-xl bg-neutral-50 p-3">
                    <input type="hidden" name="id" value={i.id} />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="الدرجة"><select name="score" required defaultValue="" className="input"><option value="" disabled>1 إلى 5</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
                      <Field label="التوصية"><select name="verdict" required defaultValue="" className="input"><option value="" disabled>اختر</option>{Object.entries(VERDICT).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
                    </div>
                    <Field label="الملاحظات (نقاط القوة والمخاوف)"><textarea name="feedback" required minLength={10} rows={3} maxLength={3000} className="input" /></Field>
                  </ActionForm>
                )}
              </li>
            );
          })}
          {c.interviews.length === 0 && <li className="text-sm text-neutral-500">لا توجد مقابلات بعد.</li>}
        </ul>
        {!seeOthers && <p className="text-xs text-neutral-500">تظهر تقييمات المقابِلين الآخرين بعد تسليم تقييمك.</p>}
      </section>

      <section className="card p-5 space-y-3">
        <h2 className="font-semibold">السجل والملاحظات</h2>
        <Collapsible label="إضافة ملاحظة">
          <ActionForm action={addCandidateNote} submitLabel="إضافة"><input type="hidden" name="id" value={c.id} /><textarea name="text" required minLength={3} maxLength={2000} rows={2} className="input" /></ActionForm>
        </Collapsible>
        <ul className="divide-y divide-neutral-100">
          {c.notes.map((n) => (
            <li key={n.id} className="py-2 text-sm">
              <div className="flex justify-between text-xs text-neutral-500"><span>{n.author?.name ?? "المتقدم"}</span><span>{formatDateTime(n.createdAt)}</span></div>
              <p className={`whitespace-pre-line ${n.kind === "STAGE" ? "text-navy-700" : ""}`}>{n.text}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
