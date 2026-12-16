// تفاصيل الإسناد: ملخص المعاملة فقط (بلا بيانات مالية أو سرية)، المطلوب ومرفقاته، والإجراءات حسب الدور
import Link from "next/link";
import { notFound } from "next/navigation";
import { Paperclip } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import { Field } from "@/components/ui/Field";
import FilePicker from "@/components/ui/FilePicker";
import PageHeader from "@/components/ui/PageHeader";
import StageBadge from "@/components/ui/StageBadge";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, txNumber } from "@/lib/format";
import { HANDOFF_KIND_LABELS, HANDOFF_STATUS_LABELS, HANDOFF_STATUS_STYLES, handoffNumber } from "@/lib/handoff-labels";
import { RESULT_DOC, actsOnHandoff, managesHandoff, orgScope, sectionDirectory, seesHandoff } from "@/lib/handoffs";
import { riyadhToday } from "@/lib/time";
import { canSeeTx } from "@/lib/transactions";
import { answerHandoff, cancelHandoff, claimHandoff, routeHandoff } from "../actions";

export default async function HandoffPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const h = await db.txHandoff.findUnique({
    where: { id },
    include: {
      section: { select: { id: true, name: true } }, unit: { select: { name: true } },
      assignee: { select: { name: true } }, createdBy: { select: { name: true } }, closedBy: { select: { name: true } },
      documents: { orderBy: { createdAt: "asc" }, select: { id: true, fileName: true, title: true } },
      transaction: {
        select: {
          id: true, number: true, title: true, confidential: true, assigneeId: true, dueDate: true,
          stage: { select: { name: true, kind: true, color: true } }, assignee: { select: { name: true } },
          serviceType: { select: { name: true } }, company: { select: { name: true, client: { select: { name: true } } } },
          participants: { select: { userId: true } },
        },
      },
    },
  });
  if (!h) notFound();
  const scope = await orgScope(user.employeeId);
  if (!seesHandoff(user, scope, h, h.transaction)) notFound();
  await db.notification.updateMany({ where: { userId: user.id, href: `/handoffs/${h.id}`, readAt: null }, data: { readAt: new Date() } });

  const open = h.status === "OPEN";
  const acts = open && actsOnHandoff(user, scope, h);
  const manages = open && managesHandoff(user, scope, h);
  const canClaim = acts && !h.assigneeId && (h.kind === "REQUEST" || can(user, "requests", "EDIT"));
  const canAnswer = acts && (h.assigneeId === user.id || manages);
  const canCancel = open && (h.createdById === user.id || h.transaction.assigneeId === user.id || can(user, "requests", "MANAGE"));
  const seeTx = can(user, "requests") && canSeeTx(user, h.transaction);
  const members = manages ? (await sectionDirectory()).find((s) => s.id === h.sectionId)?.members.filter((m) => m.userId && (!h.unitId || m.unitId === h.unitId) && (h.kind === "REQUEST" || m.canTake)) ?? [] : [];
  const late = open && h.dueDate && h.dueDate < riyadhToday();
  const asked = h.documents.filter((d) => d.title !== RESULT_DOC);
  const answered = h.documents.filter((d) => d.title === RESULT_DOC);

  const Docs = ({ list }: { list: typeof h.documents }) => list.length ? (
    <ul className="flex flex-wrap gap-2">
      {list.map((d) => <li key={d.id}><a href={`/api/files/${d.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-50 px-2.5 py-1.5 text-xs hover:bg-neutral-100"><Paperclip size={13} aria-hidden="true" /> {d.fileName}</a></li>)}
    </ul>
  ) : null;

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title={`${HANDOFF_KIND_LABELS[h.kind]} ${handoffNumber(h.number)}`} crumbs={[{ label: "وارد الإدارات", href: "/handoffs" }, { label: handoffNumber(h.number) }]}
        actions={<Badge className={HANDOFF_STATUS_STYLES[h.status]}>{HANDOFF_STATUS_LABELS[h.status]}</Badge>} />

      <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <div className="space-y-6 lg:col-span-2">
          <section className="card space-y-3 p-5" aria-labelledby="ho-req">
            <h2 id="ho-req" className="font-semibold">{h.kind === "REQUEST" ? "المطلوب" : "ملاحظة التحويل"}</h2>
            <div className="whitespace-pre-line text-[15px] leading-7">{h.task ?? "—"}</div>
            <Docs list={asked} />
            <dl className="grid gap-3 border-t border-neutral-100 pt-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-neutral-500">إلى</dt><dd className="font-medium">{h.section.name}{h.unit && ` / ${h.unit.name}`}</dd></div>
              <div><dt className="text-xs text-neutral-500">لدى</dt><dd className="font-medium">{h.assignee?.name ?? <span className="text-amber-700">في وارد الإدارة — لم يُستلم</span>}</dd></div>
              <div><dt className="text-xs text-neutral-500">من</dt><dd className="font-medium">{h.createdBy.name} — {formatDateTime(h.createdAt)}{h.auto && " (تلقائي من قالب الخدمة)"}</dd></div>
              <div><dt className="text-xs text-neutral-500">الموعد</dt><dd className={`font-medium ${late ? "text-rose-700" : ""}`}>{h.dueDate ? formatDate(h.dueDate) : "—"}{late && " — متأخر"}</dd></div>
            </dl>
          </section>

          {(h.result || answered.length > 0) && (
            <section className="card space-y-3 p-5" aria-labelledby="ho-res">
              <h2 id="ho-res" className="font-semibold">{h.status === "REJECTED" ? "سبب الاعتذار" : h.status === "CANCELLED" ? "سبب الإلغاء" : "النتيجة"}</h2>
              {h.result && <div className="whitespace-pre-line text-[15px] leading-7">{h.result}</div>}
              <Docs list={answered} />
              {h.closedBy && h.closedAt && <div className="text-xs text-neutral-500">{h.closedBy.name} — {formatDateTime(h.closedAt)}</div>}
            </section>
          )}

          {canClaim && (
            <ActionForm action={claimHandoff} submitLabel={h.kind === "TRANSFER" ? "استلام المعاملة" : "استلام الطلب"} className="card p-5">
              <input type="hidden" name="id" value={h.id} />
              <div className="text-sm text-neutral-600">{h.kind === "TRANSFER" ? "تنتقل المعاملة إليك وتستلمها بتعهد من صفحتها." : "يُسجَّل الطلب باسمك ويُبلَّغ الطالب."}</div>
            </ActionForm>
          )}

          {canAnswer && h.kind === "REQUEST" && (
            <section className="card p-5" aria-labelledby="ho-ans">
              <h2 id="ho-ans" className="mb-3 font-semibold">الرد على الطلب</h2>
              <ActionForm action={answerHandoff} submitLabel="حفظ الرد" className="space-y-3">
                <input type="hidden" name="id" value={h.id} />
                <select name="decision" defaultValue="DONE" className="input" aria-label="القرار">
                  <option value="DONE">أُنجز المطلوب</option>
                  <option value="REJECTED">اعتذار (لا يمكن التنفيذ)</option>
                </select>
                <textarea name="result" rows={3} required placeholder="النتيجة (مثال: صدرت الفاتورة INV-0042) أو سبب الاعتذار" className="input" />
                <FilePicker name="files" multiple accept="application/pdf,image/*" label="إرفاق المخرجات (اختياري)" />
              </ActionForm>
            </section>
          )}
          {canAnswer && h.kind === "TRANSFER" && (
            <details className="card p-5">
              <summary className="cursor-pointer select-none text-sm font-medium text-rose-700">الاعتذار عن استلام المعاملة</summary>
              <ActionForm action={answerHandoff} submitLabel="تسجيل الاعتذار" className="mt-3 space-y-3">
                <input type="hidden" name="id" value={h.id} />
                <input type="hidden" name="decision" value="REJECTED" />
                <textarea name="result" rows={2} required placeholder="سبب الاعتذار" className="input" />
              </ActionForm>
            </details>
          )}
        </div>

        <aside className="space-y-6">
          <section className="card space-y-2 p-5 text-sm" aria-labelledby="ho-tx">
            <h2 id="ho-tx" className="font-semibold">المعاملة</h2>
            <div dir="ltr" className="text-end text-xs text-neutral-500">{txNumber(h.transaction.number)}</div>
            <div className="font-semibold">{h.transaction.title}</div>
            <div>{h.transaction.company.client.name}<span className="text-neutral-500"> — {h.transaction.company.name}</span></div>
            {h.transaction.serviceType && <div className="text-neutral-600">{h.transaction.serviceType.name}</div>}
            <div className="flex flex-wrap items-center gap-2"><StageBadge name={h.transaction.stage.name} kind={h.transaction.stage.kind} color={h.transaction.stage.color} /></div>
            <div className="text-neutral-600">المسؤول: {h.transaction.assignee?.name ?? "—"}</div>
            {seeTx
              ? <Link href={`/requests/all/${h.transaction.id}`} className="btn-secondary mt-2 w-full justify-center">فتح المعاملة</Link>
              : <div className="mt-2 rounded-lg bg-neutral-50 p-2 text-xs text-neutral-500">يظهر لك ملخص المعاملة فقط بحكم هذا الإسناد.</div>}
          </section>

          {manages && members.length > 0 && (
            <section className="card p-5" aria-labelledby="ho-route">
              <h2 id="ho-route" className="mb-3 font-semibold">{h.assigneeId ? "إعادة التوجيه" : "توجيه لعضو في الإدارة"}</h2>
              <ActionForm action={routeHandoff} submitLabel="توجيه" className="space-y-3">
                <input type="hidden" name="id" value={h.id} />
                <Field label="الموظف">
                  <select name="assigneeId" required defaultValue="" className="input">
                    <option value="" disabled>اختر</option>
                    {members.filter((m) => m.userId !== h.assigneeId).map((m) => <option key={m.userId} value={m.userId!}>{m.name} — {m.open} مهام{m.away ? " (غائب اليوم)" : ""}</option>)}
                  </select>
                </Field>
              </ActionForm>
            </section>
          )}

          {canCancel && (
            <details className="card p-5">
              <summary className="cursor-pointer select-none text-sm font-medium text-rose-700">إلغاء {h.kind === "TRANSFER" ? "التحويل" : "الطلب"}</summary>
              <ActionForm action={cancelHandoff} submitLabel="إلغاء" className="mt-3 space-y-3">
                <input type="hidden" name="id" value={h.id} />
                <textarea name="reason" rows={2} placeholder="السبب (اختياري)" className="input" />
              </ActionForm>
            </details>
          )}
        </aside>
      </div>
    </div>
  );
}
