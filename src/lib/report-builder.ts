// منشئ التقارير: مصادر ثابتة بأعمدة محددة — كل مصدر بصلاحية قسمه، ولا رواتب ولا بيانات موظفين حساسة
import "server-only";
import type { Prisma } from "@prisma/client";
import { can, type CurrentUser } from "./auth";
import { CLIENT_STATUS_LABELS, INTERACTION_TYPE_LABELS } from "./clients";
import { db } from "./db";
import { txNumber } from "./format";
import { KIND_LABELS, METHOD_LABELS, balanceOf, invoiceNumber, kindSign } from "./invoices";
import { PRIORITY_LABELS, visibleTxWhere } from "./transactions";
import { DAY_MS, parseDateKey } from "./time";

export type ColType = "text" | "date" | "money" | "number";
export type ColDef = { key: string; label: string; type: ColType; group?: boolean };
type Cell = string | number | Date | null;
export type Row = Record<string, Cell>;
export type Opt = { value: string; label: string };

export const REPORT_LIMIT = 5000;
const STAGE_KIND = { OPEN: "جارية", DONE: "مكتملة", CANCELLED: "ملغاة" } as const;
const n = (v: unknown) => Number(v ?? 0);
const monthOf = (d: Date | null) => (d ? d.toISOString().slice(0, 7) : null);

export type Filters = { from: Date | null; to: Date | null; st: string; u: string; sv: string; un: string };

type Source = {
  key: string; label: string; section: string; dateLabel: string;
  cols: ColDef[]; defaultCols: string[];
  statusLabel: string; statuses: Opt[];
  userLabel: string; hasService?: boolean;
  rows: (user: CurrentUser, f: Filters) => Promise<Row[]>;
};

const range = (f: Filters) => (f.from || f.to ? { ...(f.from && { gte: f.from }), ...(f.to && { lt: new Date(f.to.getTime() + DAY_MS) }) } : undefined);

export const SOURCES: Source[] = [
  {
    key: "transactions", label: "المعاملات", section: "requests", dateLabel: "تاريخ الإنشاء",
    cols: [
      { key: "number", label: "رقم المعاملة", type: "text" },
      { key: "title", label: "العنوان", type: "text" },
      { key: "client", label: "العميل", type: "text", group: true },
      { key: "company", label: "الشركة", type: "text", group: true },
      { key: "service", label: "الخدمة", type: "text", group: true },
      { key: "unit", label: "الإدارة المنفّذة", type: "text", group: true },
      { key: "stage", label: "المرحلة", type: "text", group: true },
      { key: "state", label: "الحالة", type: "text", group: true },
      { key: "assignee", label: "المسؤول", type: "text", group: true },
      { key: "priority", label: "الأولوية", type: "text", group: true },
      { key: "month", label: "شهر الإنشاء", type: "text", group: true },
      { key: "createdAt", label: "تاريخ الإنشاء", type: "date" },
      { key: "dueDate", label: "الموعد النهائي", type: "date" },
      { key: "fee", label: "الأتعاب", type: "money" },
      { key: "govFees", label: "الرسوم الحكومية", type: "money" },
    ],
    defaultCols: ["number", "title", "client", "service", "stage", "assignee", "createdAt", "fee"],
    statusLabel: "الحالة", statuses: Object.entries(STAGE_KIND).map(([value, label]) => ({ value, label })),
    userLabel: "المسؤول", hasService: true,
    rows: async (user, f) => {
      const where: Prisma.TransactionWhereInput = {
        AND: [visibleTxWhere(user), {
          ...(range(f) && { createdAt: range(f) }),
          ...(f.st && { stage: { kind: f.st as keyof typeof STAGE_KIND } }),
          ...(f.u && { assigneeId: f.u === "none" ? null : f.u }),
          ...(f.sv && { serviceTypeId: f.sv }),
          ...(f.un && { serviceType: { orgUnitId: f.un } }),
        }],
      };
      const txs = await db.transaction.findMany({
        where, orderBy: { createdAt: "desc" }, take: REPORT_LIMIT,
        select: {
          number: true, title: true, createdAt: true, dueDate: true, fee: true, govFees: true, priority: true,
          company: { select: { name: true, client: { select: { name: true } } } },
          serviceType: { select: { name: true, orgUnit: { select: { name: true } } } },
          stage: { select: { name: true, kind: true } }, assignee: { select: { name: true } },
        },
      });
      return txs.map((t) => ({
        number: txNumber(t.number), title: t.title, client: t.company.client.name, company: t.company.name,
        service: t.serviceType?.name ?? null, unit: t.serviceType?.orgUnit?.name ?? null, stage: t.stage.name,
        state: STAGE_KIND[t.stage.kind], assignee: t.assignee?.name ?? null, priority: PRIORITY_LABELS[t.priority],
        month: monthOf(t.createdAt), createdAt: t.createdAt, dueDate: t.dueDate, fee: t.fee == null ? null : n(t.fee), govFees: t.govFees == null ? null : n(t.govFees),
      }));
    },
  },
  {
    key: "invoices", label: "الفواتير", section: "accounts", dateLabel: "تاريخ الإصدار",
    cols: [
      { key: "number", label: "الرقم", type: "text" },
      { key: "kind", label: "النوع", type: "text", group: true },
      { key: "status", label: "الحالة", type: "text", group: true },
      { key: "client", label: "العميل", type: "text", group: true },
      { key: "company", label: "الشركة", type: "text", group: true },
      { key: "month", label: "شهر الإصدار", type: "text", group: true },
      { key: "issueDate", label: "تاريخ الإصدار", type: "date" },
      { key: "dueDate", label: "الاستحقاق", type: "date" },
      { key: "subtotal", label: "قبل الضريبة", type: "money" },
      { key: "vat", label: "الضريبة", type: "money" },
      { key: "total", label: "الإجمالي", type: "money" },
      { key: "paid", label: "المدفوع", type: "money" },
      { key: "balance", label: "المتبقي", type: "money" },
    ],
    defaultCols: ["number", "kind", "client", "issueDate", "total", "paid", "balance"],
    statusLabel: "الحالة", statuses: [{ value: "ISSUED", label: "صادرة" }, { value: "DRAFT", label: "مسودة" }],
    userLabel: "أنشأها",
    rows: async (_user, f) => {
      const list = await db.invoice.findMany({
        where: { ...(range(f) && { issueDate: range(f) }), ...(f.st && { status: f.st as "ISSUED" | "DRAFT" }), ...(f.u && { createdById: f.u }) },
        orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }], take: REPORT_LIMIT,
        select: {
          kind: true, status: true, number: true, issueDate: true, dueDate: true, subtotal: true, vatAmount: true, total: true, paid: true, credited: true, debited: true,
          client: { select: { name: true } }, company: { select: { name: true } },
        },
      });
      return list.map((i) => {
        const s = kindSign(i.kind);
        return {
          number: invoiceNumber(i.kind, i.number), kind: KIND_LABELS[i.kind], status: i.status === "ISSUED" ? "صادرة" : "مسودة",
          client: i.client.name, company: i.company.name, month: monthOf(i.issueDate), issueDate: i.issueDate, dueDate: i.dueDate,
          subtotal: s * n(i.subtotal), vat: s * n(i.vatAmount), total: s * n(i.total), paid: n(i.paid),
          balance: i.kind === "INVOICE" && i.status === "ISSUED" ? balanceOf(i) : null,
        };
      });
    },
  },
  {
    key: "payments", label: "التحصيلات", section: "accounts", dateLabel: "تاريخ الدفع",
    cols: [
      { key: "paidOn", label: "التاريخ", type: "date" },
      { key: "invoice", label: "الفاتورة", type: "text" },
      { key: "client", label: "العميل", type: "text", group: true },
      { key: "method", label: "الطريقة", type: "text", group: true },
      { key: "receivedBy", label: "المستلم", type: "text", group: true },
      { key: "month", label: "الشهر", type: "text", group: true },
      { key: "amount", label: "المبلغ", type: "money" },
    ],
    defaultCols: ["paidOn", "invoice", "client", "method", "amount"],
    statusLabel: "طريقة الدفع", statuses: Object.entries(METHOD_LABELS).map(([value, label]) => ({ value, label })),
    userLabel: "المستلم",
    rows: async (_user, f) => {
      const list = await db.invoicePayment.findMany({
        where: { ...(range(f) && { paidOn: range(f) }), ...(f.st && { method: f.st as keyof typeof METHOD_LABELS }), ...(f.u && { receivedById: f.u }) },
        orderBy: { paidOn: "desc" }, take: REPORT_LIMIT,
        select: { paidOn: true, amount: true, method: true, receivedBy: { select: { name: true } }, invoice: { select: { kind: true, number: true, client: { select: { name: true } } } } },
      });
      return list.map((p) => ({
        paidOn: p.paidOn, invoice: invoiceNumber(p.invoice.kind, p.invoice.number), client: p.invoice.client.name,
        method: METHOD_LABELS[p.method], receivedBy: p.receivedBy.name, month: monthOf(p.paidOn), amount: n(p.amount),
      }));
    },
  },
  {
    key: "clients", label: "العملاء", section: "clients", dateLabel: "تاريخ التسجيل",
    cols: [
      { key: "code", label: "الرمز", type: "text" },
      { key: "name", label: "العميل", type: "text" },
      { key: "city", label: "المدينة", type: "text", group: true },
      { key: "status", label: "الحالة", type: "text", group: true },
      { key: "vip", label: "مميز", type: "text", group: true },
      { key: "source", label: "المصدر", type: "text", group: true },
      { key: "manager", label: "المسؤول", type: "text", group: true },
      { key: "month", label: "شهر التسجيل", type: "text", group: true },
      { key: "createdAt", label: "تاريخ التسجيل", type: "date" },
      { key: "companies", label: "عدد الشركات", type: "number" },
    ],
    defaultCols: ["code", "name", "city", "status", "manager", "createdAt", "companies"],
    statusLabel: "الحالة", statuses: Object.entries(CLIENT_STATUS_LABELS).map(([value, label]) => ({ value, label })),
    userLabel: "المسؤول",
    rows: async (_user, f) => {
      const list = await db.client.findMany({
        where: { archivedAt: null, ...(range(f) && { createdAt: range(f) }), ...(f.st && { status: f.st as keyof typeof CLIENT_STATUS_LABELS }), ...(f.u && { accountManagerId: f.u === "none" ? null : f.u }) },
        orderBy: { createdAt: "desc" }, take: REPORT_LIMIT,
        select: { number: true, name: true, city: true, status: true, vip: true, source: true, createdAt: true, accountManager: { select: { name: true } }, _count: { select: { companies: true } } },
      });
      return list.map((c) => ({
        code: `CL-${String(c.number).padStart(4, "0")}`, name: c.name, city: c.city, status: CLIENT_STATUS_LABELS[c.status], vip: c.vip ? "نعم" : "لا",
        source: c.source, manager: c.accountManager?.name ?? null, month: monthOf(c.createdAt), createdAt: c.createdAt, companies: c._count.companies,
      }));
    },
  },
  {
    key: "interactions", label: "سجل التواصل", section: "clients", dateLabel: "تاريخ التواصل",
    cols: [
      { key: "occurredAt", label: "التاريخ", type: "date" },
      { key: "client", label: "العميل", type: "text", group: true },
      { key: "type", label: "الوسيلة", type: "text", group: true },
      { key: "summary", label: "الملخص", type: "text" },
      { key: "createdBy", label: "الموظف", type: "text", group: true },
      { key: "followUp", label: "المتابعة", type: "text", group: true },
      { key: "month", label: "الشهر", type: "text", group: true },
      { key: "followUpAt", label: "موعد المتابعة", type: "date" },
    ],
    defaultCols: ["occurredAt", "client", "type", "summary", "createdBy"],
    statusLabel: "الوسيلة", statuses: Object.entries(INTERACTION_TYPE_LABELS).map(([value, label]) => ({ value, label })),
    userLabel: "الموظف",
    rows: async (_user, f) => {
      const list = await db.interaction.findMany({
        where: { ...(range(f) && { occurredAt: range(f) }), ...(f.st && { type: f.st as keyof typeof INTERACTION_TYPE_LABELS }), ...(f.u && { createdById: f.u }) },
        orderBy: { occurredAt: "desc" }, take: REPORT_LIMIT,
        select: { occurredAt: true, type: true, summary: true, followUpAt: true, followUpDone: true, client: { select: { name: true } }, createdBy: { select: { name: true } } },
      });
      return list.map((i) => ({
        occurredAt: i.occurredAt, client: i.client.name, type: INTERACTION_TYPE_LABELS[i.type], summary: i.summary, createdBy: i.createdBy.name,
        followUp: !i.followUpAt ? "بلا متابعة" : i.followUpDone ? "تمت" : "مفتوحة", month: monthOf(i.occurredAt), followUpAt: i.followUpAt,
      }));
    },
  },
];

export const sourceOf = (key: string) => SOURCES.find((s) => s.key === key);
export const canUseSource = (user: CurrentUser, s: Source) => can(user, s.section, "VIEW");
export const sourcesFor = (user: CurrentUser) => SOURCES.filter((s) => canUseSource(user, s));

export type ReportConfig = { src: string; c: string[]; from: string; to: string; st: string; u: string; sv: string; un: string; g: string };
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[a-z0-9]{1,40}$|^none$/;

/** قراءة إعدادات التقرير من الرابط مع التحقق من كل قيمة */
export function parseConfig(sp: Record<string, string | string[] | undefined>, source: Source): ReportConfig {
  const one = (k: string) => { const v = sp[k]; return (Array.isArray(v) ? v[0] : v ?? "").trim(); };
  const keys = new Set(source.cols.map((c) => c.key));
  const raw = sp.c;
  const picked = (Array.isArray(raw) ? raw : raw ? raw.split(",") : []).filter((k) => keys.has(k));
  const g = one("g");
  return {
    src: source.key,
    c: picked.length ? [...new Set(picked)] : source.defaultCols,
    from: DAY_RE.test(one("from")) ? one("from") : "", to: DAY_RE.test(one("to")) ? one("to") : "",
    st: source.statuses.some((s) => s.value === one("st")) ? one("st") : "",
    u: ID_RE.test(one("u")) ? one("u") : "",
    sv: source.hasService && ID_RE.test(one("sv")) ? one("sv") : "",
    un: source.hasService && ID_RE.test(one("un")) ? one("un") : "",
    g: source.cols.some((c) => c.key === g && c.group) ? g : "",
  };
}

export function configQuery(c: ReportConfig) {
  const q = new URLSearchParams({ src: c.src, c: c.c.join(",") });
  for (const k of ["from", "to", "st", "u", "sv", "un", "g"] as const) if (c[k]) q.set(k, c[k]);
  return q.toString();
}

export async function runReport(user: CurrentUser, source: Source, c: ReportConfig) {
  if (!canUseSource(user, source)) throw new Error("forbidden");
  const rows = await source.rows(user, {
    from: c.from ? parseDateKey(c.from) : null, to: c.to ? parseDateKey(c.to) : null, st: c.st, u: c.u, sv: c.sv, un: c.un,
  });
  const cols = c.c.map((k) => source.cols.find((x) => x.key === k)!).filter(Boolean);
  const sums = Object.fromEntries(cols.filter((x) => x.type === "money" || x.type === "number").map((x) => [x.key, rows.reduce((s, r) => s + n(r[x.key]), 0)]));
  let groups: { key: string; count: number; sums: Record<string, number> }[] | null = null;
  if (c.g) {
    const m = new Map<string, { key: string; count: number; sums: Record<string, number> }>();
    for (const r of rows) {
      const k = r[c.g] == null || r[c.g] === "" ? "—" : String(r[c.g]);
      let x = m.get(k);
      if (!x) { x = { key: k, count: 0, sums: Object.fromEntries(Object.keys(sums).map((s) => [s, 0])) }; m.set(k, x); }
      x.count++;
      for (const s of Object.keys(sums)) x.sums[s] += n(r[s]);
    }
    groups = [...m.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, "ar"));
  }
  return { rows, cols, sums, groups, truncated: rows.length >= REPORT_LIMIT };
}

/** خيارات القوائم: المستخدمون، والخدمات والإدارات للمعاملات */
export async function reportOptions(source: Source) {
  const [users, services, units] = await Promise.all([
    db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    source.hasService ? db.serviceType.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }) : [],
    source.hasService ? db.orgUnit.findMany({ select: { id: true, name: true }, orderBy: [{ section: { order: "asc" } }, { order: "asc" }] }) : [],
  ]);
  return { users, services, units };
}
