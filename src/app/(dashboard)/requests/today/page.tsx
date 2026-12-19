import Link from "next/link";
import { Inbox, ShieldAlert, AlarmClock, Clock, FileSignature, ClipboardCheck, FileUp, Hourglass, ListChecks, Timer, TriangleAlert, Undo2, UserCheck, Building2, CalendarClock, ArrowLeft, CalendarDays, CheckCircle2, Flag, ChevronDown, LayoutGrid, UserX, CalendarOff, Fingerprint, ShoppingCart, Mail, IdCard, Receipt, Star, RefreshCw, Network, Check, X, ListTodo, Stamp, Trophy } from "lucide-react";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateLong, formatDateTime, txNumber } from "@/lib/format";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { awaitingAcceptanceWhere, decidableExtensionsWhere, visibleTxWhere } from "@/lib/transactions";
import { daysAr, daysSince, overdueWhere, stuckLevel } from "@/lib/tx-workflow";
import { RISK_SELECT, durationStats, riskInput, statsFor, txRisk } from "@/lib/tx-insights";
import { otherToday, type OtherSec } from "@/lib/today-other";
import { quickExtension, quickStep, quickTask } from "./actions";

export const metadata = { title: "يومي" };

// act: زر سريع ينفّذ الإجراء دون مغادرة الصفحة (إنجاز الخطوة التالية، أو البت في التأجيل)
type Act = { kind: "step"; id: string; label: string } | { kind: "ext"; id: string };
type Row = { id: string; number: number; title: string; sub?: string; note?: string; tone?: string; due?: Date | null; also?: string[]; act?: Act };
type Icon = React.ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean | "true" }>;
type Sec = { key: string; title: string; icon: Icon; rows: Row[]; tone: string; hint?: string; more?: string; all?: number };
const sel = { id: true, number: true, title: true, dueDate: true, company: { select: { name: true } } } as const;

// قسم من أقسام «يومي» كما كان: العنوان (وهو حالة البنود نصاً) والتلميح وأول 15 بنداً ورابط «عرض الكل»
function Section({ title, icon: Icon, rows, tone, hint, more, all = rows.length }: Sec) {
  if (!rows.length) return null;
  return (
    <section className="td-sec" aria-label={title}>
      <h3 className="td-sec-h"><Icon size={17} aria-hidden="true" className={`td-ic ${tone}`} /> <span>{title}</span> <span className="td-count">{rows.length}</span></h3>
      {hint && <p className="td-muted td-hint">{hint}</p>}
      <ul className="td-rows">
        {rows.slice(0, 15).map((r, i) => (
          <li key={r.id + i}>
            <Link href={`/requests/all/${r.id}`} className="td-row">
              <span className="td-row-main"><span className="td-num" dir="ltr">{txNumber(r.number)}</span> <span className="td-row-title">{r.title}</span></span>
              {r.sub && <span className={`td-row-detail ${r.tone ? "td-row-detail-tone " + r.tone : "td-muted"}`}>{r.sub}</span>}
              {r.also?.map((a) => <span key={a} className="td-also">{a}</span>)}
              {r.due && <span className="td-due">الموعد {formatDate(r.due)}</span>}
            </Link>
            {r.act && <QuickAct act={r.act} />}
          </li>
        ))}
      </ul>
      {all > 15 && more && <Link href={more} className="td-link td-all">عرض الكل ({all})</Link>}
    </section>
  );
}

function QuickAct({ act }: { act: Act }) {
  if (act.kind === "step") return (
    <form action={quickStep} className="td-acts">
      <input type="hidden" name="id" value={act.id} />
      <button className="td-act is-ok" aria-label={`تمت الخطوة: ${act.label}`}><Check size={14} aria-hidden="true" /> تمت الخطوة</button>
    </form>
  );
  return (
    <div className="td-acts">
      <form action={quickExtension}><input type="hidden" name="id" value={act.id} /><input type="hidden" name="decision" value="APPROVED" />
        <button className="td-act is-ok"><Check size={14} aria-hidden="true" /> موافقة</button></form>
      <form action={quickExtension}><input type="hidden" name="id" value={act.id} /><input type="hidden" name="decision" value="REJECTED" />
        <button className="td-act is-bad"><X size={14} aria-hidden="true" /> رفض</button></form>
    </div>
  );
}

// قسم من الأقسام الأخرى: كل بند يفتح صفحته في قسمه
const OTHER_ICONS: Record<string, Icon> = { tasks: ListTodo, approvals: Stamp, handoffs: Network, absent: UserX, renewals: RefreshCw, surveys: Star, leaves: CalendarOff, att: Fingerprint, purchases: ShoppingCart, letters: Mail, iqama: IdCard, invoices: Receipt };
function OtherSection({ sec }: { sec: OtherSec }) {
  const I = OTHER_ICONS[sec.key] ?? LayoutGrid;
  return (
    <section className="td-sec" aria-label={sec.title}>
      <h3 className="td-sec-h"><I size={17} aria-hidden="true" className={`td-ic ${sec.tone}`} /> <span>{sec.title}</span> <span className="td-count">{sec.all}</span></h3>
      {sec.hint && <p className="td-muted td-hint">{sec.hint}</p>}
      <ul className="td-rows">
        {sec.rows.map((r) => (
          <li key={r.id}>
            <Link href={r.href} className="td-row">
              <span className="td-row-main">{r.num && <span className="td-num" dir="auto">{r.num}</span>} <span className="td-row-title">{r.title}</span></span>
              {r.sub && <span className={`td-row-detail ${r.tone ? "td-row-detail-tone " + r.tone : "td-muted"}`}>{r.sub}</span>}
            </Link>
            {r.taskId && (
              <form action={quickTask} className="td-acts">
                <input type="hidden" name="id" value={r.taskId} />
                <button className="td-act is-ok" aria-label={`إنجاز المهمة: ${r.title}`}><Check size={14} aria-hidden="true" /> أُنجزت</button>
              </form>
            )}
          </li>
        ))}
      </ul>
      {sec.all > sec.rows.length && <Link href={sec.more} className="td-link td-all">عرض الكل ({sec.all})</Link>}
    </section>
  );
}

// «يومي»: كل ما يحتاج تصرف الموظف اليوم في شاشة واحدة — «ابدأ هنا» ثم الأقسام الثلاثة عشر في ثلاث مجموعات قابلة للطي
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
    db.extensionRequest.findMany({ where: decidableExtensionsWhere(user), select: { id: true, requestedDue: true, requestedBy: { select: { name: true } }, transaction: { select: sel } } }),
    db.transactionEvent.findMany({ where: { byClient: true, createdAt: { gte: new Date(Date.now() - 3 * DAY_MS) }, transaction: { AND: [scope, { OR: [{ assigneeId: user.id }, { participants: { some: { userId: user.id } } }] }] } }, orderBy: { createdAt: "desc" }, select: { note: true, createdAt: true, transaction: { select: sel } } }),
    db.transaction.findMany({ where: { AND: [mine, open, { acceptedAt: { not: null }, steps: { some: { doneAt: null } } }] }, select: { ...sel, steps: { where: { doneAt: null }, orderBy: { order: "asc" }, take: 1, select: { id: true, title: true } }, _count: { select: { steps: true } } }, orderBy: { dueDate: { sort: "asc", nulls: "last" } } }),
    // موافقات العميل: قرارات آخر 3 أيام، أو طلبات معلّقة منذ أكثر من 3 أيام
    db.txApproval.findMany({
      where: { transaction: mine, OR: [{ status: { in: ["APPROVED", "REJECTED"] }, decidedAt: { gte: new Date(Date.now() - 3 * DAY_MS) } }, { status: "PENDING", createdAt: { lt: new Date(Date.now() - 3 * DAY_MS) } }] },
      orderBy: { createdAt: "desc" }, select: { title: true, status: true, clientName: true, createdAt: true, transaction: { select: sel } },
    }),
    db.txTimeLog.findFirst({ where: { userId: user.id, minutes: null, startedAt: { not: null } }, select: { startedAt: true, transaction: { select: { id: true, number: true, title: true } } } }),
  ]);
  // المراجعات: لمن يدير المسؤول أو لصاحب الإدارة الكاملة
  const manage = can(user, "requests", "MANAGE");
  const dayStart = new Date(today.getTime() - 3 * 3600_000); // منتصف ليل الرياض
  // ما يلي مستقل عن بعضه: يُجلب معاً
  const [team, intakes, myOpen, others, done] = await Promise.all([
    // المراجعات: لمن يدير المسؤول (مرؤوسوه دفعة واحدة بدل استعلام لكل مراجعة) أو لصاحب الإدارة الكاملة
    manage || !user.employeeId || !reviewsRaw.length ? Promise.resolve([] as { userId: string | null }[])
      : db.employee.findMany({ where: { managerId: user.employeeId }, select: { userId: true } }),
    // طلبات خدمة إلكترونية جديدة من عملائي (أو من الكل لصاحب الإدارة الكاملة)
    can(user, "requests", "EDIT") ? db.txIntake.count({ where: { status: "NEW", ...(manage ? {} : { client: { accountManagerId: user.id } }) } }) : Promise.resolve(0),
    // خطر التأخير العالي في معاملاتي (قبل تجاوز الموعد)
    db.transaction.findMany({ where: { AND: [mine, open] }, select: { ...sel, ...RISK_SELECT }, take: 300 }),
    otherToday(user, today),
    // ما أنجزته اليوم
    Promise.all([
      db.txStep.count({ where: { doneById: user.id, doneAt: { gte: dayStart } } }),
      db.task.count({ where: { doneById: user.id, status: "DONE", doneAt: { gte: dayStart } } }),
      db.txReview.count({ where: { reviewerId: user.id, decidedAt: { gte: dayStart } } }),
      db.extensionRequest.count({ where: { decidedById: user.id, decidedAt: { gte: dayStart } } }),
      db.transactionEvent.count({ where: { userId: user.id, createdAt: { gte: dayStart }, stage: { kind: "DONE" } } }),
    ]),
  ]);
  const mgd = new Set(team.map((e) => e.userId));
  const reviews = reviewsRaw.filter((r) => manage || (!!r.transaction.assigneeId && r.transaction.assigneeId !== user.id && mgd.has(r.transaction.assigneeId)));
  const stuck = stuckRaw.filter((t) => stuckLevel(t) > 0);
  const durStats = await durationStats(db, myOpen.map((t) => t.serviceTypeId));
  const risky = myOpen.map((t) => ({ t, r: txRisk(riskInput(t), statsFor(durStats, t)) })).filter((x) => x.r.level === "high" && !x.r.overdue).sort((a, b) => b.r.score - a.r.score);
  const tx = (t: { id: string; number: number; title: string; dueDate: Date | null; company: { name: string } }, sub?: string, tone?: string): Row => ({ id: t.id, number: t.number, title: t.title, sub: sub ? `${t.company.name} · ${sub}` : t.company.name, note: sub, tone, due: t.dueDate });
  const uniq = <T extends { id: string }>(a: T[]) => a.filter((x, i) => a.findIndex((y) => y.id === x.id) === i);
  const returnedRows = returned.filter((r) => r.transaction.reviews[0]?.approved === false);

  // الأقسام الثلاثة عشر كما هي (نفس البيانات والروابط والترتيب داخل كل مجموعة)
  const S: Record<string, Sec> = {
    accept: { key: "accept", title: "بانتظار استلامي بتعهد", icon: UserCheck, tone: "is-warn", rows: accept.map((t) => tx(t)), more: "/requests/all?status=accept" },
    returned: { key: "returned", title: "أُرجعت لي من المراجعة", icon: Undo2, tone: "is-bad", rows: uniq(returnedRows.map((r) => tx(r.transaction, `${r.reviewer?.name ?? ""}: ${r.decisionNote ?? ""}`, "is-bad"))) },
    risky: { key: "risky", title: "معرّضة لخطر التأخير", icon: ShieldAlert, tone: "is-bad", hint: "تدخّل الآن قبل أن تتأخر", more: "/requests/risk?mine=1", rows: risky.map(({ t, r }) => tx(t, r.reasons[0], "is-bad")) },
    overdue: { key: "overdue", title: "متأخرة عن موعدها", icon: TriangleAlert, tone: "is-bad", rows: overdue.map((t) => tx(t, `متأخرة ${daysAr(Math.max(1, daysSince(t.dueDate!, today.getTime())))}`, "is-bad")), more: "/requests/all?status=overdue&assignee=me" },
    soon: { key: "soon", title: "موعدها اليوم أو غداً", icon: AlarmClock, tone: "is-warn", rows: soon.map((t) => tx(t, `الموعد ${formatDate(t.dueDate)}`)) },
    reviews: { key: "reviews", title: "بانتظار مراجعتي قبل التسليم", icon: ClipboardCheck, tone: "is-info", rows: reviews.map((r) => tx(r.transaction, `طلبها ${r.requestedBy.name}${r.note ? ` — ${r.note}` : ""}`)), more: "/requests/all?status=review" },
    extensions: { key: "extensions", title: "طلبات تأجيل بانتظار قراري", icon: CalendarClock, tone: "is-warn", rows: extensions.map((e) => ({ ...tx(e.transaction, `${e.requestedBy.name} يطلب التأجيل إلى ${formatDate(e.requestedDue)}`), act: { kind: "ext" as const, id: e.id } })), more: "/requests/all?status=extension" },
    approvals: { key: "approvals", title: "موافقات العميل", icon: FileSignature, tone: "is-info", hint: "ردود العملاء الأخيرة، والطلبات المعلّقة منذ أكثر من 3 أيام", more: "/requests/all?status=approval&assignee=me",
      rows: approvals.map((a) => tx(a.transaction, a.status === "PENDING" ? `«${a.title}» بانتظار العميل منذ ${daysAr(daysSince(a.createdAt))} — ذكّره` : `${a.status === "APPROVED" ? "✅ وافق" : "❌ لم يوافق"} ${a.clientName ?? ""} على «${a.title}»`, a.status === "REJECTED" ? "is-bad" : a.status === "APPROVED" ? "is-ok" : undefined)) },
    uploads: { key: "uploads", title: "رفع العميل مستندات", icon: FileUp, tone: "is-ok", hint: "آخر 3 أيام — راجعها وتحقق من صلاحيتها", rows: uniq(uploads.map((u) => tx(u.transaction, u.note?.split("\n")[0] ?? ""))) },
    stuck: { key: "stuck", title: "متعثرة في مرحلتها", icon: Timer, tone: "is-warn", rows: stuck.map((t) => tx(t, `في «${t.stage.name}» منذ ${daysAr(daysSince(t.stageChangedAt))} (الحد ${daysAr(t.stage.maxDays!)})`, "is-warn")), more: "/requests/all?status=stuck&assignee=me" },
    externals: { key: "externals", title: "ردود جهات خارجية مستحقة", icon: Building2, tone: "is-info", rows: externals.map((x) => tx(x.transaction, `${x.party}: ${x.task} — ${formatDate(x.dueDate)}`)) },
    waiting: { key: "waiting", title: "بانتظار العميل منذ أكثر من 3 أيام", icon: Hourglass, tone: "is-info", hint: "تابع العميل أو ذكّره من صفحة المعاملة", rows: waiting.map((t) => tx(t, `${daysAr(daysSince(t.waitingSince!))}${t.waitingReason ? ` — ${t.waitingReason}` : ""}`)), more: "/requests/all?status=waiting&assignee=me" },
    steps: { key: "steps", title: "الخطوة التالية في معاملاتي", icon: ListChecks, tone: "is-info", rows: steps.map((t) => ({ ...tx(t, `التالي: ${t.steps[0]?.title}`), act: t.steps[0] ? { kind: "step" as const, id: t.steps[0].id, label: t.steps[0].title } : undefined })) },
  };
  const othersCount = others.reduce((n, x) => n + x.all, 0);
  const total = Object.values(S).reduce((s, x) => s + x.rows.length, 0) + othersCount;
  const [dSteps, dTasks, dReviews, dExt, dTx] = done;
  const doneN = dSteps + dTasks + dReviews + dExt + dTx;
  const doneParts = [
    dTx && `${dTx} ${dTx === 1 ? "معاملة منجزة" : "معاملات منجزة"}`, dSteps && `${dSteps} ${dSteps === 1 ? "خطوة" : "خطوات"}`,
    dTasks && `${dTasks} ${dTasks === 1 ? "مهمة" : "مهام"}`, dReviews && `${dReviews} ${dReviews === 1 ? "مراجعة" : "مراجعات"}`, dExt && `${dExt} ${dExt === 1 ? "قرار تأجيل" : "قرارات تأجيل"}`,
  ].filter(Boolean);
  const pct = doneN + total ? Math.round((doneN / (doneN + total)) * 100) : 0;

  // «ابدأ هنا»: أول بند في أقسام العاجل بترتيبها في الصفحة (نفس ما كانت الصفحة تعدّه «يحتاج تصرفاً عاجلاً»)
  const URGENT = ["accept", "returned", "overdue", "soon"] as const;
  const from = URGENT.find((k) => S[k].rows.length);
  const start = from ? S[from].rows[0] : undefined;
  const nextStep = start && steps.find((t) => t.id === start.id)?.steps[0]?.title;
  const startNeed = !start ? undefined
    : from === "accept" ? "استلام المعاملة بتعهد"
    : from === "returned" ? `معالجة ملاحظات المراجعة${returnedRows.find((r) => r.transaction.id === start.id)?.decisionNote ? `: ${returnedRows.find((r) => r.transaction.id === start.id)!.decisionNote}` : ""}`
    : nextStep ? `الخطوة التالية: ${nextStep}` : undefined;
  const GROUPS0 = [
    { key: "urgent", title: "عاجل", icon: TriangleAlert, secs: ["accept", "returned", "overdue", "soon"] },
    { key: "action", title: "عليّ إجراء", icon: ListChecks, secs: ["risky", "reviews", "extensions", "approvals", "uploads", "stuck", "steps"] },
    { key: "waiting", title: "بانتظار رد", icon: Hourglass, secs: ["externals", "waiting"] },
  ];
  // بلا تكرار: كل معاملة تظهر مرة واحدة في أول قسم تنطبق عليه بترتيب المجموعات (والبند المعروض في «ابدأ هنا» لا يتكرر)،
  // وما يخصها من الأقسام الأخرى يُضاف سطراً تحتها حتى لا تضيع أي معلومة
  const kept = new Map<string, Row>();
  const startAlso: string[] = [];
  const view = (k: string): Sec => {
    const rows: Row[] = [];
    S[k].rows.forEach((r, i) => {
      const line = `${S[k].title}${r.note ? `: ${r.note}` : ""}`;
      if (k === from && i === 0) { kept.set(r.id, r); return; }
      if (start && r.id === start.id) { if (k !== "steps") startAlso.push(line); return; }
      const prev = kept.get(r.id);
      if (prev) { prev.also = [...(prev.also ?? []), line]; if (r.act && !prev.act) prev.act = r.act; return; }
      const row = { ...r }; kept.set(r.id, row); rows.push(row);
    });
    return { ...S[k], rows, all: S[k].rows.length };
  };
  // «الخطوة التالية» تُفحص آخراً حتى لا تسحب معاملة بانتظار رد إلى «عليّ إجراء» (ترتيب العرض لا يتغير)
  const order = [...GROUPS0.flatMap((g) => g.secs).filter((k) => k !== "steps"), "steps"];
  const views = Object.fromEntries(order.map((k) => [k, view(k)]));
  const GROUPS = GROUPS0.map((g) => { const secs = g.secs.map((k) => views[k]).filter((s) => s.rows.length); return { ...g, secs, count: secs.reduce((n, s) => n + s.rows.length, 0) }; }).filter((g) => g.count);
  // العاجل مفتوح دائماً؛ وإن لم يوجد عاجل تُفتح أول مجموعة موجودة، والباقي مطوي يُفتح عند الحاجة
  const openKey = GROUPS[0]?.key;

  return (
    <div className="td space-y-5">
      <header className="td-head">
        <div className="min-w-0">
          <nav aria-label="مسار الصفحة" className="td-crumbs"><Link href="/requests/all">المعاملات</Link></nav>
          <h1 className="td-h1">يومي</h1>
          <p className="td-date"><CalendarDays size={15} aria-hidden="true" /> <time dateTime={today.toISOString().slice(0, 10)}>{formatDateLong(today)}</time></p>
        </div>
        <Link href="/requests/tracking?mine=1" className="td-head-link">لوحة معاملاتي <ArrowLeft size={15} aria-hidden="true" /></Link>
      </header>

      {doneN > 0 && (
        <section className="td-done" aria-label="ما أنجزته اليوم">
          <p className="td-done-t"><Trophy size={16} aria-hidden="true" /> أنجزت اليوم: {doneParts.join(" · ")}</p>
          <div className="td-done-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="نسبة إنجاز اليوم"><span style={{ width: `${pct}%` }} /></div>
          <p className="td-muted td-hint">{total ? `${pct}% من عمل اليوم — باقي ${total} ${total === 1 ? "بند" : "بنود"}` : "أنجزت كل ما هو مطلوب منك اليوم"}</p>
        </section>
      )}

      {(timer || intakes > 0) && (
        <div className="td-notes">
          {timer && (
            <Link href={`/requests/all/${timer.transaction.id}`} className="td-note">
              <Clock size={16} aria-hidden="true" /> <span>مؤقت الوقت يعمل على <b dir="ltr">{txNumber(timer.transaction.number)}</b> {timer.transaction.title} — منذ {formatDateTime(timer.startedAt!)}</span>
            </Link>
          )}
          {intakes > 0 && (
            <Link href="/requests/intake" className="td-note">
              <Inbox size={16} aria-hidden="true" /> <span>{intakes === 1 ? "طلب خدمة إلكتروني جديد" : intakes === 2 ? "طلبا خدمة إلكترونيان جديدان" : `${intakes} طلبات خدمة إلكترونية جديدة`} من العملاء بانتظار التحويل إلى معاملة</span>
            </Link>
          )}
        </div>
      )}

      {start && from && (
        <section className="td-start" aria-labelledby="td-start-h">
          <h2 id="td-start-h" className="td-start-kicker"><Flag size={15} aria-hidden="true" /> ابدأ هنا</h2>
          <div className="td-start-body">
            <div className="min-w-0 flex-1">
              <p className="td-start-title"><span className="td-num" dir="ltr">{txNumber(start.number)}</span> <span>{start.title}</span></p>
              <dl className="td-start-meta">
                <div><dt>الحالة</dt><dd><span className={`td-status ${S[from].tone}`}>{S[from].title}</span></dd></div>
                {start.sub && <div><dt>التفاصيل</dt><dd>{start.sub}</dd></div>}
                {startNeed && <div><dt>المطلوب</dt><dd>{startNeed}</dd></div>}
                {startAlso.length > 0 && <div><dt>تنبيهات أخرى</dt><dd>{startAlso.join(" — ")}</dd></div>}
                {start.due && <div><dt>الموعد</dt><dd>{formatDate(start.due)}</dd></div>}
              </dl>
            </div>
            <Link href={`/requests/all/${start.id}`} className="td-btn-gold">افتح المعاملة <ArrowLeft size={16} aria-hidden="true" /></Link>
          </div>
        </section>
      )}

      {GROUPS.map((g) => (
        <details key={g.key} className="td-group" open={g.key === "urgent" || g.key === openKey}>
          <summary className="td-group-h">
            <g.icon size={18} aria-hidden="true" /> <span>{g.title}</span>
            <span className="td-count" aria-label={`${g.count} بند`}>{g.count}</span>
            <ChevronDown size={18} aria-hidden="true" className="td-chev" />
          </summary>
          <div className="td-secs">
            {g.secs.map(({ key, ...s }) => <Section key={key} {...s} />)}
          </div>
        </details>
      ))}

      {others.length > 0 && (
        <details className="td-group" open={!GROUPS.length}>
          <summary className="td-group-h">
            <LayoutGrid size={18} aria-hidden="true" /> <span>من الأقسام الأخرى</span>
            <span className="td-count" aria-label={`${othersCount} بند`}>{othersCount}</span>
            <ChevronDown size={18} aria-hidden="true" className="td-chev" />
          </summary>
          <div className="td-secs">
            {others.map((sec) => <OtherSection key={sec.key} sec={sec} />)}
          </div>
        </details>
      )}

      {total === 0 && (
        <section className="td-empty">
          <CheckCircle2 size={28} aria-hidden="true" />
          <p className="td-empty-t">لا يوجد إجراء مطلوب منك الآن</p>
          <Link href="/requests/tracking?mine=1" className="td-link">لوحة معاملاتي</Link>
        </section>
      )}
    </div>
  );
}
