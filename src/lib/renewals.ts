// خطة التجديدات: كل ما ينتهي لدى العملاء خلال الأشهر القادمة (أو انتهى حديثاً) في قائمة واحدة
import "server-only";
import type { Prisma } from "@prisma/client";
import { STANDARD } from "./compliance";
import { db } from "./db";
import { DOC_TYPE_LABELS } from "./documents";
import { DAY_MS, riyadhToday } from "./time";

export type RenewalKind = "cr" | "compliance" | "worker" | "contract" | "doc" | "branch";
export const RENEWAL_KIND_LABELS: Record<RenewalKind, string> = {
  cr: "سجل تجاري", compliance: "التزام نظامي", worker: "وثيقة عامل", contract: "عقد", doc: "مستند", branch: "فرع",
};
export const RENEWAL_KIND_STYLES: Record<RenewalKind, string> = {
  cr: "bg-sky-50 text-sky-700 ring-sky-200", compliance: "bg-violet-50 text-violet-700 ring-violet-200",
  worker: "bg-amber-50 text-amber-700 ring-amber-200", contract: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  doc: "bg-neutral-100 text-neutral-700 ring-neutral-200", branch: "bg-teal-50 text-teal-700 ring-teal-200",
};
export type RenewalItem = {
  key: string; kind: RenewalKind; title: string; due: Date;
  clientId: string; clientName: string; managerId: string | null; companyId: string | null; companyName: string | null;
  services: string[]; workerId?: string; complianceId?: string; contractId?: string; openTx: boolean;
};

const svcFor = (kind: string) => STANDARD.find((s) => s.kind === kind)?.services ?? [];

export async function renewalPlan(opts: { clientId?: string; managerId?: string; months?: number; pastDays?: number } = {}) {
  const today = riyadhToday();
  const range = { gte: new Date(today.getTime() - (opts.pastDays ?? 30) * DAY_MS), lt: new Date(today.getTime() + (opts.months ?? 12) * 30.5 * DAY_MS) };
  const client: Prisma.ClientWhereInput = { archivedAt: null, status: { not: "LEAD" }, ...(opts.clientId ? { id: opts.clientId } : {}), ...(opts.managerId ? { accountManagerId: opts.managerId } : {}) };
  const cSel = { select: { id: true, name: true, accountManagerId: true } } as const;
  const coSel = { select: { id: true, name: true, client: cSel } } as const;
  const open = { where: { stage: { kind: "OPEN" as const } }, select: { id: true }, take: 1 };
  const [cos, comp, workers, contracts, docs, branches] = await Promise.all([
    db.company.findMany({ where: { client, crExpiry: range }, select: { id: true, name: true, crExpiry: true, client: cSel, transactions: { where: { stage: { kind: "OPEN" }, title: { contains: "السجل" } }, select: { id: true }, take: 1 } } }),
    db.companyCompliance.findMany({ where: { notApplicable: false, expiryDate: range, company: { client } }, select: { id: true, kind: true, title: true, expiryDate: true, company: coSel, transactions: open } }),
    db.companyWorker.findMany({
      where: { status: { in: ["ACTIVE", "VACATION"] }, company: { client }, OR: [{ iqamaExpiry: range }, { workPermitExpiry: range }, { insuranceExpiry: range }] },
      select: { id: true, name: true, iqamaExpiry: true, workPermitExpiry: true, insuranceExpiry: true, company: coSel, transactions: open },
    }),
    db.contract.findMany({ where: { client, cancelledAt: null, autoRenew: false, endDate: range }, select: { id: true, title: true, endDate: true, client: cSel, company: { select: { id: true, name: true } }, renewalQuotes: { select: { id: true }, take: 1 } } }),
    db.document.findMany({
      where: { expiresAt: range, type: { notIn: ["CR", "CONTRACT", "CERTIFICATE", "LETTER", "PAYMENT_RECEIPT"] }, OR: [{ client }, { company: { client } }] },
      select: { id: true, type: true, title: true, expiresAt: true, client: cSel, company: coSel },
    }),
    db.companyBranch.findMany({ where: { company: { client }, OR: [{ crExpiry: range }, { licenseExpiry: range }] }, select: { id: true, name: true, crExpiry: true, licenseExpiry: true, company: coSel } }),
  ]);
  const out: RenewalItem[] = [];
  const base = (c: { id: string; name: string; accountManagerId: string | null }, co: { id: string; name: string } | null) =>
    ({ clientId: c.id, clientName: c.name, managerId: c.accountManagerId, companyId: co?.id ?? null, companyName: co?.name ?? null });
  for (const c of cos) out.push({ ...base(c.client, c), key: `cr:${c.id}`, kind: "cr", title: `تجديد السجل التجاري — ${c.name}`, due: c.crExpiry!, services: ["تجديد السجل", "السجل التجاري"], openTx: c.transactions.length > 0 });
  for (const x of comp) out.push({ ...base(x.company.client, x.company), key: `cmp:${x.id}`, kind: "compliance", title: `تجديد ${x.title} — ${x.company.name}`, due: x.expiryDate!, services: x.kind === "OTHER" ? [x.title] : svcFor(x.kind), complianceId: x.id, openTx: x.transactions.length > 0 });
  for (const w of workers) {
    for (const [d, label, svc] of [[w.iqamaExpiry, "الإقامة", ["تجديد الإقامة"]], [w.workPermitExpiry, "رخصة العمل", ["رخص العمل", "تجديد رخص"]], [w.insuranceExpiry, "التأمين الطبي", ["التأمين الطبي"]]] as const) {
      if (!d || d < range.gte || d >= range.lt) continue;
      out.push({ ...base(w.company.client, w.company), key: `w:${w.id}:${label}`, kind: "worker", title: `تجديد ${label} — ${w.name}`, due: d, services: [...svc], workerId: w.id, openTx: w.transactions.length > 0 });
    }
  }
  for (const k of contracts) out.push({ ...base(k.client, k.company), key: `ct:${k.id}`, kind: "contract", title: `تجديد العقد «${k.title}»`, due: k.endDate!, services: [], contractId: k.id, openTx: k.renewalQuotes.length > 0 });
  for (const d of docs) {
    const c = d.client ?? d.company?.client;
    if (!c) continue;
    out.push({ ...base(c, d.company), key: `doc:${d.id}`, kind: "doc", title: `تجديد ${DOC_TYPE_LABELS[d.type]}${d.title ? ` (${d.title})` : ""}${d.company ? ` — ${d.company.name}` : ""}`, due: d.expiresAt!, services: [DOC_TYPE_LABELS[d.type]], openTx: false });
  }
  for (const b of branches) {
    for (const [d, label, svc] of [[b.crExpiry, "السجل الفرعي", ["تجديد السجل", "السجل التجاري"]], [b.licenseExpiry, "رخصة بلدية الفرع", ["تجديد رخصة نشاط تجاري", "رخصة نشاط"]]] as const) {
      if (!d || d < range.gte || d >= range.lt) continue;
      out.push({ ...base(b.company.client, b.company), key: `br:${b.id}:${label}`, kind: "branch", title: `تجديد ${label} — ${b.name} (${b.company.name})`, due: d, services: [...svc], openTx: false });
    }
  }
  return out.sort((a, b) => a.due.getTime() - b.due.getTime());
}

// الخدمة المناسبة لكل مجموعة كلمات (مرة واحدة لكل مجموعة)
export async function serviceIdsFor(items: RenewalItem[]) {
  const { findServiceId } = await import("./client-ops");
  const m = new Map<string, string | null>();
  for (const i of items) { const k = i.services.join("|"); if (k && !m.has(k)) m.set(k, await findServiceId(i.services)); }
  return (i: RenewalItem) => m.get(i.services.join("|")) ?? null;
}

// ===================== تذكير العميل بالتجديدات عبر واتساب =====================
export const RENEWAL_REMIND_DAYS = 90; // البنود التي تنتهي خلال 90 يوماً (أو انتهت خلال آخر 90 يوماً)
export const RENEWAL_REMIND_PREFIX = "تذكير بالتجديدات عبر واتساب";

/** البنود التي تستحق التذكير: لم تُفتح لها معاملة أو عرض، وتنتهي قريباً أو انتهت */
export function remindable(items: RenewalItem[], now = new Date()) {
  const lim = now.getTime() + RENEWAL_REMIND_DAYS * DAY_MS;
  return items.filter((i) => !i.openTx && i.due.getTime() < lim);
}

/** نص رسالة واتساب الجاهزة (فصحى) — تُرسل من جوال الموظف، ولا تمر على أي خدمة خارجية */
export function renewalReminderText(d: { clientName: string; items: RenewalItem[]; sender: string; portal?: string | null; now?: Date }) {
  const now = d.now ?? new Date();
  const fmt = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const days = (x: Date) => Math.round((x.getTime() - riyadhToday(now).getTime()) / DAY_MS);
  const span = (n: number) => (n === 1 ? "يوم واحد" : n === 2 ? "يومين" : n <= 10 ? `${n} أيام` : `${n} يوماً`);
  const lines = d.items.slice(0, 15).map((i) => {
    const n = days(i.due);
    return `• ${i.title}: ${n < 0 ? `انتهى في ${fmt.format(i.due)}` : n === 0 ? "ينتهي اليوم" : `ينتهي في ${fmt.format(i.due)} (بعد ${span(n)})`}`;
  });
  const more = d.items.length > 15 ? `\n• وبنود أخرى (${d.items.length - 15}) نوضحها لكم عند التواصل.` : "";
  return [
    "السلام عليكم ورحمة الله وبركاته،",
    `السادة / ${d.clientName} المحترمين،`,
    "",
    "نود تذكيركم بمواعيد انتهاء الوثائق والتراخيص التالية لدى منشآتكم:",
    lines.join("\n") + more,
    "",
    "يسعدنا تولّي إجراءات التجديد نيابةً عنكم قبل موعد الانتهاء، تفادياً للغرامات وتوقف الخدمات الحكومية.",
    d.portal ? `للموافقة يكفي الرد على هذه الرسالة، أو طلب الخدمة من بوابتكم:\n${d.portal}` : "للموافقة يكفي الرد على هذه الرسالة، وسنتواصل معكم لإتمام الإجراءات.",
    "",
    "مع خالص التحية،",
    d.sender,
  ].join("\n");
}
