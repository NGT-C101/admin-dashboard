import Link from "next/link";
import { Inbox, ShieldAlert, AlarmClock, Clock, FileSignature, ClipboardCheck, FileUp, Hourglass, ListChecks, PackageOpen, Timer, TriangleAlert, Undo2, UserCheck, Building2, CalendarClock } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, txNumber } from "@/lib/format";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { awaitingAcceptanceWhere, decidableExtensionsWhere, isManagerOf, visibleTxWhere } from "@/lib/transactions";
import { daysAr, daysSince, overdueWhere, stuckLevel } from "@/lib/tx-workflow";
import { RISK_SELECT, durationStats, riskInput, statsFor, txRisk } from "@/lib/tx-insights";

export const metadata = { title: "يومي" };

type Row = { id: string; number: number; title: string; sub?: string; tone?: string };
const sel = { id: true, number: true, title: true, dueDate: true, company: { select: { name: true } } } as const;

function Section({ title, icon: Icon, rows, tone, hint, more }: {
  title: string; icon: React.ComponentType<{ size?: number; className?: string }>; rows: Row[]; tone: string; hint?: string; more?: string;
}) {
  if (!rows.length) return null;
  return (
    <section className="card p-4">
      <h2 className="flex items-center gap-2 font-semibold"><Icon size={17} className={tone} /> {title} <span className="rounded-full bg-neutral-100 px-2 text-xs text-neutral-600 tabular-nums">{rows.length}</span></h2>
      {hint && <p className="mt-0.5 text-xs text-neutral-500">{hint}</p>}
      <ul className="mt-2 divide-y divide-neutral-100">
        {rows.slice(0, 15).map((r, i) => (
          <li key={r.id + i} className="py-2 text-sm">
            <Link href={`/requests/all/${r.id}`} className="group block">
              <span className="font-semibold text-brand-700 group-hover:underline" dir="ltr">{txNumber(r.number)}</span> <span className="group-hover:underline">{r.title}</span>
              {r.sub && <span className={`block text-xs ${r.tone ?? "text-neutral-500"}`}>{r.sub}</span>}
            </Link>
          </li>
        ))}
      </ul>
      {rows.length > 15 && more && <Link href={more} className="link mt-1 block text-xs">عرض الكل ({rows.length})</Link>}
    </section>
  );
}

// «يومي»: كل ما يحتاج تصرف الموظف اليوم في شاشة واحدة
export default async function TodayPage() {
  const user = await requireSection("requests");
  const today = riyadhToday();
  const scope = visibleTxWhere(user);
  const mine = { AND: [scope, { assigneeId: user.id }] };
  const open = { stage: { kind: "OPEN" as const } };
  const [accept, overdue, soon, stuckRaw, waiting, externals, reviewsRaw, returned, extensions, uploads, steps, approvals, timer] = await Promise.all([
    db.transaction.findMany({ where: { AND: [scope, awaitingAcceptanceWhere(user.id)] }, select: sel }),
    db.transaction.findMany({ where: { AND: [mine, overdueWhere(today)] }, select: sel, orderBy: { dueDate: "asc" } }),
    db.transaction.findMany({ where: { AND: [mine, open, { waitingSince: null, dueDate: { gte: today, lt: new Date(today.getTime() + 2 * DAY_MS) } }] }, select: sel, orderBy: { dueDate: "asc" } }),
    db.transaction.findMany({ where: { AND: [mine, { stage: { kind: "OPEN", maxDays: { not: null } }, waitingSince: null }] }, select: { ...sel, stageChangedAt: true, waitingSince: true, stage: { select: { name: true, kind: true, maxDays: true } } } }),
    db.transaction.findMany({ where: { AND: [mine, open, { waitingSince: { lt: new Date(Date.now() - 3 * DAY_MS) } }] }, select: { ...sel, waitingSince: true, waitingReason: true }, orderBy: { waitingSince: "asc" } }),
    db.txExternal.findMany({ where: { status: "OPEN", dueDate: { lte: today }, transaction: mine }, select: { party: true, task: true, dueDate: true, transaction: { select: sel } }, orderBy: { dueDate: "asc" } }),
    db.txReview.findMany({ where: { approved: null, requestedById: { not: user.id }, transaction: scope }, select: { note: true, requestedBy: { select: { name: true } }, transaction: { select: { ...sel, assigneeId: true } } } }),
    db.txReview.findMany({ where: { approved: false, transaction: { AND: [mine, open] } }, orderBy: { decidedAt: "desc" }, select: { transactionId: true, decisionNote: true, reviewer: { select: { name: true } }, transaction: { select: { ...sel, reviews: { orderBy: { createdAt: "desc" }, take: 1, select: { approved: true } } } } } }),
    db.extensionRequest.findMany({ where: decidableExtensionsWhere(user), select: { requestedDue: true, requestedBy: { select: { name: true } }, transaction: { select: sel } } }),
    db.transactionEvent.findMany({ where: { byClient: true, createdAt: { gte: new Date(Date.now() - 3 * DAY_MS) }, transaction: { AND: [scope, { OR: [{ assigneeId: user.id }, { participants: { some: { userId: user.id } } }] }] } }, orderBy: { createdAt: "desc" }, select: { note: true, createdAt: true, transaction: { select: sel } } }),
    db.transaction.findMany({ where: { AND: [mine, open, { acceptedAt: { not: null }, steps: { some: { doneAt: null } } }] }, select: { ...sel, steps: { where: { doneAt: null }, orderBy: { order: "asc" }, take: 1, select: { title: true } }, _count: { select: { steps: true } } }, orderBy: { dueDate: { sort: "asc", nulls: "last" } } }),
    // موافقات العميل: قرارات آخر 3 أيام، أو طلبات معلّقة منذ أكثر من 3 أيام
    db.txApproval.findMany({
      where: { transaction: mine, OR: [{ status: { in: ["APPROVED", "REJECTED"] }, decidedAt: { gte: new Date(Date.now() - 3 * DAY_MS) } }, { status: "PENDING", createdAt: { lt: new Date(Date.now() - 3 * DAY_MS) } }] },
      orderBy: { createdAt: "desc" }, select: { title: true, status: true, clientName: true, createdAt: true, transaction: { select: sel } },
    }),
    db.txTimeLog.findFirst({ where: { userId: user.id, minutes: null, startedAt: { not: null } }, select: { startedAt: true, transaction: { select: { id: true, number: true, title: true } } } }),
  ]);
  // المراجعات: لمن يدير المسؤول أو لصاحب الإدارة الكاملة
  const manage = can(user, "requests", "MANAGE");
  const reviews = [];
  for (const r of reviewsRaw) if (manage || (await isManagerOf(db, user, r.transaction.assigneeId))) reviews.push(r);
  const stuck = stuckRaw.filter((t) => stuckLevel(t) > 0);
  // طلبات خدمة إلكترونية جديدة من عملائي (أو من الكل لصاحب الإدارة الكاملة)
  const intakes = can(user, "requests", "EDIT") ? await db.txIntake.count({ where: { status: "NEW", ...(manage ? {} : { client: { accountManagerId: user.id } }) } }) : 0;
  // خطر التأخير العالي في معاملاتي (قبل تجاوز الموعد)
  const myOpen = await db.transaction.findMany({ where: { AND: [mine, open] }, select: { ...sel, ...RISK_SELECT } });
  const durStats = await durationStats(db, myOpen.map((t) => t.serviceTypeId));
  const risky = myOpen.map((t) => ({ t, r: txRisk(riskInput(t), statsFor(durStats, t)) })).filter((x) => x.r.level === "high" && !x.r.overdue).sort((a, b) => b.r.score - a.r.score);
  const tx = (t: { id: string; number: number; title: string; company: { name: string } }, sub?: string, tone?: string): Row => ({ id: t.id, number: t.number, title: t.title, sub: sub ? `${t.company.name} · ${sub}` : t.company.name, tone });
  const uniq = <T extends { id: string }>(a: T[]) => a.filter((x, i) => a.findIndex((y) => y.id === x.id) === i);

  const sections = [
    { title: "بانتظار استلامي بتعهد", icon: UserCheck, tone: "text-amber-600", rows: accept.map((t) => tx(t)), more: "/requests/all?status=accept" },
    { title: "أُرجعت لي من المراجعة", icon: Undo2, tone: "text-rose-600", rows: uniq(returned.filter((r) => r.transaction.reviews[0]?.approved === false).map((r) => tx(r.transaction, `${r.reviewer?.name ?? ""}: ${r.decisionNote ?? ""}`, "text-rose-700"))) },
    { title: "معرّضة لخطر التأخير", icon: ShieldAlert, tone: "text-rose-600", hint: "تدخّل الآن قبل أن تتأخر", more: "/requests/risk?mine=1",
      rows: risky.map(({ t, r }) => tx(t, r.reasons[0], "text-rose-700")) },
    { title: "متأخرة عن موعدها", icon: TriangleAlert, tone: "text-rose-600", rows: overdue.map((t) => tx(t, `متأخرة ${daysAr(Math.max(1, daysSince(t.dueDate!, today.getTime())))}`, "text-rose-700")), more: "/requests/all?status=overdue&assignee=me" },
    { title: "موعدها اليوم أو غداً", icon: AlarmClock, tone: "text-amber-600", rows: soon.map((t) => tx(t, `الموعد ${formatDate(t.dueDate)}`)) },
    { title: "بانتظار مراجعتي قبل التسليم", icon: ClipboardCheck, tone: "text-violet-600", rows: reviews.map((r) => tx(r.transaction, `طلبها ${r.requestedBy.name}${r.note ? ` — ${r.note}` : ""}`)), more: "/requests/all?status=review" },
    { title: "طلبات تأجيل بانتظار قراري", icon: CalendarClock, tone: "text-amber-600", rows: extensions.map((e) => tx(e.transaction, `${e.requestedBy.name} يطلب التأجيل إلى ${formatDate(e.requestedDue)}`)), more: "/requests/all?status=extension" },
    { title: "موافقات العميل", icon: FileSignature, tone: "text-teal-600", hint: "ردود العملاء الأخيرة، والطلبات المعلّقة منذ أكثر من 3 أيام", more: "/requests/all?status=approval&assignee=me",
      rows: approvals.map((a) => tx(a.transaction, a.status === "PENDING" ? `«${a.title}» بانتظار العميل منذ ${daysAr(daysSince(a.createdAt))} — ذكّره` : `${a.status === "APPROVED" ? "✅ وافق" : "❌ لم يوافق"} ${a.clientName ?? ""} على «${a.title}»`, a.status === "REJECTED" ? "text-rose-700" : a.status === "APPROVED" ? "text-emerald-700" : undefined)) },
    { title: "رفع العميل مستندات", icon: FileUp, tone: "text-emerald-600", hint: "آخر 3 أيام — راجعها وتحقق من صلاحيتها", rows: uniq(uploads.map((u) => tx(u.transaction, u.note?.split("\n")[0] ?? ""))) },
    { title: "متعثرة في مرحلتها", icon: Timer, tone: "text-orange-600", rows: stuck.map((t) => tx(t, `في «${t.stage.name}» منذ ${daysAr(daysSince(t.stageChangedAt))} (الحد ${daysAr(t.stage.maxDays!)})`, "text-orange-700")), more: "/requests/all?status=stuck&assignee=me" },
    { title: "ردود جهات خارجية مستحقة", icon: Building2, tone: "text-violet-600", rows: externals.map((x) => tx(x.transaction, `${x.party}: ${x.task} — ${formatDate(x.dueDate)}`)) },
    { title: "بانتظار العميل منذ أكثر من 3 أيام", icon: Hourglass, tone: "text-sky-600", hint: "تابع العميل أو ذكّره من صفحة المعاملة", rows: waiting.map((t) => tx(t, `${daysAr(daysSince(t.waitingSince!))}${t.waitingReason ? ` — ${t.waitingReason}` : ""}`)), more: "/requests/all?status=waiting&assignee=me" },
    { title: "الخطوة التالية في معاملاتي", icon: ListChecks, tone: "text-brand-600", rows: steps.map((t) => tx(t, `التالي: ${t.steps[0]?.title}`)) },
  ];
  const total = sections.reduce((s, x) => s + x.rows.length, 0);
  const urgent = accept.length + overdue.length + soon.length + returned.length;

  return (
    <div className="space-y-6">
      <PageHeader title={`يومي — ${user.name}`} crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "يومي" }]} />
      <div className="card-dark flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm text-white">
        <span className="flex items-center gap-2"><PackageOpen size={18} className="text-gold-300" /> {formatDate(today)}</span>
        <span>{urgent ? <>تحتاج تصرفاً عاجلاً: <b className="text-gold-300">{urgent}</b></> : "لا شيء عاجل اليوم ✅"}</span>
        <Link href="/requests/tracking?mine=1" className="ms-auto text-gold-300 hover:underline">لوحة معاملاتي</Link>
      </div>
      {timer && (
        <Link href={`/requests/all/${timer.transaction.id}`} className="card flex items-center gap-2 p-3 text-sm text-emerald-700 hover:underline">
          <Clock size={16} /> مؤقت الوقت يعمل على <b dir="ltr">{txNumber(timer.transaction.number)}</b> {timer.transaction.title} — منذ {formatDateTime(timer.startedAt!)}
        </Link>
      )}
      {intakes > 0 && (
        <Link href="/requests/intake" className="card flex items-center gap-2 p-3 text-sm text-gold-500 hover:underline">
          <Inbox size={16} /> {intakes === 1 ? "طلب خدمة إلكتروني جديد" : intakes === 2 ? "طلبا خدمة إلكترونيان جديدان" : `${intakes} طلبات خدمة إلكترونية جديدة`} من العملاء بانتظار التحويل إلى معاملة
        </Link>
      )}
      {total === 0 ? (
        <p className="card p-8 text-center text-neutral-500">لا توجد مهام معلّقة عليك الآن. أحسنت!</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
          {sections.map((s) => <Section key={s.title} {...s} />)}
        </div>
      )}
    </div>
  );
}
