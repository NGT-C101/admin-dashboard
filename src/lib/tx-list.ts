// فلاتر قائمة المعاملات (تُستخدم في الصفحة وفي تصدير Excel بالشروط نفسها)
import type { Prisma } from "@prisma/client";
import { type ArHits, type ArTable, arIn } from "./ar-search";
import type { CurrentUser } from "./auth";
import { DAY_MS, parseDateKey } from "./time";
import { awaitingAcceptanceWhere, decidableExtensionsWhere, visibleTxWhere } from "./transactions";

export type TxListParams = {
  q?: string; stage?: string; entity?: string; service?: string; assignee?: string; status?: string; priority?: string;
  client?: string; from?: string; to?: string;
};

export const STATUS_OPTIONS: [string, string][] = [
  ["open", "الجارية"],
  ["overdue", "المتأخرة"],
  ["accept", "بانتظار استلامي"],
  ["extension", "طلبات تأجيل بانتظار قراري"],
  ["warned", "معاملات عليها لفت نظر"],
  ["external", "بانتظار جهة خارجية"],
  ["shared", "مشاركة معي"],
  ["closed", "المنتهية / الملغاة"],
  ["all", "الكل"],
];

const day = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? parseDateKey(v) : null);

// الجداول التي يُبحث فيها بالتطبيع العربي (تُمرَّر نتيجتها من arLookup)
export const TX_AR_TABLES: ArTable[] = ["Transaction", "Company", "Client"];

export function txListWhere(user: CurrentUser, sp: TxListParams, ar: ArHits = {}): Prisma.TransactionWhereInput {
  const status = sp.status ?? "open";
  const and: Prisma.TransactionWhereInput[] = [visibleTxWhere(user)];
  if (sp.q) {
    const n = Number(sp.q.replace(/\D/g, ""));
    and.push({ OR: [
      { title: { contains: sp.q, mode: "insensitive" } },
      { platformRef: { contains: sp.q } },
      { company: { name: { contains: sp.q, mode: "insensitive" } } },
      { company: { crNumber: { contains: sp.q } } },
      { company: { client: { name: { contains: sp.q, mode: "insensitive" } } } },
      ...arIn(ar, "Transaction"), ...arIn(ar, "Company", "companyId"), ...arIn(ar, "Client", "clientId").map((company) => ({ company })),
      ...(n ? [{ number: n }] : []),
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
  if (status === "overdue") and.push({ stage: { kind: "OPEN" }, dueDate: { lt: new Date() } });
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
