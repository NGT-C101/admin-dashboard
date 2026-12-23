import { Fragment } from "react";
import { extraNotes, readChecks } from "@/lib/service-checklist";
import Link from "next/link";
import ClientAlertBanner from "@/components/clients/ClientAlertBanner";
import RequiredDocsCard from "@/components/clients/RequiredDocsCard";
import TrackLinkCard from "@/components/TrackLinkCard";
import { trackUrl, trackWhatsapp } from "@/lib/track";
import { ConfidentialBadge } from "@/components/ui/TxFlags";
import { notFound } from "next/navigation";
import type { TxEventType } from "@prisma/client";
import { CopyPlus, Heart, LibraryBig, MessageCircle, Paperclip, Printer, QrCode, Receipt, ListTodo } from "lucide-react";
import { TimelineDay, TimelineIcon, timelineDayKey } from "@/components/vis/Timeline";
import { recentChangeSince } from "@/lib/gov-library";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import { Field } from "@/components/ui/Field";
import FilePicker from "@/components/ui/FilePicker";
import StageBadge from "@/components/ui/StageBadge";
import TxStickyBar from "@/components/vis/TxStickyBar";
import TxPassport from "@/components/tx/TxPassport";
import { FollowButton, MyReminders, PrivateNoteCard, RemindMe } from "@/components/ease/PersonalTools";
import TxVaultCard from "@/components/tx/TxVaultCard";
import TxLettersCard from "@/components/tx/TxLettersCard";
import OverdueBanner from "@/components/clients/OverdueBanner";
import TxTabs, { type TxTabKey } from "@/components/tx/TxTabs";
import EscalationCard from "@/components/tx/EscalationCard";
import PathStepper from "@/components/tx/PathStepper";
import { txCountdown } from "@/lib/tx-countdown";
import { gateSignals } from "@/lib/tx-gate";
import { fingerprint, getHourlyRate } from "@/lib/tx-fingerprint";
import FinanceFingerprint from "@/components/tx/FinanceFingerprint";
import { txProgress } from "@/lib/tx-tower";
import { entityGov } from "@/lib/gov-logos";
import { logoUrl } from "@/lib/crm";
import { isOverdue } from "@/components/TransactionsTable";
import DeliveriesSection, { DELIVERY_INCLUDE } from "@/components/DeliveriesSection";
import DeleteCommentButton from "@/components/DeleteCommentButton";
import DocumentsSection from "@/components/DocumentsSection";
import { AcceptPanel, AcceptanceRecord, ActionsCard, PendingExtension } from "@/components/TxActions";
import { ExternalCard, ParticipantsCard, RatingCard } from "@/components/TxExtras";
import { TxSurveyCard } from "@/components/pr/SurveyParts";
import { canSendSurvey } from "@/lib/surveys";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatSAR, txNumber } from "@/lib/format";
import {
  PRIORITY_LABELS, awaitingAcceptance, canAssign, canSeeTx, externalCommentWhatsapp, isManagerOf, isParticipant, visibleTxWhere,
} from "@/lib/transactions";
import { doneDays, durationStats, expectedFinish, govChecklist, statsFor, txRisk } from "@/lib/tx-insights";
import { ChecklistCard, InsightCard, SimilarCard } from "@/components/TxInsights";
import { addTransactionEvent, updateTransaction } from "../../actions";
import { GovNotesCard, StuckBadge, WaitingBadge, WaitingCard } from "@/components/TxWorkflow";
import { GOV_NOTE_KIND_LABELS, daysAr, daysSince, stageUpdateWhatsapp, stuckLevel, waitingWhatsapp } from "@/lib/tx-workflow";
import { ChildrenCard, PaymentsCard } from "@/components/TxFinance";
import TxReplyPicker from "@/components/TxReplyPicker";
import TxAssistant from "@/components/TxAssistant";
import TxPhasesCard from "@/components/TxPhasesCard";
import { txPhases } from "@/lib/tx-phases";
import TxInvoicesCard from "@/components/TxInvoicesCard";
import { fawziOn } from "@/lib/fawzi-settings";
import { ChangesCard, ReviewCard } from "@/components/TxQuality";
import { ApprovalsCard, TimeCard } from "@/components/TxTools";
import { REPLY_CATEGORY } from "@/lib/tx-finance";
import TransactionFields, { loadTxOptions } from "../../fields";
import HandoffCard from "@/components/handoffs/HandoffCard";
import { sectionDirectory } from "@/lib/handoffs";
import { riyadhToday } from "@/lib/time";
import { getSlaPolicy, scaleDays } from "@/lib/client-sla";
import TierBadge from "@/components/clients/TierBadge";

// شكل كل نوع حدث في سجل المتابعة
// «بطاقات الهوية»: كل نوع تعليق ببطاقة بتدرّج من ألوان هوية NGT (اختيار المالك)
type Tone = { bg: string; fg: string; muted: string; dot: string; dark: boolean };
const tone = (from: string, to: string, fg: string, muted: string, dark: boolean): Tone => ({ bg: `linear-gradient(135deg, ${from}, ${to})`, fg, muted, dot: from, dark });
const NAVY = tone("#0B1733", "#1B3268", "#FFFFFF", "#C9D3EA", true);
const EVENT_STYLE: Record<TxEventType, { label?: string; tone: Tone }> = {
  NOTE: { tone: NAVY },
  ASSIGN: { label: "إسناد", tone: tone("#F7F3EE", "#E9E1D4", "#0B1733", "#5A5A5A", false) },
  ACCEPT: { label: "استلام بتعهد", tone: tone("#0F3D3A", "#1F5E57", "#FFFFFF", "#CBE5E0", true) },
  EXTENSION: { label: "تأجيل", tone: tone("#EFE6D6", "#DCC9A6", "#2A1F0A", "#6B5321", false) },
  WARNING: { label: "لفت نظر", tone: tone("#B10302", "#D63A2F", "#FFFFFF", "#FFD9D6", true) },
  DELIVERY: { label: "تسليم", tone: tone("#14532D", "#1F7A45", "#FFFFFF", "#CDEBD7", true) },
  SHARE: { label: "مشاركة", tone: tone("#E3E8F3", "#C9D3EA", "#0B1733", "#4A5875", false) },
  EXTERNAL: { label: "إسناد خارجي", tone: tone("#7A4A12", "#A8692A", "#FFFFFF", "#F3DDC0", true) },
  RATING: { label: "تقييم", tone: tone("#8A6416", "#C0912F", "#FFFFFF", "#F8EBC8", true) },
  WAITING: { label: "بانتظار العميل", tone: tone("#E6EEF5", "#C7D8E8", "#0B2440", "#4A6178", false) },
  GOV_NOTE: { label: "ملاحظة الجهة", tone: tone("#4A1D5E", "#6E3388", "#FFFFFF", "#E5D2EE", true) },
  HANDOFF: { label: "إسناد بين الإدارات", tone: tone("#0E3B5C", "#1D5F8C", "#FFFFFF", "#CFE3F2", true) },
};
// التعليق الخارجي للعميل ذهبي، وتغيير المرحلة عنابي
const STAGE_TONE = tone("#5E1414", "#8E2424", "#FFFFFF", "#F1CFCF", true);
const EXTERNAL_TONE = tone("#F8EBC8", "#E4C27A", "#2A1F0A", "#6B5321", false);
const sizeLabel = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} ميجا` : `${Math.ceil(n / 1024)} ك.ب`);

const TABS: TxTabKey[] = ["overview", "path", "quality", "docs", "log", "gov"];

export default async function TransactionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const user = await requireSection("requests");
  const { id } = await params;
  const sp = await searchParams;
  const tab: TxTabKey = TABS.includes(sp.tab as TxTabKey) ? (sp.tab as TxTabKey) : "overview";
  const tx = await db.transaction.findUnique({
    where: { id },
    include: {
      company: { include: { client: true } },
      worker: { select: { name: true, iqamaNumber: true } }, complianceItem: { select: { title: true } },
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
      survey: true,
      steps: { orderBy: { order: "asc" }, include: { doneBy: { select: { name: true } } } },
      govNotes: { orderBy: { createdAt: "desc" }, include: { createdBy: { select: { name: true } } } },
      parent: { select: { id: true, number: true, title: true } },
      batch: { select: { id: true, title: true, _count: { select: { transactions: true } } } },
      children: { orderBy: { createdAt: "asc" }, select: { id: true, number: true, title: true, dueDate: true, stage: { select: { name: true, kind: true, color: true } }, assignee: { select: { name: true } } } },
      payments: { orderBy: { paidAt: "desc" }, include: { createdBy: { select: { name: true } }, receipts: { select: { id: true, fileName: true } } } },
      reviews: { orderBy: { createdAt: "desc" }, include: { requestedBy: { select: { name: true } }, reviewer: { select: { name: true } } } },
      changes: { orderBy: { createdAt: "desc" }, take: 100, include: { user: { select: { name: true } } } },
      approvals: { orderBy: { createdAt: "desc" }, include: { requestedBy: { select: { name: true } } } },
      timeLogs: { orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 200, include: { user: { select: { name: true } } } },
      escalations: { orderBy: { createdAt: "desc" }, take: 50 },
      handoffs: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true, number: true, kind: true, status: true, task: true, result: true, dueDate: true, createdAt: true,
          section: { select: { name: true } }, unit: { select: { name: true } }, assignee: { select: { name: true } }, createdBy: { select: { name: true } },
        },
      },
    },
  });
  if (!tx || !canSeeTx(user, tx)) notFound();

  const pendingExt = tx.extensionRequests[0];
  // دليل الأقسام لنموذج الإسناد (للمعاملة الجارية ولمن يعدّل)، والإدارات التي تنتظرها المعاملة الآن
  const directory = tx.stage.kind === "OPEN" && can(user, "requests", "EDIT") ? await sectionDirectory() : null;
  const waitingOn = [...new Set(tx.handoffs.filter((h) => h.status === "OPEN" && h.kind === "REQUEST").map((h) => h.unit?.name ?? h.section.name))];
  // فتح المعاملة يُعلِّم إشعاراتها كمقروءة لهذا المستخدم
  await db.notification.updateMany({ where: { userId: user.id, href: `/requests/all/${tx.id}`, readAt: null }, data: { readAt: new Date() } });
  const [stages, options, doneStage, canDecideExt, canWarn, managesAssignee, pastReasons, replies, childServices] = await Promise.all([
    db.stage.findMany({ where: { OR: [{ active: true }, { id: tx.stageId }] }, orderBy: { order: "asc" } }),
    loadTxOptions(db, undefined, tx),
    db.stage.findFirst({ where: { active: true, kind: "DONE" }, orderBy: { order: "asc" }, select: { name: true } }),
    pendingExt ? isManagerOf(db, user, pendingExt.requestedById) : false,
    tx.stage.kind === "OPEN" ? isManagerOf(db, user, tx.assigneeId) : false,
    isManagerOf(db, user, tx.assigneeId),
    // أسباب الرفض السابقة لنفس الجهة لتوحيد الصياغة في التقارير
    db.txGovNote.findMany({
      where: tx.govEntityId ? { transaction: { govEntityId: tx.govEntityId } } : {}, distinct: ["reason"], orderBy: { createdAt: "desc" }, take: 30, select: { reason: true },
    }),
    db.messageTemplate.findMany({ where: { category: REPLY_CATEGORY, active: true }, orderBy: [{ usedCount: "desc" }, { title: "asc" }], select: { id: true, title: true, body: true } }),
    !tx.parentId && can(user, "requests", "EDIT")
      ? db.serviceType.findMany({ where: { active: true }, orderBy: [{ govEntity: { order: "asc" } }, { order: "asc" }], select: { id: true, name: true, govEntity: { select: { name: true } } } })
      : [],
  ]);
  const open = tx.stage.kind === "OPEN";
  // آخر تغيير أعلنته الجهة على الخدمة خلال الفترة الأخيرة (مكتبة الإجراءات)
  const guideChange = open && tx.serviceTypeId
    ? await db.serviceGuideChange.findFirst({ where: { serviceTypeId: tx.serviceTypeId, createdAt: { gte: recentChangeSince() } }, orderBy: { createdAt: "desc" }, select: { note: true, effectiveOn: true, createdAt: true } })
    : null;
  // الذكاء: الموعد المتوقع ومؤشر الخطر من المعاملات المماثلة المنجزة، قائمة الفحص من ملاحظات الجهات، والمعاملات المشابهة
  const [durStats, checklist, similar, phases] = await Promise.all([
    open ? durationStats(db, [tx.serviceTypeId]) : null,
    open && tx.serviceTypeId ? govChecklist(db, tx.serviceTypeId, tx.id) : [],
    tx.serviceTypeId ? db.transaction.findMany({
      where: { AND: [visibleTxWhere(user), { serviceTypeId: tx.serviceTypeId, stage: { kind: "DONE" }, id: { not: tx.id } }] },
      orderBy: { stageChangedAt: "desc" }, take: 5,
      select: {
        id: true, number: true, title: true, createdAt: true, stageChangedAt: true, pausedDays: true, company: { select: { name: true } }, assignee: { select: { name: true } },
        _count: { select: { documents: true, govNotes: true } },
      },
    }) : [],
    txPhases(tx.id),
  ]);
  const st = durStats ? statsFor(durStats, tx) : null;
  const exp = open ? expectedFinish(tx, st) : null;
  const risk = open ? txRisk({ ...tx, openGovNotes: tx.govNotes.filter((n) => !n.resolvedAt).length, lastActivity: tx.events[0]?.createdAt ?? null }, st) : null;
  const pendingReview = tx.reviews.find((x) => x.approved === null);
  const reviewRequired = stages.some((s) => s.requireReview && s.active);
  const inStage = daysSince(tx.stageChangedAt);
  const tier = tx.company.client.tier;
  const escalatePct = tier === "STANDARD" ? 100 : (await getSlaPolicy(db))[tier].escalatePct; // مستوى خدمة العميل يسرّع التصعيد
  const stageMax = tx.stage.maxDays ? scaleDays(tx.stage.maxDays, escalatePct) : null;
  const stuck = stuckLevel(tx, Date.now(), escalatePct);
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
  const openGovNotes = tx.govNotes.filter((n) => !n.resolvedAt).length;
  const pendingApprovals = tx.approvals.filter((a) => a.status === "PENDING").length;
  const progress = txProgress(tx, stages.filter((x) => x.active && x.kind === "OPEN").map((x) => x.order));
  const countdown = txCountdown(tx);
  const hourlyRate = tab === "quality" && edit ? await getHourlyRate() : 0;
  const tUrl = tx.trackToken ? await trackUrl(tx.trackToken) : null;
  // منجزة ولم تصدر لها فاتورة: تنبيه لفريق الحسابات في النظرة العامة مع رابط لإصدارها
  const unbilled = tab === "overview" && tx.stage.kind === "DONE" && can(user, "accounts", "EDIT")
    && !(await db.invoice.count({ where: { transactionId: tx.id, kind: "INVOICE", status: { not: "DRAFT" } } }));
  // متغيرات الردود الجاهزة ورسائل إبلاغ العميل
  const vars = {
    "اسم_العميل": tx.company.client.name, "الشركة": tx.company.name, "رقم_المعاملة": txNumber(tx.number), "عنوان_المعاملة": tx.title,
    "المرحلة": tx.stage.name, "الموعد": tx.dueDate ? formatDate(tx.dueDate) : "", "رابط_المتابعة": "", "الموظف": tx.assignee?.name ?? "",
  };
  const tWa = tUrl ? trackWhatsapp(tx.company.client.phone, { clientName: tx.company.client.name, url: tUrl, title: tx.title, number: tx.number }) : null;

  if (tUrl) vars["رابط_المتابعة"] = tUrl;
  const info: [string, React.ReactNode][] = [
    ["الشركة", <Link key="c" href={`/clients/companies/${tx.company.id}`} className="link">{tx.company.name}</Link>],
    ["السجل التجاري", tx.company.crNumber],
    ...(tx.worker ? [["العامل", <Link key="w" href={`/clients/companies/${tx.company.id}?tab=workers`} className="link">{tx.worker.name}{tx.worker.iqamaNumber && ` (${tx.worker.iqamaNumber})`}</Link>] as [string, React.ReactNode]] : []),
    ...(tx.complianceItem ? [["البند النظامي", <Link key="cm" href={`/clients/companies/${tx.company.id}?tab=compliance`} className="link">{tx.complianceItem.title}</Link>] as [string, React.ReactNode]] : []),
    ["رقم الطلب على المنصة", tx.platformRef],
    ["الموعد المستهدف", tx.dueDate && <span key="d" className={isOverdue(tx) ? "text-rose-600" : ""}>{formatDate(tx.dueDate)}{isOverdue(tx) && " (متأخرة)"}
      {tx.pausedDays > 0 && <span className="block text-xs text-sky-700">مُدِّد {daysAr(tx.pausedDays)} بسبب انتظار العميل</span>}</span>],
    ["المدة المعيارية للخدمة", tx.serviceType?.slaDays ? daysAr(tx.serviceType.slaDays) : null],
    ["في المرحلة الحالية منذ", open && <span key="st" className={stuck ? "font-semibold text-orange-700" : ""}>{daysAr(inStage)}{stageMax && <span className="text-xs text-neutral-500"> (الحد {daysAr(stageMax)})</span>}</span>],
    ["أتعاب المكتب", formatSAR(tx.fee)],
    ["الرسوم الحكومية", formatSAR(tx.govFees)],
    ["الإجمالي", formatSAR(total)],
    ["أنشأها", `${tx.createdBy.name} — ${formatDate(tx.createdAt)}`],
  ];

  return (
    <div className="space-y-5">
      <nav className="flex items-center gap-1.5 text-sm text-neutral-500" aria-label="مسار التنقل">
        <Link href="/requests/all" className="hover:underline">المعاملات</Link><span aria-hidden="true">‹</span><span dir="ltr" className="nx-num">{txNumber(tx.number)}</span>
        {tx.batch && <span className="ms-auto">ضمن دفعة <Link href={`/requests/batches/${tx.batch.id}`} prefetch={false} className="font-semibold text-gold-300 hover:underline">{tx.batch.title}</Link> ({tx.batch._count.transactions} معاملات)</span>}
      </nav>
      <TxPassport
        number={txNumber(tx.number)} title={tx.title} stage={tx.stage} priority={{ key: tx.priority, label: PRIORITY_LABELS[tx.priority] }}
        client={{ id: tx.company.client.id, name: tx.company.client.name, logo: tx.company.client.logoKey ? logoUrl("client", tx.company.client) : null }}
        company={{ id: tx.company.id, name: tx.company.name }} gov={{ key: entityGov(tx.govEntity?.name), name: tx.govEntity?.name ?? null }}
        dept={tx.serviceType?.department ?? null} service={tx.serviceType?.name ?? null} assignee={tx.assignee?.name ?? null} awaitingAccept={waiting}
        createdAt={tx.createdAt} dueDate={tx.dueDate} slaDays={tx.serviceType?.slaDays ?? null} fee={tx.fee != null ? Number(tx.fee) : null}
        progress={progress} countdown={countdown} currentStep={open ? tx.steps.find((x) => !x.doneAt)?.title ?? null : null}
        flags={(tx.confidential || tier !== "STANDARD" || (open && tx.waitingSince) || stuck > 0 || (open && waitingOn.length > 0)) ? <>
          {tx.confidential && <ConfidentialBadge />}
          {tier !== "STANDARD" && <TierBadge tier={tier} />}
          {open && waitingOn.length > 0 && <span className="inline-flex items-center rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-900">بانتظار {waitingOn.join("، ")}</span>}
          {open && tx.waitingSince && <WaitingBadge since={tx.waitingSince} />}
          {stuck > 0 && <StuckBadge days={inStage} />}
        </> : null}
        actions={<>
          <FollowButton userId={user.id} txId={tx.id} />
          <RemindMe type="tx" id={tx.id} />
          <Link href={`/requests/all/${tx.id}/print`} className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-sm hover:bg-white/10"><Printer size={15} aria-hidden="true" /> طباعة / PDF</Link>
          <Link href={`/requests/all/${tx.id}/cover`} className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-sm hover:bg-white/10"><QrCode size={15} aria-hidden="true" /> غلاف الملف</Link>
          <Link href={`/tasks?new=1&tx=${encodeURIComponent(txNumber(tx.number))}`} prefetch={false} className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-sm hover:bg-white/10"><ListTodo size={15} aria-hidden="true" /> مهمة جديدة</Link>
          {tx.serviceTypeId && <Link href={`/requests/library/${tx.serviceTypeId}`} prefetch={false} className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-sm hover:bg-white/10"><LibraryBig size={15} aria-hidden="true" /> دليل الإجراء</Link>}
          {edit && <Link href={`/requests/all/new?${new URLSearchParams({ clientId: tx.company.client.id, companyId: tx.company.id, ...(tx.serviceTypeId ? { serviceId: tx.serviceTypeId } : {}), title: tx.title })}`} prefetch={false} className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-sm hover:bg-white/10"><CopyPlus size={15} aria-hidden="true" /> معاملة مشابهة</Link>}
        </>}
      />
      <TxStickyBar number={txNumber(tx.number)} title={tx.title} progress={typeof progress === "number" ? progress : null}
        due={tx.dueDate && open ? `الموعد ${formatDate(tx.dueDate)}` : null}>
        <StageBadge name={tx.stage.name} kind={tx.stage.kind} color={tx.stage.color} />
      </TxStickyBar>
      {open && guideChange && (
        <div role="status" className="card border-s-4 border-amber-500 p-3 text-sm">
          <b className="text-amber-800">تغيير حديث من الجهة على هذه الخدمة:</b> <span className="text-neutral-800">{guideChange.note}</span>
          <span className="block text-xs text-neutral-500">{guideChange.effectiveOn ? `يسري من ${formatDate(guideChange.effectiveOn)} · ` : ""}سُجّل في {formatDate(guideChange.createdAt)} — <Link href={`/requests/library/${tx.serviceTypeId}`} prefetch={false} className="link">دليل الإجراء</Link></span>
        </div>
      )}

      <ClientAlertBanner client={tx.company.client} showClient />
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

      <TxTabs base={`/requests/all/${tx.id}`} current={tab} tabs={[
        { key: "overview", label: "نظرة عامة", count: comments.length },
        { key: "path", label: "مسار التنفيذ", count: tx.steps.filter((x) => !x.doneAt).length },
        { key: "quality", label: "الجودة والمالية", count: (pendingReview ? 1 : 0) + pendingApprovals, alert: !!pendingReview },
        { key: "docs", label: "المستندات", count: tx.documents.length },
        { key: "log", label: "سجل الإجراءات", count: tx.escalations.length, alert: tx.escalations.length > 0 && open },
        { key: "gov", label: "ملاحظات الجهة", count: openGovNotes, alert: openGovNotes > 0 },
      ]} />

      <MyReminders userId={user.id} href={`/requests/all/${tx.id}`} />

      {tab === "overview" && <>
      {/* بعد الإنجاز: رسالة شكر جاهزة للعميل مع رابط التقييم (يراجعها الموظف ويرسلها بنفسه) */}
      {tx.stage.kind === "DONE" && canSendSurvey(user) && !tx.survey?.sentAt && tx.survey?.status !== "ANSWERED" && tx.company.client.phone && (
        <div className="thanks-card">
          <span className="thanks-ic" aria-hidden="true"><Heart size={18} /></span>
          <div className="min-w-0 flex-1">
            <b>المعاملة اكتملت 🎉 أرسل للعميل رسالة شكر</b>
            <p className="text-xs opacity-80">رسالة واتساب جاهزة فيها شكر ورابط تقييم قصير — تراجعها قبل الإرسال.</p>
          </div>
          <a href={`/requests/all/${tx.id}/thanks`} target="_blank" rel="noopener" className="btn-success !py-1.5 text-sm"><MessageCircle size={15} aria-hidden="true" /> فتح الرسالة</a>
        </div>
      )}
      {unbilled && (
        <Link href="?tab=quality#billing" className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-100">
          <Receipt size={16} aria-hidden="true" /> المعاملة منجزة ولم تصدر لها فاتورة — اضغط لمعاينة الفاتورة وإصدارها
        </Link>
      )}
      {/* معاملة باقة: المعاملات الفرعية في الواجهة مباشرة */}
      {tx.bundleId && tx.children.length > 0 && <ChildrenCard txId={tx.id} parent={tx.parent} subs={tx.children} services={childServices} canEdit={edit} />}
      {/* ثلاثة أعمدة: البيانات يميناً، التعليقات في الوسط (المساحة الأكبر)، الإجراءات يساراً */}
      <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)_19rem] [&>*]:min-w-0">
        <aside className="space-y-6">
          <div className="card p-5">
            <h2 className="mb-3 font-semibold">تفاصيل إضافية</h2>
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
          {open && <OverdueBanner clientId={tx.company.client.id} showAmounts={can(user, "accounts")} />}
          {open && <WaitingCard txId={tx.id} since={tx.waitingSince} reason={tx.waitingReason} pausedDays={tx.pausedDays} canEdit={edit}
            whatsapp={tx.waitingSince ? waitingWhatsapp(tx.company.client.phone, { clientName: tx.company.client.name, title: tx.title, txNo: txNumber(tx.number), reason: tx.waitingReason }) : null} />}
          <InsightCard risk={risk} exp={exp} due={tx.dueDate} open={open} />
          {can(user, "admin-affairs") && <TxLettersCard txId={tx.id} canCreate={can(user, "admin-affairs", "EDIT")} />}
          {can(user, "clients", "MANAGE") && <TxVaultCard clientId={tx.company.client.id} companyId={tx.company.id} gov={entityGov(tx.govEntity?.name)} />}
          {(await fawziOn()) && !tx.confidential && (
            <TxAssistant txId={tx.id} canReply={canComment} slow={isOverdue(tx) || (open && !!stuck)}
              govNotes={tx.govNotes.map((n) => ({ id: n.id, label: `${GOV_NOTE_KIND_LABELS[n.kind]}: ${n.reason.slice(0, 40)}${n.resolvedAt ? " (عولجت)" : ""}` }))} />
          )}
          {can(user, "clients", "EDIT") && (
            <Link href={`/clients/complaints?${new URLSearchParams({ clientId: tx.company.client.id, companyId: tx.company.id, transactionId: tx.id })}`} className="link block text-xs">
              تسجيل شكوى من العميل على هذه المعاملة
            </Link>
          )}
        </aside>

        <section className="order-first space-y-4 lg:order-none" aria-label="التعليقات وسجل المتابعة">
          {canComment && <div className="card p-5">
            <h2 className="font-semibold mb-3">إضافة تعليق أو تحديث</h2>
            <ActionForm action={addTransactionEvent} submitLabel="إرسال" className="space-y-3">
              <input type="hidden" name="id" value={tx.id} />
              {replies.length > 0 && <TxReplyPicker replies={replies} vars={vars} />}
              <textarea name="note" rows={4} placeholder="اكتب تعليقك… مثال: تم رفع الطلب على المنصة وفي انتظار الرد" className="input text-base" aria-label="نص التعليق" />
              <div className="grid gap-3 sm:grid-cols-2">
                {edit && <Field label="المرحلة">
                  <select name="stageId" defaultValue={tx.stageId} disabled={waiting} className="input">
                    {stages.map((s) => <option key={s.id} value={s.id}>{s.name}{s.id !== tx.stageId && (s.requirePlatformRef || s.requireOutput || s.requireReview) ? ` (تتطلب ${[s.requirePlatformRef && "رقم المنصة", s.requireOutput && "مخرَجاً مرفوعاً", s.requireReview && "موافقة المراجعة"].filter(Boolean).join(" و")})` : ""}</option>)}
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
            <ol className="tl-list relative border-r-2 border-neutral-200 pr-5 space-y-4">
              {comments.map((e, ei) => {
                const day = timelineDayKey(e.createdAt);
                const newDay = ei === 0 || timelineDayKey(comments[ei - 1].createdAt) !== day;
                const st = EVENT_STYLE[e.type];
                const t = e.external ? EXTERNAL_TONE : e.type === "NOTE" && e.stage ? STAGE_TONE : st.tone;
                const chip = t.dark ? "bg-white/15 text-white ring-white/30" : "bg-navy-900/5 text-navy-900 ring-navy-900/15";
                const wa = e.external && e.note ? externalCommentWhatsapp({
                  phone: tx.company.client.phone, clientName: tx.company.client.name, txTitle: tx.title, txNo: txNumber(tx.number), body: e.note,
                }) : null;
                // تغيير المرحلة: رسالة جاهزة لإبلاغ العميل (نص المرحلة من الإعدادات أو صياغة عامة)
                const stageWa = !e.external && e.stage && e.id !== tx.events[tx.events.length - 1]?.id && e.stage.kind !== "CANCELLED" && (e.type === "NOTE" || e.type === "DELIVERY") && edit ? stageUpdateWhatsapp(tx.company.client.phone, {
                  clientName: tx.company.client.name, title: tx.title, txNo: txNumber(tx.number), stageName: e.stage.name, clientNote: e.stage.clientNote,
                  url: tUrl, vars: { ...vars, "المرحلة": e.stage.name },
                }) : null;
                return (
                  <Fragment key={e.id}>
                  {newDay && <TimelineDay date={e.createdAt} />}
                  <li className="relative rounded-2xl p-4 shadow-md shadow-navy-950/15" style={{ background: t.bg, color: t.fg }}>
                    <TimelineIcon type={e.type} external={e.external} stage={!!e.stage} files={e.attachments.length > 0} color={t.dot} />
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <b className="text-sm" style={{ color: t.muted }}>{e.byClient ? "العميل (رابط المتابعة)" : e.user.name}</b>
                      <span className="text-xs" style={{ color: t.muted }}>{formatDateTime(e.createdAt)}</span>
                      {e.stage && <StageBadge name={e.stage.name} kind={e.stage.kind} color={e.stage.color} />}
                      {st.label && <Badge className={chip}>{st.label}</Badge>}
                      {e.external
                        ? <Badge className={chip}>تعليق خارجي للعميل</Badge>
                        : e.type === "NOTE" && e.note && !e.stage && <Badge className={chip}>داخلي</Badge>}
                      {e.type === "NOTE" && !e.stageId && (e.userId === user.id || can(user, "requests", "MANAGE")) && <DeleteCommentButton eventId={e.id} />}
                    </div>
                    {e.note && <p className="mt-2 text-[17px] font-bold leading-8 whitespace-pre-line">{e.note}</p>}
                    {e.attachments.length > 0 && (
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {e.attachments.map((a) => (
                          <li key={a.id}>
                            <a href={`/api/files/${a.id}`} target="_blank" rel="noopener" className="inline-flex max-w-64 items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs text-navy-900 shadow-sm hover:bg-neutral-50">
                              <Paperclip size={13} className="shrink-0" /> <span className="truncate">{a.fileName}</span> <span className="shrink-0 text-neutral-400">{sizeLabel(a.size)}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                    {stageWa && <a href={stageWa} target="_blank" rel="noopener" className="mt-2 inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-emerald-700 shadow-sm hover:underline"><MessageCircle size={13} /> إبلاغ العميل بالتحديث على واتساب</a>}
                    {wa && <a href={wa} target="_blank" rel="noopener" className="mt-2 inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-emerald-700 shadow-sm hover:underline"><MessageCircle size={13} /> إرسال للعميل على واتساب</a>}
                  </li>
                  </Fragment>
                );
              })}
            </ol>
          </div>
        </section>

        <aside className="space-y-6 lg:col-span-2 xl:col-span-1 lg:grid lg:grid-cols-2 lg:gap-6 lg:space-y-0 xl:block xl:space-y-6 [&>*]:min-w-0">
          <PrivateNoteCard userId={user.id} type="tx" id={tx.id} />
          <HandoffCard txId={tx.id} handoffs={tx.handoffs} sections={directory} today={riyadhToday()}
            canCreate={!!directory && directory.length > 0} canTransfer={canAssign(user, tx)} assigneeId={tx.assigneeId} />
          <ActionsCard
            txId={tx.id} users={options.users} assigneeId={tx.assigneeId} dueDate={tx.dueDate}
            canAssign={tx.stage.kind === "OPEN" && canAssign(user, tx) && !directory?.length}
            canRequestExtension={isAssignee && !waiting && tx.stage.kind === "OPEN" && !pendingExt && edit}
            canWarn={canWarn}
          />
          <ParticipantsCard
            txId={tx.id} participants={tx.participants} users={options.users} assigneeId={tx.assigneeId} userId={user.id}
            canShare={edit && (isAssignee || can(user, "requests", "MANAGE"))}
          />
          <ExternalCard txId={tx.id} externals={tx.externals} canEdit={edit} open={tx.stage.kind === "OPEN"} />
          <TrackLinkCard txId={tx.id} url={tUrl} whatsapp={tWa} canEdit={edit} />
        </aside>
      </div>

      {edit && <Collapsible label="تعديل بيانات المعاملة">
        <ActionForm action={updateTransaction} submitLabel="حفظ التعديلات" resetOnSuccess={false}>
          <TransactionFields tx={tx} options={options} canEditDue={can(user, "requests", "MANAGE")} />
        </ActionForm>
      </Collapsible>}
      </>}

      {tab === "path" && (
        <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <div className="space-y-6">
            <PathStepper txId={tx.id} steps={tx.steps} sequential={tx.sequentialSteps} createdAt={tx.createdAt} open={open}
              canToggle={canComment} canEdit={edit} servicePathCount={tx.serviceType?.steps.length ?? 0} />
            {phases && <TxPhasesCard data={phases} />}
          </div>
          <div className="space-y-6">
            {open && <ChecklistCard curated={tx.serviceType?.checklist ?? []} frequent={extraNotes(tx.serviceType?.checklist ?? [], checklist)} checks={readChecks(tx.checks)} txId={tx.id} canMark={canComment} gated={stages.some((s) => s.active && s.requireChecklist)} />}
            <ChildrenCard txId={tx.id} parent={tx.parent} subs={tx.children} services={childServices} canEdit={edit} />
            <SimilarCard service={tx.serviceType?.name ?? ""} list={similar.map((x) => ({
              id: x.id, number: x.number, title: x.title, company: x.company.name, days: doneDays(x), assignee: x.assignee?.name ?? null, outputs: x._count.documents, govNotes: x._count.govNotes,
            }))} />
          </div>
        </div>
      )}

      {tab === "quality" && (
        <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <div className="space-y-6">
            {(open || tx.reviews.length > 0) && <ReviewCard txId={tx.id} reviews={tx.reviews} canRequest={edit && open} required={reviewRequired} signals={gateSignals(tx)}
              canDecide={!!pendingReview && pendingReview.requestedById !== user.id && (can(user, "requests", "MANAGE") || managesAssignee)} />}
            {(open || tx.approvals.length > 0) && <ApprovalsCard approvals={tx.approvals} txId={tx.id} canRequest={edit && open} trackLink={tUrl}
              wa={{ phone: tx.company.client.phone, clientName: tx.company.client.name, txNo: txNumber(tx.number), txTitle: tx.title }} />}
            {showRating && <RatingCard txId={tx.id} rating={rating} canRate={canRate} assigneeName={tx.assignee?.name} />}
            <TxSurveyCard txId={tx.id} survey={tx.survey} canSend={canSendSurvey(user)}
              done={tx.stage.kind === "DONE" || tx.stage.readyForDelivery || tx.deliveries.length > 0} />
          </div>
          <div className="space-y-6">
            {edit && <FinanceFingerprint rate={hourlyRate} fp={fingerprint({ ...tx, minutes: tx.timeLogs.reduce((m, l) => m + (l.minutes ?? 0), 0) }, hourlyRate)} />}
            <PaymentsCard txId={tx.id} payments={tx.payments} govFees={tx.govFees} fee={tx.fee} externals={tx.externals} canEdit={edit} canManage={can(user, "requests", "MANAGE")} />
            {can(user, "accounts") && <TxInvoicesCard txId={tx.id} done={tx.stage.kind === "DONE"} fee={Number(tx.fee ?? 0)} canCreate={can(user, "accounts", "EDIT")} />}
            <TimeCard logs={tx.timeLogs} txId={tx.id} userId={user.id} canLog={canComment} canManage={can(user, "requests", "MANAGE")}
              fee={edit && tx.fee != null ? Number(tx.fee) : null} />
          </div>
        </div>
      )}

      {tab === "docs" && <>
      {tx.serviceType && tx.serviceType.requiredDocs.length > 0 && tx.stage.kind === "OPEN" && (
        <RequiredDocsCard companyId={tx.company.id} clientId={tx.company.client.id} serviceId={tx.serviceType.id} serviceName={tx.serviceType.name}
          required={tx.serviceType.requiredDocs} canRequest={edit} />
      )}
      <DocumentsSection
        ownerType="transaction" ownerId={tx.id} title="المخرجات" documents={tx.documents} userId={user.id}
        canUpload={edit} canManage={can(user, "requests", "MANAGE")}
        deliveredIds={new Set(tx.deliveries.flatMap((d) => d.documents.map((x) => x.id)))}
      />
      <DeliveriesSection
        tx={tx} deliveries={tx.deliveries} outputs={tx.documents} doneStageName={doneStage?.name}
        canEdit={edit} canManage={can(user, "requests", "MANAGE")}
      />
      </>}

      {tab === "log" && (
        <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <EscalationCard rows={tx.escalations} stageMax={stageMax} />
          <ChangesCard changes={tx.changes} />
        </div>
      )}

      {tab === "gov" && (
        <div className="max-w-3xl">
          <GovNotesCard txId={tx.id} notes={tx.govNotes} reasons={pastReasons.map((r) => r.reason)} canEdit={edit} entityName={tx.govEntity?.name} />
        </div>
      )}
    </div>
  );
}
