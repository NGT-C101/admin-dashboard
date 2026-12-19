// «يومي» — ما ينتظر الموظف من الأقسام الأخرى، بنفس شروط كل قسم وصلاحياته:
// مهامه المستحقة اليوم أو المتأخرة، كل الموافقات بانتظار قراره (من صندوق الموافقات)، الخطابات الواردة المحالة إليه،
// إقامات عمالة عملائه القريبة من الانتهاء، وفواتير عملائه المتأخرة السداد (أو الكل لصاحب إدارة الحسابات) — بلا مبالغ
import "server-only";
import { can, type CurrentUser } from "@/lib/auth";
import { myApprovals } from "@/lib/approvals-server";
import { KIND_LABELS, isLate, waitingText } from "@/lib/approvals";
import { myItems } from "@/lib/task-center";
import { bucketOf, SOURCE_LABELS } from "@/lib/tasks";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import { balanceOf, invoiceNumber } from "@/lib/invoices";
import { letterNumber } from "@/lib/letters";
import { TRACKED_STATUSES } from "@/lib/workers";
import { absentFor, absentLine, absentTransactions } from "@/lib/absence-alerts";
import { AUTO_RENEWAL_NOTE } from "@/lib/auto-renewal";
import { quoteNumber } from "@/lib/quotes";
import { HANDOFF_KIND_LABELS, handoffNumber } from "@/lib/handoff-labels";
import { inboxWhere, orgScope } from "@/lib/handoffs";

export type OtherRow = { id: string; num?: string | null; title: string; sub?: string; tone?: string; href: string; taskId?: string };
export type OtherSec = { key: string; title: string; tone: string; hint?: string; more: string; all: number; rows: OtherRow[] };

const IQAMA_DAYS = 30;
const DAY = 86_400_000;
const daysAr = (d: number) => (d === 1 ? "يوم واحد" : d === 2 ? "يومان" : d <= 10 ? `${d} أيام` : `${d} يوماً`);

export async function otherToday(user: CurrentUser, today: Date): Promise<OtherSec[]> {
  const now = new Date();
  const soon = new Date(today.getTime() + IQAMA_DAYS * DAY);
  // الوارد المحال إليّ فقط (مراجعة واعتماد الصادر ضمن الموافقات)
  const letterW = { direction: "INCOMING" as const, status: "RECEIVED" as const, assigneeId: user.id, actionDone: false };
  const iqamaW = { status: { in: TRACKED_STATUSES }, iqamaExpiry: { lte: soon }, company: { client: { accountManagerId: user.id, archivedAt: null } } };
  // الفواتير المتأخرة: عملائي فقط، والكل لصاحب إدارة الحسابات
  const invScope = can(user, "accounts", "MANAGE") ? {} : { client: { accountManagerId: user.id } };
  const seeAcc = can(user, "accounts");

  const [approvals, items, letters, letterN, workers, workerN, invs] = await Promise.all([
    myApprovals(user),
    myItems(user),
    db.letter.findMany({ where: letterW, orderBy: { createdAt: "asc" }, take: 15, select: { id: true, direction: true, year: true, seq: true, subject: true, party: true, status: true, createdBy: { select: { name: true } } } }),
    db.letter.count({ where: letterW }),
    db.companyWorker.findMany({ where: iqamaW, orderBy: { iqamaExpiry: "asc" }, take: 15, select: { id: true, name: true, iqamaExpiry: true, company: { select: { id: true, name: true } } } }),
    db.companyWorker.count({ where: iqamaW }),
    // كل الفواتير المتأخرة غير المسددة (بلا سقف) — الحقول الخفيفة فقط لحساب الرصيد
    seeAcc ? db.invoice.findMany({ where: { kind: "INVOICE", status: "ISSUED", dueDate: { lt: today }, ...invScope }, select: { id: true, kind: true, number: true, dueDate: true, total: true, paid: true, credited: true, debited: true, client: { select: { name: true } } } }) : [],
  ]);
  // الاستلام والتأجيل لهما أقسامهما في «يومي»
  const appr = approvals.filter((a) => a.kind !== "accept" && a.kind !== "extension").sort((a, b) => a.since.getTime() - b.since.getTime());
  // مهامي: المتأخر ثم اليوم (المعاملات والإسناد لهما أقسامهما)
  const due = items
    .filter((i) => i.source !== "tx" && i.source !== "handoff")
    .map((i) => ({ i, b: bucketOf(i.due, today) }))
    .filter((x) => x.b === "overdue" || x.b === "today")
    .sort((x, y) => (x.b === y.b ? (x.i.due?.getTime() ?? 0) - (y.i.due?.getTime() ?? 0) : x.b === "overdue" ? -1 : 1));
  // الأقدم تأخراً أولاً
  const late = invs.filter((i) => balanceOf(i) > 0.005).sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime());
  // استبيانات بعد التسليم لم تُرسل للعميل بعد: لمن أنشأها أو المسؤول عن المعاملة
  const surW = { status: "PENDING" as const, sentAt: null, expiresAt: { gt: new Date() }, OR: [{ createdById: user.id }, { employeeId: user.id }] };
  // مسودات عروض التجديد الآلية بانتظار مراجعة صاحب الملف
  const rnW = { status: "DRAFT" as const, createdById: user.id, notes: { startsWith: AUTO_RENEWAL_NOTE } };
  // الإسناد بين الإدارات: المسند إليّ وغير المستلم في إدارتي
  const hoW = { AND: [inboxWhere(user, await orgScope(user.employeeId)), { status: "OPEN" as const }] };
  // كلها مستقلة: تُجلب معاً بدل الانتظار المتتابع
  const [surs, surN, rns, rnN, absentAll, hos, hoN] = await Promise.all([
    db.survey.findMany({ where: surW, orderBy: { createdAt: "asc" }, take: 15, select: { id: true, number: true, transactionId: true, client: { select: { name: true } }, transaction: { select: { number: true, title: true } } } }),
    db.survey.count({ where: surW }),
    db.quote.findMany({ where: rnW, orderBy: { createdAt: "asc" }, take: 15, select: { id: true, number: true, client: { select: { name: true } }, _count: { select: { items: true } } } }),
    db.quote.count({ where: rnW }),
    can(user, "requests") ? absentTransactions() : Promise.resolve(null),
    db.txHandoff.findMany({ where: hoW, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }], take: 15,
      select: { id: true, number: true, kind: true, task: true, dueDate: true, assigneeId: true, section: { select: { name: true } }, unit: { select: { name: true } }, createdBy: { select: { name: true } }, transaction: { select: { number: true, title: true } } } }),
    db.txHandoff.count({ where: hoW }),
  ]);
  const absent = absentAll ? absentFor(user, absentAll) : [];
  const secs: OtherSec[] = [
    { key: "handoffs", title: "طلبات وتحويلات من إدارات أخرى", tone: "is-info", hint: "استلم ما في وارد إدارتك أو رد على المسند إليك", more: "/handoffs", all: hoN,
      rows: hos.map((h) => {
        const late = !!h.dueDate && h.dueDate < today;
        return { id: h.id, num: handoffNumber(h.number), title: h.task ?? h.transaction.title, href: `/handoffs/${h.id}`, tone: late ? "is-bad" : undefined,
          sub: `${HANDOFF_KIND_LABELS[h.kind]} من ${h.createdBy.name} — ${txNumber(h.transaction.number)}${h.assigneeId ? "" : ` — في وارد ${h.unit?.name ?? h.section.name}`}${h.dueDate ? ` — ${late ? "متأخر، " : ""}الموعد ${formatDate(h.dueDate)}` : ""}` };
      }) },
    { key: "absent", title: "معاملات زملاء غائبين اليوم", tone: "is-bad", hint: "موعدها اليوم أو غداً أو تأخرت — حوّلها للبديل من صفحة المعاملة", more: "/attendance/today", all: absent.length,
      rows: absent.slice(0, 15).map((t) => ({ id: t.id, num: txNumber(t.number), title: t.title, href: `/requests/all/${t.id}`, sub: absentLine(t), tone: "is-bad" })) },
    { key: "renewals", title: "عروض تجديد جاهزة للمراجعة", tone: "is-warn", hint: "جُهّزت آلياً قبل انتهاء وثائق العميل — راجع الأسعار وأرسلها", more: "/requests/quotes", all: rnN,
      rows: rns.map((q) => ({ id: q.id, num: quoteNumber(q.number), title: q.client.name, href: `/requests/quotes/${q.id}`, sub: `${q._count.items} ${q._count.items === 1 ? "بند" : q._count.items === 2 ? "بندان" : "بنود"} تجديد` })) },
    { key: "surveys", title: "استبيانات رضا لم تُرسل للعميل", tone: "is-info", hint: "أُنشئت بعد التسليم — أرسلها على واتساب من بطاقة الاستبيان في المعاملة", more: "/pr/surveys", all: surN,
      rows: surs.map((v) => ({ id: v.id, num: `SRV-${String(v.number).padStart(4, "0")}`, title: v.client.name, href: v.transactionId ? `/requests/all/${v.transactionId}` : `/pr/surveys/${v.id}`,
        sub: v.transaction ? `${txNumber(v.transaction.number)} — ${v.transaction.title}` : "استبيان عام" })) },
    { key: "tasks", title: "مهامي المستحقة اليوم أو المتأخرة", tone: "is-warn", hint: "مهام ومتابعات عملاء وإجراءات اجتماعات وشكاوى وصفقات — أنجز المهمة من هنا مباشرة", more: "/tasks", all: due.length,
      rows: due.slice(0, 15).map(({ i, b }) => ({ id: i.key, title: i.title, href: i.href, taskId: i.taskId, tone: b === "overdue" ? "is-bad" : undefined,
        sub: [SOURCE_LABELS[i.source], i.sub, b === "overdue" ? `متأخرة منذ ${formatDate(i.due!)}` : "اليوم"].filter(Boolean).join(" — ") })) },
    { key: "approvals", title: "موافقات بانتظار قراري", tone: "is-warn", hint: "من كل الأقسام — الأقدم أولاً، وما ينتظر أكثر من يومين بالأحمر", more: "/approvals", all: appr.length,
      rows: appr.slice(0, 15).map((a) => ({ id: a.key, num: a.ref, title: `${KIND_LABELS[a.kind]}: ${a.title}`, href: a.href, tone: isLate(a.since, now) ? "is-bad" : undefined,
        sub: [a.who, waitingText(a.since, now)].filter(Boolean).join(" — ") })) },
    { key: "letters", title: "خطابات واردة محالة إليّ", tone: "is-info", more: "/admin-affairs/correspondence", all: letterN,
      rows: letters.map((l) => ({ id: l.id, num: letterNumber(l), title: l.subject, href: `/admin-affairs/correspondence/${l.id}`,
        sub: `وارد من ${l.party}` })) },
    { key: "iqama", title: "إقامات عمالة عملائي قريبة من الانتهاء", tone: "is-bad", hint: `خلال ${IQAMA_DAYS} يوماً أو منتهية — افتح معاملة تجديد من صفحة الشركة`, more: "/clients/alerts", all: workerN,
      rows: workers.map((w) => {
        const left = Math.round((w.iqamaExpiry!.getTime() - today.getTime()) / DAY);
        return { id: w.id, title: w.name, href: `/clients/companies/${w.company.id}?tab=workers`, tone: left < 0 ? "is-bad" : "is-warn",
          sub: `${w.company.name} — ${left < 0 ? `انتهت منذ ${daysAr(-left)}` : left === 0 ? "تنتهي اليوم" : `تنتهي بعد ${daysAr(left)}`}` };
      }) },
    { key: "invoices", title: can(user, "accounts", "MANAGE") ? "فواتير متأخرة السداد" : "فواتير عملائي المتأخرة السداد", tone: "is-bad", hint: "الأقدم تأخراً أولاً — تابع التحصيل من صفحة متابعة التحصيل", more: "/accounts/collections", all: late.length,
      rows: late.slice(0, 15).map((i) => {
        const d = Math.max(1, Math.round((today.getTime() - i.dueDate!.getTime()) / DAY));
        return { id: i.id, num: invoiceNumber(i.kind, i.number), title: i.client.name, href: `/accounts/invoices/${i.id}`, sub: `متأخرة ${daysAr(d)}`, tone: "is-bad" };
      }) },
  ];
  return secs.filter((s) => s.rows.length);
}
