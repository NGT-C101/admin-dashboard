// «يومي» — ما ينتظر الموظف من الأقسام الأخرى، بنفس شروط كل قسم وصلاحياته:
// طلبات الإجازة والاستئذان وطلبات الحضور بانتظار قراره، طلبات الشراء، الخطابات (مراجعة/اعتماد أو وارد محال إليه)،
// إقامات عمالة عملائه القريبة من الانتهاء، والفواتير المتأخرة السداد (لمن له صلاحية الحسابات) — بلا مبالغ
import "server-only";
import { can, type CurrentUser } from "@/lib/auth";
import { pendingAttCount } from "@/lib/attendance-requests";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import { balanceOf, invoiceNumber } from "@/lib/invoices";
import { LEAVE_TYPE_LABELS, pendingForWhere } from "@/lib/leave";
import { letterNumber, myQueueWhere } from "@/lib/letters";
import { purchaseNumber, purchaseQueueWhere } from "@/lib/purchases";
import { TRACKED_STATUSES } from "@/lib/workers";
import { absentFor, absentLine, absentTransactions } from "@/lib/absence-alerts";
import { AUTO_RENEWAL_NOTE } from "@/lib/auto-renewal";
import { quoteNumber } from "@/lib/quotes";
import { HANDOFF_KIND_LABELS, handoffNumber } from "@/lib/handoff-labels";
import { inboxWhere, orgScope } from "@/lib/handoffs";

export type OtherRow = { id: string; num?: string | null; title: string; sub?: string; tone?: string; href: string };
export type OtherSec = { key: string; title: string; tone: string; hint?: string; more: string; all: number; rows: OtherRow[] };

const IQAMA_DAYS = 30;
const DAY = 86_400_000;
const daysAr = (d: number) => (d === 1 ? "يوم واحد" : d === 2 ? "يومان" : d <= 10 ? `${d} أيام` : `${d} يوماً`);

export async function otherToday(user: CurrentUser, today: Date): Promise<OtherSec[]> {
  const soon = new Date(today.getTime() + IQAMA_DAYS * DAY);
  const leaveW = pendingForWhere(user);
  const purW = purchaseQueueWhere(user);
  const letterW = { OR: [myQueueWhere(user), { direction: "INCOMING" as const, status: "RECEIVED" as const, assigneeId: user.id, actionDone: false }] };
  const iqamaW = { status: { in: TRACKED_STATUSES }, iqamaExpiry: { lte: soon }, company: { client: { accountManagerId: user.id, archivedAt: null } } };
  const seeAcc = can(user, "accounts");
  const invW = { kind: "INVOICE" as const, status: "ISSUED" as const, dueDate: { lt: today } };

  const [leaves, leaveN, attN, purs, purN, letters, letterN, workers, workerN, invs] = await Promise.all([
    db.leaveRequest.findMany({ where: leaveW, orderBy: { startDate: "asc" }, take: 15, select: { id: true, kind: true, type: true, days: true, startDate: true, employee: { select: { fullName: true } } } }),
    db.leaveRequest.count({ where: leaveW }),
    pendingAttCount(user),
    db.purchaseRequest.findMany({ where: purW, orderBy: { createdAt: "asc" }, take: 15, select: { id: true, number: true, title: true, status: true, requestedBy: { select: { name: true } } } }),
    db.purchaseRequest.count({ where: purW }),
    db.letter.findMany({ where: letterW, orderBy: { createdAt: "asc" }, take: 15, select: { id: true, direction: true, year: true, seq: true, subject: true, party: true, status: true, createdBy: { select: { name: true } } } }),
    db.letter.count({ where: letterW }),
    db.companyWorker.findMany({ where: iqamaW, orderBy: { iqamaExpiry: "asc" }, take: 15, select: { id: true, name: true, iqamaExpiry: true, company: { select: { id: true, name: true } } } }),
    db.companyWorker.count({ where: iqamaW }),
    seeAcc ? db.invoice.findMany({ where: invW, orderBy: { dueDate: "asc" }, take: 200, select: { id: true, kind: true, number: true, dueDate: true, total: true, paid: true, credited: true, debited: true, client: { select: { name: true } } } }) : [],
  ]);

  const late = invs.filter((i) => balanceOf(i) > 0.005);
  // استبيانات بعد التسليم لم تُرسل للعميل بعد: لمن أنشأها أو المسؤول عن المعاملة
  const surW = { status: "PENDING" as const, sentAt: null, expiresAt: { gt: new Date() }, OR: [{ createdById: user.id }, { employeeId: user.id }] };
  const [surs, surN] = await Promise.all([
    db.survey.findMany({ where: surW, orderBy: { createdAt: "asc" }, take: 15, select: { id: true, number: true, transactionId: true, client: { select: { name: true } }, transaction: { select: { number: true, title: true } } } }),
    db.survey.count({ where: surW }),
  ]);
  // مسودات عروض التجديد الآلية بانتظار مراجعة صاحب الملف
  const rnW = { status: "DRAFT" as const, createdById: user.id, notes: { startsWith: AUTO_RENEWAL_NOTE } };
  const [rns, rnN] = await Promise.all([
    db.quote.findMany({ where: rnW, orderBy: { createdAt: "asc" }, take: 15, select: { id: true, number: true, client: { select: { name: true } }, _count: { select: { items: true } } } }),
    db.quote.count({ where: rnW }),
  ]);
  const absent = can(user, "requests") ? absentFor(user, await absentTransactions()) : [];
  // الإسناد بين الإدارات: المسند إليّ وغير المستلم في إدارتي
  const hoW = { AND: [inboxWhere(user, await orgScope(user.employeeId)), { status: "OPEN" as const }] };
  const [hos, hoN] = await Promise.all([
    db.txHandoff.findMany({ where: hoW, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }], take: 15,
      select: { id: true, number: true, kind: true, task: true, dueDate: true, assigneeId: true, section: { select: { name: true } }, unit: { select: { name: true } }, createdBy: { select: { name: true } }, transaction: { select: { number: true, title: true } } } }),
    db.txHandoff.count({ where: hoW }),
  ]);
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
    { key: "leaves", title: "إجازات واستئذانات بانتظار قراري", tone: "is-warn", more: "/employees/leaves", all: leaveN,
      rows: leaves.map((l) => ({ id: l.id, title: l.employee.fullName, href: "/employees/leaves",
        sub: `${l.kind === "PERMISSION" ? "استئذان" : l.type ? LEAVE_TYPE_LABELS[l.type] : "إجازة"} — ${formatDate(l.startDate)}${l.kind === "LEAVE" && l.days ? ` (${daysAr(l.days)})` : ""}` })) },
    { key: "att", title: "طلبات الحضور بانتظار قراري", tone: "is-warn", hint: "تصحيح بصمة، مهمة عمل، أو عمل إضافي", more: "/attendance/requests", all: attN,
      rows: attN ? [{ id: "att", title: attN === 1 ? "طلب واحد" : attN === 2 ? "طلبان" : `${attN} طلبات`, sub: "افتح الطلبات للبت فيها", href: "/attendance/requests" }] : [] },
    { key: "purchases", title: "طلبات شراء بانتظار قراري", tone: "is-info", more: "/admin-affairs/procurement", all: purN,
      rows: purs.map((p) => ({ id: p.id, num: purchaseNumber(p.number), title: p.title, href: `/admin-affairs/procurement/${p.id}`,
        sub: `${p.status === "PENDING_MANAGER" ? "موافقة المدير المباشر" : "اعتماد الشؤون الإدارية"} — طلبها ${p.requestedBy.name}` })) },
    { key: "letters", title: "خطابات بانتظار إجرائي", tone: "is-info", more: "/admin-affairs/correspondence", all: letterN,
      rows: letters.map((l) => ({ id: l.id, num: letterNumber(l), title: l.subject, href: `/admin-affairs/correspondence/${l.id}`,
        sub: l.direction === "INCOMING" ? `وارد من ${l.party} — محال إليّ` : `${l.status === "IN_REVIEW" ? "مراجعة" : "اعتماد"} — أعدّه ${l.createdBy.name}` })) },
    { key: "iqama", title: "إقامات عمالة عملائي قريبة من الانتهاء", tone: "is-bad", hint: `خلال ${IQAMA_DAYS} يوماً أو منتهية — افتح معاملة تجديد من صفحة الشركة`, more: "/clients/alerts", all: workerN,
      rows: workers.map((w) => {
        const left = Math.round((w.iqamaExpiry!.getTime() - today.getTime()) / DAY);
        return { id: w.id, title: w.name, href: `/clients/companies/${w.company.id}?tab=workers`, tone: left < 0 ? "is-bad" : "is-warn",
          sub: `${w.company.name} — ${left < 0 ? `انتهت منذ ${daysAr(-left)}` : left === 0 ? "تنتهي اليوم" : `تنتهي بعد ${daysAr(left)}`}` };
      }) },
    { key: "invoices", title: "فواتير متأخرة السداد", tone: "is-bad", hint: "تابع التحصيل من صفحة متابعة التحصيل", more: "/accounts/collections", all: late.length,
      rows: late.slice(0, 15).map((i) => {
        const d = Math.max(1, Math.round((today.getTime() - i.dueDate!.getTime()) / DAY));
        return { id: i.id, num: invoiceNumber(i.kind, i.number), title: i.client.name, href: `/accounts/invoices/${i.id}`, sub: `متأخرة ${daysAr(d)}`, tone: "is-bad" };
      }) },
  ];
  return secs.filter((s) => s.rows.length);
}
