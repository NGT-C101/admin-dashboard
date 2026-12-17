// أدوات «اسأل فوزي»: قراءة فقط من بيانات المنصة، وكل أداة مقيّدة بصلاحيات المستخدم الذي يسأل.
// لا أداة هنا تكتب أو تعدّل أو تحذف أو ترسل شيئاً. ولا تُرسل أرقام الهواتف أو الهويات أو البريد أو الرواتب.
import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { type CurrentUser, can } from "@/lib/auth";
import { arIn, arLookup } from "@/lib/ar-search";
import { CLIENT_STATUS_LABELS } from "@/lib/clients";
import { clientCode } from "@/lib/crm";
import { db } from "@/lib/db";
import { loadFawziTx, txContext } from "@/lib/fawzi";
import { formatDate, txNumber } from "@/lib/format";
import { LEAVE_TYPE_LABELS, pendingForWhere } from "@/lib/leave";
import { DAY_MS, parseDateKey, riyadhToday } from "@/lib/time";
import { PRIORITY_LABELS, awaitingAcceptanceWhere, canSeeTx, visibleTxWhere } from "@/lib/transactions";
import { TX_AR_TABLES, txListWhere } from "@/lib/tx-list";
import { overdueWhere } from "@/lib/tx-workflow";
import { txRefWhere } from "@/lib/tx-number";

type Tool = Anthropic.Beta.Messages.BetaTool;
const MAX_OUT = 8000;
const cut = (s: string) => (s.length > MAX_OUT ? s.slice(0, MAX_OUT) + "\n…(النتائج أطول من ذلك، اطلب تضييق البحث)" : s);

const TX_STATUS = ["open", "overdue", "waiting", "stuck", "accept", "approval", "review", "closed", "all"] as const;

// تعريف الأدوات (ثابتة الترتيب حتى تعمل الذاكرة المؤقتة)
const DEFS: Record<string, { section?: string; label: string; def: Tool }> = {
  my_day: {
    label: "يراجع يومك",
    def: {
      name: "my_day",
      description: "ملخص يوم المستخدم الحالي: معاملاته الجارية والمتأخرة والمستحقة قريباً، وما ينتظر استلامه، وطلبات الإجازات التي تنتظر قراره. استخدمها لأسئلة مثل: «ماذا عندي اليوم؟» أو «بماذا أبدأ؟».",
      input_schema: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  transactions_overview: {
    section: "requests",
    label: "يحسب أرقام المعاملات",
    def: {
      name: "transactions_overview",
      description: "أرقام إجمالية عن المعاملات التي يراها المستخدم مع قائمة المتأخرة منها ببياناتها (حتى 10): الجارية، المتأخرة، بانتظار العميل، المستحقة خلال 7 أيام، الجديدة هذا الأسبوع، المنجزة هذا الشهر، وتوزيع الجارية على المراحل. استخدمها لأسئلة «كم».",
      input_schema: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  search_transactions: {
    section: "requests",
    label: "يبحث في المعاملات",
    def: {
      name: "search_transactions",
      description: "البحث في المعاملات التي يراها المستخدم بالنص (عنوان، اسم عميل أو منشأة، رقم معاملة، رقم سجل، رقم طلب المنصة) و/أو بالحالة. تعيد قائمة مختصرة بروابط. لتفاصيل معاملة واحدة استخدم get_transaction.",
      input_schema: {
        type: "object",
        properties: {
          query: { type: "string", description: "نص البحث (اختياري)" },
          status: {
            type: "string", enum: [...TX_STATUS],
            description: "open الجارية (الافتراضي)، overdue المتأخرة، waiting بانتظار العميل، stuck المتعثرة في مرحلتها، accept بانتظار استلام المستخدم، approval بانتظار موافقة العميل، review بانتظار مراجعة الجودة، closed المنتهية، all الكل",
          },
          mine: { type: "boolean", description: "true لمعاملات المستخدم نفسه (المسند إليه) فقط" },
          limit: { type: "integer", minimum: 1, maximum: 25, description: "عدد النتائج (الافتراضي 10)" },
        },
        additionalProperties: false,
      },
    },
  },
  get_transaction: {
    section: "requests",
    label: "يقرأ المعاملة",
    def: {
      name: "get_transaction",
      description: "تفاصيل معاملة واحدة برقمها (مثل NGT2026-00012 أو 12): الحالة والمرحلة والخطوات وملاحظات الجهة وآخر 30 حدثاً في سجل المتابعة.",
      input_schema: {
        type: "object",
        properties: { number: { type: "string", description: "رقم المعاملة، مثل NGT2026-00012 أو 12" } },
        required: ["number"], additionalProperties: false,
      },
    },
  },
  search_clients: {
    section: "clients",
    label: "يبحث في العملاء",
    def: {
      name: "search_clients",
      description: "البحث عن عميل أو منشأة بالاسم أو رمز العميل أو رقم السجل التجاري. تعيد بيانات مختصرة: المنشآت وتاريخ انتهاء السجل، المعاملات الجارية، المسؤول عن العميل، والتنبيه المثبت، مع رابط الملف. لا تعيد أرقام التواصل أو الهوية.",
      input_schema: {
        type: "object",
        properties: { query: { type: "string", description: "اسم العميل أو المنشأة أو الرمز أو رقم السجل" } },
        required: ["query"], additionalProperties: false,
      },
    },
  },
  leaves_on_date: {
    section: "employees",
    label: "يراجع الإجازات",
    def: {
      name: "leaves_on_date",
      description: "من في إجازة أو استئذان معتمد في يوم معيّن (الافتراضي اليوم)، ومن لديه إجازة تبدأ خلال الأيام السبعة التالية له.",
      input_schema: {
        type: "object",
        properties: { date: { type: "string", description: "التاريخ بصيغة YYYY-MM-DD (اختياري، الافتراضي اليوم)" } },
        additionalProperties: false,
      },
    },
  },
  accounts_overview: {
    section: "accounts",
    label: "يراجع الحسابات",
    def: {
      name: "accounts_overview",
      description: "ملخص الحسابات: المستحقات غير المحصلة والفواتير المتأخرة السداد (برقمها والعميل والمتبقي وأيام التأخر)، والمحصّل والإيرادات هذا الشهر وهذه السنة، والمعاملات المنجزة التي لم تُفوتر. يمكن تضييقه على عميل بالاسم.",
      input_schema: {
        type: "object",
        properties: { client: { type: "string", description: "اسم العميل أو الشركة (اختياري)" } },
        additionalProperties: false,
      },
    },
  },
  service_guide: {
    section: "requests",
    label: "يقرأ دليل الإجراء",
    def: {
      name: "service_guide",
      description: "دليل خدمة حكومية من مكتبة الإجراءات: الشروط والملاحظات العملية، المستندات المطلوبة، خطوات العمل، المدة المعيارية، آخر تغييرات الجهة، وأكثر ملاحظات الجهة تكراراً. استخدمها لأسئلة مثل «ما متطلبات تجديد الإقامة؟» أو «هل تغيّر شيء في خدمة كذا؟».",
      input_schema: {
        type: "object",
        properties: { service: { type: "string", description: "اسم الخدمة أو جزء منه، ويمكن إضافة اسم الجهة" } },
        required: ["service"], additionalProperties: false,
      },
    },
  },
};

/** الأدوات المتاحة لهذا المستخدم فقط (حسب صلاحياته على الأقسام) */
export function toolsFor(user: CurrentUser): Tool[] {
  return Object.values(DEFS).filter((d) => !d.section || can(user, d.section, "VIEW")).map((d) => d.def);
}
export const toolLabel = (name: string) => DEFS[name]?.label ?? "يبحث";

const path = (id: string) => `/requests/all/${id}`;
const due = (d: Date | null, open: boolean) => {
  if (!d) return "بلا موعد";
  const late = open ? Math.floor((Date.now() - d.getTime()) / DAY_MS) : 0;
  return `الموعد ${formatDate(d)}${late > 0 ? ` (متأخرة ${late} يوم)` : ""}`;
};

const TX_SELECT = {
  id: true, number: true, title: true, dueDate: true, priority: true, waitingSince: true, waitingReason: true,
  stage: { select: { name: true, kind: true } }, assignee: { select: { name: true } },
  company: { select: { name: true, client: { select: { name: true } } } },
} as const;
type TxRow = { id: string; number: number; title: string; dueDate: Date | null; priority: keyof typeof PRIORITY_LABELS; waitingSince: Date | null; waitingReason: string | null;
  stage: { name: string; kind: string }; assignee: { name: string } | null; company: { name: string; client: { name: string } } };
const txLine = (t: TxRow) => [
  `• ${txNumber(t.number)} — ${t.title}`,
  `العميل: ${t.company.client.name}${t.company.name !== t.company.client.name ? ` / ${t.company.name}` : ""}`,
  `المرحلة: ${t.stage.name}`,
  t.assignee ? `المسؤول: ${t.assignee.name}` : "بلا مسؤول",
  due(t.dueDate, t.stage.kind === "OPEN"),
  t.priority !== "NORMAL" ? `الأولوية: ${PRIORITY_LABELS[t.priority]}` : "",
  t.waitingSince ? `بانتظار العميل منذ ${formatDate(t.waitingSince)}${t.waitingReason ? ` (${t.waitingReason})` : ""}` : "",
  `الرابط: ${path(t.id)}`,
].filter(Boolean).join(" | ");

/** يوم المستخدم: نص للمساعد + أرقام (يستخدمه الملخص الصباحي ليقرر هل هناك ما يُقال) */
export async function myDayData(user: CurrentUser) {
  const L: string[] = [`اليوم: ${formatDate(new Date())}`];
  const n = { open: 0, overdue: 0, soon: 0, accept: 0, leaves: 0 };
  if (can(user, "requests", "VIEW")) {
    const mine = { AND: [visibleTxWhere(user), { confidential: false, assigneeId: user.id, stage: { kind: "OPEN" as const } }] };
    const week = new Date(Date.now() + 7 * DAY_MS);
    const [open, overdue, soon, accept, waiting] = await Promise.all([
      db.transaction.count({ where: mine }),
      db.transaction.findMany({ where: { AND: [mine, overdueWhere()] }, select: TX_SELECT, orderBy: { dueDate: "asc" }, take: 8 }),
      db.transaction.findMany({ where: { AND: [mine, { waitingSince: null, dueDate: { gte: new Date(), lt: week } }] }, select: TX_SELECT, orderBy: { dueDate: "asc" }, take: 8 }),
      db.transaction.findMany({ where: { AND: [awaitingAcceptanceWhere(user.id), { confidential: false }] }, select: TX_SELECT, take: 8 }),
      db.transaction.count({ where: { AND: [mine, { waitingSince: { not: null } }] } }),
    ]);
    Object.assign(n, { open, overdue: overdue.length, soon: soon.length, accept: accept.length });
    L.push(`معاملاتي الجارية: ${open} (منها ${waiting} بانتظار العميل)`);
    L.push(`متأخرة (${overdue.length}${overdue.length === 8 ? "+" : ""}):`, ...(overdue.length ? overdue.map(txLine) : ["• لا يوجد"]));
    L.push(`مستحقة خلال 7 أيام (${soon.length}):`, ...(soon.length ? soon.map(txLine) : ["• لا يوجد"]));
    if (accept.length) L.push(`بانتظار استلامي بتعهد (${accept.length}):`, ...accept.map(txLine));
  }
  const leaves = await db.leaveRequest.count({ where: pendingForWhere(user) });
  n.leaves = leaves;
  if (leaves) L.push(`طلبات إجازة/استئذان تنتظر قراري: ${leaves} — الرابط: /employees/leaves`);
  return { text: L.join("\n"), n };
}
const myDay = async (user: CurrentUser) => (await myDayData(user)).text;

async function overview(user: CurrentUser) {
  // المعاملات السرية لا تُرسل للمساعد
  const vis = { AND: [visibleTxWhere(user), { confidential: false }] };
  const open = { AND: [vis, { stage: { kind: "OPEN" as const } }] };
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [openN, mineN, overdueN, waitingN, soonN, newN, doneN, byStage] = await Promise.all([
    db.transaction.count({ where: open }),
    db.transaction.count({ where: { AND: [open, { assigneeId: user.id }] } }),
    db.transaction.count({ where: { AND: [vis, overdueWhere()] } }),
    db.transaction.count({ where: { AND: [open, { waitingSince: { not: null } }] } }),
    db.transaction.count({ where: { AND: [open, { waitingSince: null, dueDate: { gte: now, lt: new Date(now.getTime() + 7 * DAY_MS) } }] } }),
    db.transaction.count({ where: { AND: [vis, { createdAt: { gte: new Date(now.getTime() - 7 * DAY_MS) } }] } }),
    db.transaction.count({ where: { AND: [vis, { stage: { kind: "DONE" } }, { updatedAt: { gte: monthStart } }] } }),
    db.transaction.groupBy({ by: ["stageId"], where: open, _count: true }),
  ]);
  const late = overdueN ? await db.transaction.findMany({ where: { AND: [vis, overdueWhere()] }, select: TX_SELECT, orderBy: { dueDate: "asc" }, take: 10 }) : [];
  const stages = await db.stage.findMany({ where: { id: { in: byStage.map((s) => s.stageId) } }, select: { id: true, name: true } });
  return [
    `الجارية: ${openN} (المسندة لي: ${mineN})`, `المتأخرة: ${overdueN} — القائمة كاملة: /requests/all?status=overdue`,
    ...late.map(txLine), ...(overdueN > late.length ? [`• …و${overdueN - late.length} أخرى`] : []),
    `بانتظار العميل: ${waitingN}`, `المستحقة خلال 7 أيام: ${soonN}`, `الجديدة آخر 7 أيام: ${newN}`, `المنجزة هذا الشهر (تقريبي): ${doneN}`,
    "الجارية حسب المرحلة:", ...byStage.sort((a, b) => b._count - a._count).map((s) => `• ${stages.find((x) => x.id === s.stageId)?.name ?? "—"}: ${s._count}`),
  ].join("\n");
}

async function searchTx(user: CurrentUser, i: { query?: string; status?: (typeof TX_STATUS)[number]; mine?: boolean; limit?: number }) {
  const q = i.query?.trim().slice(0, 100) || undefined;
  const ar = q ? await arLookup(q, TX_AR_TABLES) : {};
  const limits = i.status === "stuck" ? await db.stage.findMany({ select: { id: true, maxDays: true } }) : [];
  const where = { AND: [txListWhere(user, { q, status: i.status ?? "open", assignee: i.mine ? "me" : undefined }, ar, limits), { confidential: false }] };
  const take = i.limit ?? 10;
  const [total, rows] = await Promise.all([
    db.transaction.count({ where }),
    db.transaction.findMany({ where, select: TX_SELECT, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { number: "desc" }], take }),
  ]);
  if (!total) return "لا توجد معاملات مطابقة.";
  return `عدد النتائج: ${total}${total > take ? ` (أول ${take})` : ""}\n${rows.map(txLine).join("\n")}`;
}

async function getTx(user: CurrentUser, i: { number: string }) {
  const w = txRefWhere(String(i.number));
  if (!w) return "رقم معاملة غير صحيح.";
  const t = await db.transaction.findFirst({ where: w, select: { id: true, number: true } });
  const n = t?.number ?? 0;
  const tx = t ? await loadFawziTx(t.id) : null;
  if (!tx || !canSeeTx(user, tx)) return `المعاملة ${txNumber(n)} غير موجودة أو ليست ضمن صلاحيات المستخدم.`;
  if (tx.confidential) return `المعاملة ${txNumber(n)} سرية ولا يطّلع عليها المساعد. الرابط: ${path(tx.id)}`;
  return `${txContext(tx)}\nالرابط: ${path(tx.id)}`;
}

async function searchClients(user: CurrentUser, i: { query: string }) {
  const q = i.query.trim().slice(0, 100);
  if (!q) return "اكتب اسماً للبحث.";
  const ar = await arLookup(q, ["Client", "Company"]);
  const n = Number(q.replace(/\D/g, ""));
  const rows = await db.client.findMany({
    where: { archivedAt: null, OR: [
      { name: { contains: q, mode: "insensitive" } },
      { companies: { some: { OR: [{ name: { contains: q, mode: "insensitive" } }, { crNumber: { contains: q } }] } } },
      ...arIn(ar, "Client"), ...arIn(ar, "Company", "id").map((c) => ({ companies: { some: c } })),
      ...(n && /^(cl-?)?\d+$/i.test(q) ? [{ number: n }] : []),
    ] },
    take: 8, orderBy: { name: "asc" },
    select: {
      id: true, number: true, name: true, status: true, vip: true, city: true, alertNote: true,
      accountManager: { select: { name: true } },
      companies: { select: { id: true, name: true, crNumber: true, crExpiry: true, city: true, _count: { select: { transactions: { where: { stage: { kind: "OPEN" } } } } } } },
    },
  });
  if (!rows.length) return "لا يوجد عميل مطابق.";
  return rows.map((c) => [
    `• ${clientCode(c.number)} — ${c.name}${c.vip ? " (عميل مميز)" : ""}${c.status !== "ACTIVE" ? ` [${CLIENT_STATUS_LABELS[c.status]}]` : ""}${c.city ? ` — ${c.city}` : ""}`,
    `  المسؤول عن العميل: ${c.accountManager?.name ?? "غير محدد"} | الملف: /clients/directory/${c.id}`,
    c.alertNote ? `  تنبيه مثبت: ${c.alertNote}` : "",
    ...c.companies.map((co) => `  - منشأة: ${co.name}${co.crNumber ? ` | سجل ${co.crNumber}` : ""}${co.crExpiry ? ` | ينتهي السجل ${formatDate(co.crExpiry)}${co.crExpiry < new Date() ? " (منتهٍ)" : ""}` : ""} | معاملات جارية: ${co._count.transactions} | /clients/companies/${co.id}`),
  ].filter(Boolean).join("\n")).join("\n");
}

async function leavesOn(i: { date?: string }) {
  const day = i.date && /^\d{4}-\d{2}-\d{2}$/.test(i.date) ? parseDateKey(i.date) : riyadhToday();
  const next = new Date(day.getTime() + 7 * DAY_MS);
  const sel = { kind: true, type: true, startDate: true, endDate: true, startTime: true, endTime: true, employee: { select: { fullName: true } } } as const;
  const [on, soon] = await Promise.all([
    db.leaveRequest.findMany({ where: { status: "APPROVED", startDate: { lte: day }, endDate: { gte: day } }, select: sel, orderBy: { startDate: "asc" } }),
    db.leaveRequest.findMany({ where: { status: "APPROVED", kind: "LEAVE", startDate: { gt: day, lte: next } }, select: sel, orderBy: { startDate: "asc" }, take: 20 }),
  ]);
  const line = (l: (typeof on)[number]) => l.kind === "PERMISSION"
    ? `• ${l.employee.fullName} — استئذان ${l.startTime ?? ""}${l.endTime ? `–${l.endTime}` : ""}`
    : `• ${l.employee.fullName} — ${l.type ? LEAVE_TYPE_LABELS[l.type] : "إجازة"} من ${formatDate(l.startDate)} إلى ${formatDate(l.endDate)}`;
  return [
    `في ${formatDate(day)}:`, ...(on.length ? on.map(line) : ["• لا أحد في إجازة أو استئذان معتمد"]),
    "تبدأ خلال 7 أيام بعده:", ...(soon.length ? soon.map(line) : ["• لا يوجد"]), "الرابط: /employees/leaves",
  ].join("\n");
}

const SCHEMAS = {
  my_day: z.object({}).passthrough(),
  transactions_overview: z.object({}).passthrough(),
  search_transactions: z.object({ query: z.string().max(200).optional(), status: z.enum(TX_STATUS).optional(), mine: z.boolean().optional(), limit: z.number().int().min(1).max(25).optional() }),
  get_transaction: z.object({ number: z.union([z.string(), z.number()]).transform(String) }),
  search_clients: z.object({ query: z.string().max(200) }),
  leaves_on_date: z.object({ date: z.string().max(20).optional() }),
  accounts_overview: z.object({ client: z.string().max(200).optional() }),
  service_guide: z.object({ service: z.string().min(2).max(120) }),
};

// دليل الخدمة: بيانات مرجعية عامة فقط (بلا أسماء عملاء أو مبالغ)
async function serviceGuide({ service }: { service: string }) {
  const { arNormalize } = await import("@/lib/ar-search");
  const { DOC_TYPE_LABELS } = await import("@/lib/documents");
  const { servicePath } = await import("@/lib/tx-path");
  const words = arNormalize(service).split(/\s+/).filter((w) => w.length > 1);
  const all = await db.serviceType.findMany({ where: { active: true }, select: { id: true, name: true, govEntity: { select: { name: true } } } });
  const scored = all
    .map((x) => { const h = arNormalize(`${x.name} ${x.govEntity?.name ?? ""}`); return { x, n: words.filter((w) => h.includes(w)).length }; })
    .filter((r) => r.n > 0).sort((a, b) => b.n - a.n);
  if (!scored.length) return "لم أجد خدمة بهذا الاسم في مكتبة الإجراءات. الرابط: /requests/library";
  const best = scored.filter((r) => r.n === scored[0].n).slice(0, 3);
  if (best.length > 1) return `أكثر من خدمة مطابقة، حدّد أيها:\n${best.map((r) => `• ${r.x.name} — ${r.x.govEntity?.name ?? "خدمة عامة"}`).join("\n")}`;
  const s = await db.serviceType.findUniqueOrThrow({
    where: { id: best[0].x.id },
    select: {
      id: true, name: true, slaDays: true, steps: true, stepDetails: true, requiredDocs: true, guide: true, officialUrl: true, guideUpdatedAt: true,
      govEntity: { select: { name: true } },
      guideChanges: { orderBy: { createdAt: "desc" }, take: 3, select: { note: true, createdAt: true, effectiveOn: true } },
    },
  });
  const notes = await db.txGovNote.groupBy({ by: ["reason"], where: { createdAt: { gte: new Date(Date.now() - 365 * DAY_MS) }, transaction: { serviceTypeId: s.id, confidential: false } }, _count: true, orderBy: { _count: { reason: "desc" } }, take: 5 });
  return [
    `الخدمة: ${s.name} — ${s.govEntity?.name ?? "خدمة عامة"}${s.guideUpdatedAt ? ` (آخر تحديث للدليل ${formatDate(s.guideUpdatedAt)})` : ""}`,
    `المدة المعيارية: ${s.slaDays ? `${s.slaDays} يوم` : "غير محددة"}`,
    `الشروط والملاحظات: ${s.guide ?? "لم يُكتب الدليل بعد"}`,
    `المستندات المطلوبة: ${s.requiredDocs.map((d) => DOC_TYPE_LABELS[d]).join("، ") || "غير محددة"}`,
    ...(s.steps.length ? ["خطوات العمل:", ...servicePath(s).map((p, i) => `${i + 1}. ${p.t}${p.d ? ` — ${p.d}` : ""}`)] : ["خطوات العمل: غير محددة"]),
    ...(s.guideChanges.length ? ["آخر تغييرات الجهة:", ...s.guideChanges.map((c) => `• ${formatDate(c.createdAt)}: ${c.note}${c.effectiveOn ? ` (يسري من ${formatDate(c.effectiveOn)})` : ""}`)] : []),
    ...(notes.length ? ["أكثر ملاحظات الجهة تكراراً (آخر 12 شهراً):", ...notes.map((n) => `• ${n.reason} (${n._count})`)] : []),
    s.officialUrl ? `صفحة الخدمة لدى الجهة: ${s.officialUrl}` : "",
    `الرابط: /requests/library/${s.id}`,
  ].filter(Boolean).join("\n");
}

// الحسابات: مبالغ مجمّعة وفواتير مفتوحة فقط (بلا بيانات بنكية أو هواتف)
async function accountsOverview({ client }: { client?: string }) {
  const { balanceOf, invoiceNumber } = await import("@/lib/invoices");
  const { readyToBillWhere } = await import("@/lib/invoice-data");
  const { formatSAR } = await import("@/lib/format");
  const today = riyadhToday();
  const who = client?.trim() ? { OR: [{ client: { name: { contains: client.trim(), mode: "insensitive" as const } } }, { company: { name: { contains: client.trim(), mode: "insensitive" as const } } }] } : {};
  const mStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)), yStart = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
  const [open, paidM, revM, revY, ready] = await Promise.all([
    db.invoice.findMany({ where: { kind: "INVOICE", status: "ISSUED", ...who }, select: { id: true, kind: true, number: true, total: true, paid: true, credited: true, debited: true, dueDate: true, issueDate: true, client: { select: { name: true } } }, orderBy: { dueDate: "asc" } }),
    db.invoicePayment.aggregate({ where: { paidOn: { gte: mStart }, invoice: who }, _sum: { amount: true } }),
    db.invoice.findMany({ where: { status: "ISSUED", issueDate: { gte: mStart }, ...who }, select: { kind: true, subtotal: true } }),
    db.invoice.findMany({ where: { status: "ISSUED", issueDate: { gte: yStart }, ...who }, select: { kind: true, subtotal: true } }),
    db.transaction.count({ where: readyToBillWhere() }),
  ]);
  const net = (l: { kind: string; subtotal: unknown }[]) => l.reduce((s, i) => s + (i.kind === "CREDIT_NOTE" ? -1 : 1) * Number(i.subtotal), 0);
  const unpaid = open.filter((i) => balanceOf(i) > 0);
  const late = unpaid.filter((i) => i.dueDate && i.dueDate < today);
  const L = [
    client ? `النطاق: ${client}` : "النطاق: كل العملاء",
    `المستحقات غير المحصلة: ${formatSAR(unpaid.reduce((s, i) => s + balanceOf(i), 0))} في ${unpaid.length} فاتورة`,
    `متأخرة السداد: ${late.length} فاتورة بقيمة ${formatSAR(late.reduce((s, i) => s + balanceOf(i), 0))}`,
    ...late.slice(0, 10).map((i) => `• ${invoiceNumber(i.kind, i.number)} — ${i.client.name} — المتبقي ${formatSAR(balanceOf(i))} — متأخرة ${Math.floor((today.getTime() - i.dueDate!.getTime()) / DAY_MS)} يوم — /accounts/invoices/${i.id}`),
    `المحصّل هذا الشهر: ${formatSAR(paidM._sum.amount ?? 0)}`,
    `الإيرادات قبل الضريبة: هذا الشهر ${formatSAR(net(revM))}، ومنذ بداية السنة ${formatSAR(net(revY))}`,
    client ? "" : `معاملات منجزة لم تُفوتر: ${ready} (/accounts/invoices?status=ready)`,
  ];
  if (!client) {
    const { collectionBoard } = await import("@/lib/collections");
    const board = await collectionBoard(today);
    const st = (k: string) => board.filter((r) => r.promise?.state === k).length;
    L.push(`متابعة التحصيل: وعود سداد اليوم ${st("TODAY")}، وعود لم تُوفَ ${st("BROKEN")}، اعتراضات قائمة ${board.filter((r) => r.disputed).length} (/accounts/collections)`);
    const bank = await db.bankLine.aggregate({ where: { status: "OPEN" }, _count: true, _sum: { amount: true } });
    if (bank._count) L.push(`إيداعات بنكية لم تُطابق مع فواتير: ${bank._count} بمبلغ ${formatSAR(Number(bank._sum.amount ?? 0))} (/accounts/bank)`);
  }
  return L.filter(Boolean).join("\n");
}

/** تنفيذ أداة طلبها فوزي — يعيد نصاً، ويتحقق من الصلاحية مرة أخرى (لا يثق باختيار النموذج) */
export async function runTool(user: CurrentUser, name: string, input: unknown): Promise<{ text: string; error?: boolean }> {
  const d = DEFS[name];
  if (!d || (d.section && !can(user, d.section, "VIEW"))) return { text: "هذه الأداة غير متاحة لهذا المستخدم.", error: true };
  const parsed = SCHEMAS[name as keyof typeof SCHEMAS].safeParse(input ?? {});
  if (!parsed.success) return { text: "مدخلات الأداة غير صحيحة.", error: true };
  const i = parsed.data as never;
  try {
    switch (name) {
      case "my_day": return { text: cut(await myDay(user)) };
      case "transactions_overview": return { text: cut(await overview(user)) };
      case "search_transactions": return { text: cut(await searchTx(user, i)) };
      case "get_transaction": return { text: cut(await getTx(user, i)) };
      case "search_clients": return { text: cut(await searchClients(user, i)) };
      case "leaves_on_date": return { text: cut(await leavesOn(i)) };
      case "accounts_overview": return { text: cut(await accountsOverview(i)) };
      case "service_guide": return { text: cut(await serviceGuide(i)) };
    }
  } catch (e) {
    console.error("[fawzi-tool]", name, e);
    return { text: "تعذّر جلب البيانات الآن.", error: true };
  }
  return { text: "أداة غير معروفة.", error: true };
}
