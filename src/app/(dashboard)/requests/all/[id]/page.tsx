import Link from "next/link";
import { notFound } from "next/navigation";
import type { TxEventType } from "@prisma/client";
import { Lock, MessageCircle, Paperclip, Printer } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import { Field } from "@/components/ui/Field";
import FilePicker from "@/components/ui/FilePicker";
import PageHeader from "@/components/ui/PageHeader";
import StageBadge from "@/components/ui/StageBadge";
import { isOverdue } from "@/components/TransactionsTable";
import DeliveriesSection, { DELIVERY_INCLUDE } from "@/components/DeliveriesSection";
import DocumentsSection from "@/components/DocumentsSection";
import { AcceptPanel, AcceptanceRecord, ActionsCard, PendingExtension } from "@/components/TxActions";
import { ExternalCard, ParticipantsCard, RatingCard } from "@/components/TxExtras";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatSAR, txNumber } from "@/lib/format";
import {
  PRIORITY_LABELS, PRIORITY_STYLES, awaitingAcceptance, canAssign, canSeeTx, externalCommentWhatsapp, isManagerOf, isParticipant,
} from "@/lib/transactions";
import { addTransactionEvent, updateTransaction } from "../../actions";
import TransactionFields, { loadTxOptions } from "../../fields";

// شكل كل نوع حدث في سجل المتابعة
// كل نوع تعليق بخلفية بلون مختلف (card) ونقطة بنفس اللون على الخط الزمني
const EVENT_STYLE: Record<TxEventType, { dot: string; label?: string; card: string }> = {
  NOTE: { dot: "bg-sky-500", card: "bg-sky-50 border-sky-200" },
  ASSIGN: { dot: "bg-violet-500", label: "إسناد", card: "bg-violet-50 border-violet-200" },
  ACCEPT: { dot: "bg-teal-500", label: "استلام بتعهد", card: "bg-teal-50 border-teal-200" },
  EXTENSION: { dot: "bg-amber-500", label: "تأجيل", card: "bg-amber-50 border-amber-200" },
  WARNING: { dot: "bg-rose-600", label: "لفت نظر", card: "bg-rose-50 border-rose-300 text-rose-900" },
  DELIVERY: { dot: "bg-green-600", label: "تسليم", card: "bg-green-50 border-green-200" },
  SHARE: { dot: "bg-yellow-500", label: "مشاركة", card: "bg-yellow-50 border-yellow-200" },
  EXTERNAL: { dot: "bg-orange-500", label: "إسناد خارجي", card: "bg-orange-50 border-orange-200" },
  RATING: { dot: "bg-fuchsia-500", label: "تقييم", card: "bg-fuchsia-50 border-fuchsia-200" },
};
// التعليق الخارجي للعميل وتغيير المرحلة لهما لونان خاصان
const STAGE_CARD = { dot: "bg-indigo-500", card: "bg-indigo-50 border-indigo-200" };
const EXTERNAL_CARD = { dot: "bg-emerald-500", card: "bg-emerald-50 border-emerald-300" };
const sizeLabel = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} ميجا` : `${Math.ceil(n / 1024)} ك.ب`);

export default async function TransactionPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSection("requests");
  const { id } = await params;
  const tx = await db.transaction.findUnique({
    where: { id },
    include: {
      company: { include: { client: true } },
      stage: true, serviceType: true, govEntity: true,
      assignee: { select: { name: true, employee: { select: { jobTitle: true } } } },
      createdBy: { select: { name: true } },
      events: {
        orderBy: { createdAt: "desc" },
        include: { stage: true, user: { select: { name: true } }, attachments: { select: { id: true, fileName: true, mimeType: true, size: true } } },
      },
      participants: { orderBy: { createdAt: "asc" }, select: { userId: true, user: { select: { name: true } } } },
      externals: { orderBy: { createdAt: "desc" }, include: { createdBy: { select: { name: true } } } },
      ratings: { include: { ratedBy: { select: { name: true } } } },
      documents: { orderBy: { createdAt: "asc" }, include: { uploadedBy: { select: { name: true } } } },
      deliveries: { orderBy: { deliveredAt: "desc" }, include: DELIVERY_INCLUDE },
      acceptances: { orderBy: { createdAt: "desc" }, take: 1, include: { user: { select: { name: true } } } },
      extensionRequests: { where: { status: "PENDING" }, include: { requestedBy: { select: { name: true } } } },
    },
  });
  if (!tx || !canSeeTx(user, tx)) notFound();

  const pendingExt = tx.extensionRequests[0];
  // فتح المعاملة يُعلِّم إشعاراتها كمقروءة لهذا المستخدم
  await db.notification.updateMany({ where: { userId: user.id, href: `/requests/all/${tx.id}`, readAt: null }, data: { readAt: new Date() } });
  const [stages, options, doneStage, canDecideExt, canWarn, managesAssignee] = await Promise.all([
    db.stage.findMany({ where: { OR: [{ active: true }, { id: tx.stageId }] }, orderBy: { order: "asc" } }),
    loadTxOptions(db, undefined, tx),
    db.stage.findFirst({ where: { active: true, kind: "DONE" }, orderBy: { order: "asc" }, select: { name: true } }),
    pendingExt ? isManagerOf(db, user, pendingExt.requestedById) : false,
    tx.stage.kind === "OPEN" ? isManagerOf(db, user, tx.assigneeId) : false,
    isManagerOf(db, user, tx.assigneeId),
  ]);
  const edit = can(user, "requests", "EDIT");
  const waiting = awaitingAcceptance(tx);
  const isAssignee = tx.assigneeId === user.id;
  const total = tx.fee || tx.govFees ? Number(tx.fee ?? 0) + Number(tx.govFees ?? 0) : null;
  const acceptance = tx.acceptedAt ? tx.acceptances[0] : undefined;
  const participant = isParticipant(user.id, tx);
  const canComment = edit || participant;
  const rating = tx.ratings.find((r) => r.userId === tx.assigneeId) ?? null;
  const canRate = edit && tx.stage.kind === "DONE" && !!tx.assigneeId && managesAssignee;
  const showRating = canRate || (!!rating && (tx.assigneeId === user.id || managesAssignee || can(user, "requests", "MANAGE")));
  const comments = tx.events.filter((e) => e.note || e.stage || e.attachments.length);

  const info: [string, React.ReactNode][] = [
    ["الشركة", <Link key="c" href={`/clients/companies/${tx.company.id}`} className="link">{tx.company.name}</Link>],
    ["العميل", <Link key="cl" href={`/clients/directory/${tx.company.client.id}`} className="link">{tx.company.client.name}</Link>],
    ["السجل التجاري", tx.company.crNumber],
    ["نوع الخدمة", tx.serviceType?.name],
    ["الجهة الحكومية", tx.govEntity?.name],
    ["رقم الطلب على المنصة", tx.platformRef],
    ["الموظف المسؤول", tx.assignee && <span key="a">{tx.assignee.name}{waiting && <span className="block text-xs text-amber-700">بانتظار الاستلام</span>}</span>],
    ["الموعد المستهدف", tx.dueDate && <span key="d" className={isOverdue(tx) ? "text-rose-600" : ""}>{formatDate(tx.dueDate)}{isOverdue(tx) && " (متأخرة)"}</span>],
    ["الأولوية", <Badge key="p" className={PRIORITY_STYLES[tx.priority]}>{PRIORITY_LABELS[tx.priority]}</Badge>],
    ["أتعاب المكتب", formatSAR(tx.fee)],
    ["الرسوم الحكومية", formatSAR(tx.govFees)],
    ["الإجمالي", formatSAR(total)],
    ["أنشأها", `${tx.createdBy.name} — ${formatDate(tx.createdAt)}`],
    ["رقم المعاملة", <span key="n" dir="ltr">{txNumber(tx.number)}</span>],
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={tx.title}
        crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: txNumber(tx.number) }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {tx.confidential && <Badge className="bg-navy-900 text-gold-300 ring-gold-500/40"><Lock size={12} className="inline" /> سرية</Badge>}
            {tx.priority !== "NORMAL" && <Badge className={PRIORITY_STYLES[tx.priority]}>{PRIORITY_LABELS[tx.priority]}</Badge>}
            <StageBadge name={tx.stage.name} kind={tx.stage.kind} />
            <Link href={`/requests/all/${tx.id}/print`} className="btn-secondary !py-1.5"><Printer size={15} /> طباعة / PDF</Link>
          </div>
        }
      />

      {waiting && isAssignee && (
        <AcceptPanel txId={tx.id} txNo={txNumber(tx.number)} userName={user.name} jobTitle={tx.assignee?.employee?.jobTitle} dueDate={tx.dueDate} />
      )}
      {waiting && !isAssignee && (
        <p className="card p-4 text-sm font-semibold text-amber-800">
          بانتظار استلام {tx.assignee?.name} للمعاملة بتعهد. لا يمكن تغيير مرحلتها قبل ذلك.
        </p>
      )}
      {acceptance && <AcceptanceRecord a={acceptance} />}
      {pendingExt && <PendingExtension r={pendingExt} canDecide={canDecideExt} />}

      {/* ثلاثة أعمدة: البيانات يميناً، التعليقات في الوسط (المساحة الأكبر)، الإجراءات يساراً */}
      <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)_19rem] [&>*]:min-w-0">
        <aside className="space-y-6">
          <div className="card p-5">
            <h2 className="mb-3 font-semibold">بيانات المعاملة</h2>
            <dl className="space-y-3">
              {info.filter(([, value]) => value && value !== "—").map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-neutral-500">{label}</dt>
                  <dd className="text-sm font-medium text-right" dir="auto">{value}</dd>
                </div>
              ))}
            </dl>
            {tx.description && <p className="mt-4 text-sm text-neutral-600 whitespace-pre-line border-t border-neutral-100 pt-4">{tx.description}</p>}
          </div>
        </aside>

        <section className="order-first space-y-4 lg:order-none" aria-label="التعليقات وسجل المتابعة">
          {canComment && <div className="card p-5">
            <h2 className="font-semibold mb-3">إضافة تعليق أو تحديث</h2>
            <ActionForm action={addTransactionEvent} submitLabel="إرسال" className="space-y-3">
              <input type="hidden" name="id" value={tx.id} />
              <textarea name="note" rows={4} placeholder="اكتب تعليقك… مثال: تم رفع الطلب على المنصة وفي انتظار الرد" className="input text-base" aria-label="نص التعليق" />
              <div className="grid gap-3 sm:grid-cols-2">
                {edit && <Field label="المرحلة">
                  <select name="stageId" defaultValue={tx.stageId} disabled={waiting} className="input">
                    {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </Field>}
                <Field label="مرفقات (حتى 3 ملفات PDF أو صور، 10 ميجا إجمالاً)">
                  <FilePicker name="files" multiple accept="application/pdf,image/jpeg,image/png,image/webp" />
                </Field>
              </div>
              {waiting && edit && <p className="text-xs text-amber-700">تُفعَّل المرحلة بعد استلام المسؤول للمعاملة.</p>}
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="external" className="mt-1 size-4 accent-brand-600" />
                <span>تعليق خارجي موجّه للعميل <span className="block text-xs text-neutral-500">يظهر بشارة خاصة، ويمكن إرساله للعميل على واتساب. التعليق الداخلي لفريق العمل فقط.</span></span>
              </label>
            </ActionForm>
          </div>}

          <div className="card p-5">
            <h2 className="font-semibold mb-4">التعليقات وسجل المتابعة <span className="mr-1 rounded-full bg-neutral-100 px-2 text-xs text-neutral-600 tabular-nums">{comments.length}</span></h2>
            {comments.length === 0 && <p className="text-sm text-neutral-500">لا توجد تعليقات بعد.</p>}
            <ol className="relative border-r-2 border-neutral-200 pr-5 space-y-4">
              {comments.map((e) => {
                const st = EVENT_STYLE[e.type];
                const tone = e.external ? EXTERNAL_CARD : e.type === "NOTE" && e.stage ? STAGE_CARD : st;
                const wa = e.external && e.note ? externalCommentWhatsapp({
                  phone: tx.company.client.phone, clientName: tx.company.client.name, txTitle: tx.title, txNo: txNumber(tx.number), body: e.note,
                }) : null;
                return (
                  <li key={e.id} className={`relative rounded-xl border p-3.5 ${tone.card}`}>
                    <span className={`absolute -right-[33px] top-4 w-3 h-3 rounded-full ring-4 ring-white ${tone.dot}`} />
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <b className="text-sm text-navy-900">{e.user.name}</b>
                      <span className="text-xs text-neutral-500">{formatDateTime(e.createdAt)}</span>
                      {e.stage && <StageBadge name={e.stage.name} kind={e.stage.kind} />}
                      {st.label && <Badge className="bg-white/80 text-neutral-700 ring-neutral-200">{st.label}</Badge>}
                      {e.external
                        ? <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">تعليق خارجي للعميل</Badge>
                        : e.type === "NOTE" && e.note && !e.stage && <Badge className="bg-white/80 text-neutral-600 ring-neutral-200">داخلي</Badge>}
                    </div>
                    {e.note && <p className="mt-2 text-[17px] font-bold leading-8 text-navy-900 whitespace-pre-line">{e.note}</p>}
                    {e.attachments.length > 0 && (
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {e.attachments.map((a) => (
                          <li key={a.id}>
                            <a href={`/api/files/${a.id}`} target="_blank" rel="noopener" className="inline-flex max-w-64 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs hover:bg-neutral-50">
                              <Paperclip size={13} className="shrink-0" /> <span className="truncate">{a.fileName}</span> <span className="shrink-0 text-neutral-400">{sizeLabel(a.size)}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                    {wa && <a href={wa} target="_blank" rel="noopener" className="mt-1.5 inline-flex items-center gap-1 text-xs text-emerald-700 hover:underline"><MessageCircle size={13} /> إرسال للعميل على واتساب</a>}
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        <aside className="space-y-6 lg:col-span-2 xl:col-span-1 lg:grid lg:grid-cols-2 lg:gap-6 lg:space-y-0 xl:block xl:space-y-6 [&>*]:min-w-0">
          <ActionsCard
            txId={tx.id} users={options.users} assigneeId={tx.assigneeId} dueDate={tx.dueDate}
            canAssign={tx.stage.kind === "OPEN" && canAssign(user, tx)}
            canRequestExtension={isAssignee && !waiting && tx.stage.kind === "OPEN" && !pendingExt && edit}
            canWarn={canWarn}
          />
          <ParticipantsCard
            txId={tx.id} participants={tx.participants} users={options.users} assigneeId={tx.assigneeId} userId={user.id}
            canShare={edit && (isAssignee || can(user, "requests", "MANAGE"))}
          />
          <ExternalCard txId={tx.id} externals={tx.externals} canEdit={edit} open={tx.stage.kind === "OPEN"} />
          {showRating && <RatingCard txId={tx.id} rating={rating} canRate={canRate} assigneeName={tx.assignee?.name} />}
        </aside>
      </div>

      {edit && <Collapsible label="تعديل بيانات المعاملة">
        <ActionForm action={updateTransaction} submitLabel="حفظ التعديلات" resetOnSuccess={false}>
          <TransactionFields tx={tx} options={options} canEditDue={can(user, "requests", "MANAGE")} />
        </ActionForm>
      </Collapsible>}

      <DocumentsSection
        ownerType="transaction" ownerId={tx.id} title="المخرجات" documents={tx.documents} userId={user.id}
        canUpload={edit} canManage={can(user, "requests", "MANAGE")}
        deliveredIds={new Set(tx.deliveries.flatMap((d) => d.documents.map((x) => x.id)))}
      />

      <DeliveriesSection
        tx={tx} deliveries={tx.deliveries} outputs={tx.documents} doneStageName={doneStage?.name}
        canEdit={edit} canManage={can(user, "requests", "MANAGE")}
      />
    </div>
  );
}
