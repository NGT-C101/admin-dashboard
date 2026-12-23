// فلاتر قائمة المعاملات (تُستخدم في الصفحة وفي تصدير Excel بالشروط نفسها)
import type { Prisma } from "@prisma/client";
import { type ArHits, type ArTable, arIn } from "./ar-search";
import type { CurrentUser } from "./auth";
import { DAY_MS, parseDateKey } from "./time";
import { overdueWhere, stalledWhere } from "./tx-workflow";
import { awaitingAcceptanceWhere, decidableExtensionsWhere, visibleTxWhere } from "./transactions";
import { txRefWhere } from "@/lib/tx-number";

export type TxListParams = {
  q?: string; stage?: string; entity?: string; service?: string; assignee?: string; status?: string; priority?: string;
  client?: string; from?: string; to?: string; ids?: string;
};

// حدود المراحل (للفلتر «المتعثرة في مرحلتها»)
export type StageLimit = { id: string; maxDays: number | null };

export const STATUS_OPTIONS: [string, string][] = [
  ["open", "الجارية"],
  ["overdue", "المتأخرة"],
  ["stuck", "المتعثرة في مرحلتها"],
  ["waiting", "بانتظار العميل"],
  ["stalled", "متوقفة (بلا تحديث 14 يوماً)"],
  ["review", "بانتظار مراجعة الجودة"],
  ["client-upload", "رفع العميل مستندات (7 أيام)"],
  ["approval", "بانتظار موافقة العميل"],
  ["accept", "بانتظار استلامي"],
  ["extension", "طلبات تأجيل بانتظار قراري"],
  ["warned", "معاملات عليها لفت نظر"],
  ["external", "بانتظار جهة خارجية"],
  ["shared", "مشاركة معي"],
  ["closed", "المنتهية / الملغاة"],
  ["all", "الكل"],
  ["archive", "الأرشيف (أُغلقت قبل أكثر من سنتين)"],
];

// الأرشفة: المعاملات المنتهية أو الملغاة منذ أكثر من سنتين تختفي من القوائم (لا تُحذف) — وتظهر بالبحث أو من «الأرشيف»
export const ARCHIVE_YEARS = 2;
export function archivedTxWhere(now = Date.now()): Prisma.TransactionWhereInput {
  const cutoff = new Date(now - ARCHIVE_YEARS * 365 * DAY_MS);
  return { stage: { kind: { not: "OPEN" } }, stageChangedAt: { lt: cutoff } };
}

const day = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? parseDateKey(v) : null);

// الجداول التي يُبحث فيها بالتطبيع العربي (تُمرَّر نتيجتها من arLookup)
export const TX_AR_TABLES: ArTable[] = ["Transaction", "Company", "Client"];

export function txListWhere(user: CurrentUser, sp: TxListParams, ar: ArHits = {}, limits: StageLimit[] = []): Prisma.TransactionWhereInput {
  // التحديد اليدوي من القائمة (تصدير المحدد) يتجاوز فلتر الحالة
  const ids = sp.ids ? sp.ids.split(",").filter(Boolean).slice(0, 500) : null;
  const status = ids ? "all" : sp.status ?? "open";
  const and: Prisma.TransactionWhereInput[] = [visibleTxWhere(user)];
  if (ids) and.push({ id: { in: ids } });
  if (sp.q) {
    const n = Number(sp.q.replace(/\D/g, ""));
    and.push({ OR: [
      { title: { contains: sp.q, mode: "insensitive" } },
      { platformRef: { contains: sp.q } },
      { company: { name: { contains: sp.q, mode: "insensitive" } } },
      { company: { crNumber: { contains: sp.q } } },
      { company: { client: { name: { contains: sp.q, mode: "insensitive" } } } },
      ...arIn(ar, "Transaction"), ...arIn(ar, "Company", "companyId"), ...arIn(ar, "Client", "clientId").map((company) => ({ company })),
      ...(txRefWhere(sp.q) ? [txRefWhere(sp.q)!] : n ? [{ number: n }] : []),
    ] });
  }
  if (sp.stage) and.push({ stageId: sp.stage });
  if (sp.entity) and.push({ govEntityId: sp.entity });
  if (sp.service) and.push({ serviceTypeId: sp.service });
  if (sp.client) and.push({ company: { clientId: sp.client } });
  if (sp.assignee === "me") and.push({ assigneeId: user.id });
  else if (sp.assignee === "none") and.push({ assigneeId: null });
  else if (sp.assignee) and.push({ assigneeId: sp.assignee });
  const from = day(sp.from), to = day(sp.to);
  if (from || to) and.push({ createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: new Date(to.getTime() + DAY_MS) } : {}) } });
  if (status === "open") and.push({ stage: { kind: "OPEN" } });
  if (status === "closed") and.push({ stage: { kind: { not: "OPEN" } } });
  if (status === "archive") and.push(archivedTxWhere());
  // «المنتهية» و«الكل» بلا الأرشيف — إلا عند البحث برقم أو اسم
  else if ((status === "closed" || status === "all") && !sp.q && !ids) and.push({ NOT: archivedTxWhere() });
  if (status === "overdue") and.push(overdueWhere());
  if (status === "review") and.push({ reviews: { some: { approved: null } } });
  if (status === "approval") and.push({ approvals: { some: { status: "PENDING" } } });
  if (status === "client-upload") and.push({ events: { some: { byClient: true, createdAt: { gte: new Date(Date.now() - 7 * DAY_MS) } } } });
  if (status === "stalled") and.push(stalledWhere());
  if (status === "waiting") and.push({ stage: { kind: "OPEN" }, waitingSince: { not: null } });
  if (status === "stuck") {
    const now = Date.now();
    const lim = limits.filter((l) => l.maxDays);
    and.push({ stage: { kind: "OPEN" }, waitingSince: null, OR: lim.length ? lim.map((l) => ({ stageId: l.id, stageChangedAt: { lt: new Date(now - l.maxDays! * DAY_MS) } })) : [{ id: "-" }] });
  }
  if (status === "accept") and.push(awaitingAcceptanceWhere(user.id));
  if (status === "extension") and.push({ extensionRequests: { some: decidableExtensionsWhere(user) } });
  if (status === "warned") and.push({ events: { some: { type: "WARNING" } } });
  if (status === "external") and.push({ externals: { some: { status: "OPEN" } } });
  if (status === "shared") and.push({ participants: { some: { userId: user.id } } });
  if (sp.priority === "NORMAL" || sp.priority === "HIGH" || sp.priority === "URGENT") and.push({ priority: sp.priority });
  return { AND: and };
}

// نفس الفلاتر كرابط (للتصدير والطباعة)
export function txListQuery(sp: TxListParams) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && v) p.set(k, v);
  return p.toString();
}

// فترات لوحة مراجعة الموظفين
export const PERIODS: [string, string, number][] = [["30", "آخر 30 يوماً", 30], ["90", "آخر 90 يوماً", 90], ["365", "آخر سنة", 365]];
export const periodStart = (p?: string) => new Date(Date.now() - (PERIODS.find((x) => x[0] === p)?.[2] ?? 30) * DAY_MS);
