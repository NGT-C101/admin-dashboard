import "server-only";
// فرص البيع التلقائية: تُستنتج من بيانات العملاء (انتهاءات، نطاقات، عقود، خمول) — بلا تخزين،
// وتختفي الفرصة إن فُتحت لها صفقة (opportunityKey) أو تجاهلها أحد حتى تاريخ معيّن
import { db } from "./db";
import type { OppKind } from "./opportunity-kinds";
import { DAY_MS, dateKey, riyadhToday } from "./time";

export type Opportunity = {
  key: string; kind: OppKind; priority: 1 | 2 | 3; // 1 = عاجلة
  clientId: string; clientName: string; managerId: string | null;
  companyId?: string; companyName?: string;
  title: string; detail: string; due?: Date; services: string[]; complianceId?: string;
};

const OPEN = { stage: { kind: "OPEN" as const } };

export async function getOpportunities(scope: { clientId?: string; managerId?: string } = {}) {
  const today = riyadhToday();
  const in60 = new Date(today.getTime() + 61 * DAY_MS);
  const live = { archivedAt: null, ...(scope.clientId ? { id: scope.clientId } : {}), ...(scope.managerId ? { accountManagerId: scope.managerId } : {}) };
  const viaCo = { client: live };
  const cl = { select: { id: true, name: true, accountManagerId: true } };

  const [crs, workers, compliance, endingContracts, activeClients, leads, dormantCands, nitaqat] = await Promise.all([
    db.company.findMany({
      where: { ...viaCo, crExpiry: { lte: in60, gte: new Date(today.getTime() - 180 * DAY_MS) }, transactions: { none: { ...OPEN, title: { contains: "السجل" } } } },
      select: { id: true, name: true, crExpiry: true, client: cl },
    }),
    db.companyWorker.findMany({
      where: {
        status: { in: ["ACTIVE", "VACATION"] }, company: viaCo, transactions: { none: OPEN },
        OR: [{ iqamaExpiry: { lte: in60 } }, { workPermitExpiry: { lte: in60 } }, { insuranceExpiry: { lte: in60 } }],
      },
      select: { companyId: true, iqamaExpiry: true, workPermitExpiry: true, insuranceExpiry: true, company: { select: { name: true, client: cl } } },
    }),
    db.companyCompliance.findMany({
      where: { notApplicable: false, expiryDate: { lte: in60 }, company: viaCo, transactions: { none: OPEN } },
      select: { id: true, title: true, expiryDate: true, companyId: true, company: { select: { name: true, client: cl } } },
    }),
    db.contract.findMany({
      where: { client: live, cancelledAt: null, autoRenew: false, endDate: { gte: new Date(today.getTime() - 30 * DAY_MS), lte: new Date(today.getTime() + 46 * DAY_MS) } },
      select: { id: true, title: true, endDate: true, client: cl },
    }),
    // عملاء نشطون تعاملوا معنا خلال سنة وليس لديهم عقد سارٍ
    db.client.findMany({
      where: {
        ...live, status: "ACTIVE",
        contracts: { none: { cancelledAt: null, OR: [{ endDate: null }, { endDate: { gte: today } }] } },
        companies: { some: { transactions: { some: { createdAt: { gte: new Date(today.getTime() - 365 * DAY_MS) } } } } },
      },
      select: { id: true, name: true, accountManagerId: true, companies: { select: { _count: { select: { transactions: { where: { createdAt: { gte: new Date(today.getTime() - 365 * DAY_MS) } } } } } } } },
    }),
    db.client.findMany({ where: { ...live, status: "LEAD", deals: { none: {} } }, select: { id: true, name: true, accountManagerId: true, createdAt: true } }),
    // عملاء بلا معاملة منذ 6 أشهر وكان لهم تعامل سابق
    db.client.findMany({
      where: {
        ...live, status: "ACTIVE",
        companies: { some: { transactions: { some: {} } }, none: { transactions: { some: { createdAt: { gte: new Date(today.getTime() - 180 * DAY_MS) } } } } },
      },
      select: { id: true, name: true, accountManagerId: true, companies: { select: { transactions: { select: { createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 } } } },
    }),
    db.company.findMany({ where: { ...viaCo, nitaqat: { in: ["أحمر", "أصفر"] } }, select: { id: true, name: true, nitaqat: true, client: cl } }),
  ]);

  const out: Opportunity[] = [];
  const base = (c: { id: string; name: string; accountManagerId: string | null }) => ({ clientId: c.id, clientName: c.name, managerId: c.accountManagerId });
  const left = (d: Date) => Math.round((d.getTime() - today.getTime()) / DAY_MS);
  const when = (d: Date) => { const n = left(d); return n < 0 ? `انتهى منذ ${-n} يوماً` : n === 0 ? "ينتهي اليوم" : `ينتهي خلال ${n} يوماً`; };
  const pr = (d: Date): 1 | 2 | 3 => (left(d) <= 15 ? 1 : left(d) <= 45 ? 2 : 3);

  for (const c of crs) out.push({
    ...base(c.client), key: `cr:${c.id}:${dateKey(c.crExpiry!)}`, kind: "cr", priority: pr(c.crExpiry!), due: c.crExpiry!,
    companyId: c.id, companyName: c.name, title: `تجديد السجل التجاري — ${c.name}`, detail: when(c.crExpiry!), services: ["تجديد السجل", "السجل التجاري"],
  });
  // العمالة: فرصة واحدة لكل شركة في كل شهر
  const byCo = new Map<string, { name: string; client: (typeof workers)[number]["company"]["client"]; n: number; first: Date }>();
  for (const w of workers) {
    const d = [w.iqamaExpiry, w.workPermitExpiry, w.insuranceExpiry].filter((x): x is Date => !!x && x <= in60).sort((a, b) => +a - +b)[0];
    if (!d) continue;
    const g = byCo.get(w.companyId) ?? { name: w.company.name, client: w.company.client, n: 0, first: d };
    g.n++; if (d < g.first) g.first = d;
    byCo.set(w.companyId, g);
  }
  for (const [id, g] of byCo) out.push({
    ...base(g.client), key: `workers:${id}:${dateKey(today).slice(0, 7)}`, kind: "workers", priority: pr(g.first), due: g.first,
    companyId: id, companyName: g.name, title: `تجديد وثائق ${g.n === 1 ? "عامل واحد" : g.n === 2 ? "عاملَين" : `${g.n} عمال`} — ${g.name}`,
    detail: `أقربها ${when(g.first)} ولا توجد معاملة جارية`, services: ["تجديد الإقامة", "رخص العمل"],
  });
  for (const x of compliance) out.push({
    ...base(x.company.client), key: `cmp:${x.id}:${dateKey(x.expiryDate!)}`, kind: "compliance", priority: pr(x.expiryDate!), due: x.expiryDate!,
    companyId: x.companyId, companyName: x.company.name, complianceId: x.id, title: `${x.title} — ${x.company.name}`, detail: when(x.expiryDate!), services: [x.title.replace(/^(شهادة|ترخيص|رخصة|اشتراك)\s+/, "")],
  });
  for (const k of endingContracts) out.push({
    ...base(k.client), key: `contract-end:${k.id}`, kind: "contract-end", priority: pr(k.endDate!), due: k.endDate!,
    title: `تجديد العقد «${k.title}»`, detail: `${when(k.endDate!)} وليس عليه تجديد تلقائي`, services: [],
  });
  for (const c of activeClients) {
    const n = c.companies.reduce((s, co) => s + co._count.transactions, 0);
    if (n < 3) continue; // عميل متكرر فقط
    out.push({ ...base(c), key: `no-contract:${c.id}:${today.getFullYear()}`, kind: "no-contract", priority: n >= 8 ? 2 : 3, title: `عرض عقد خدمات سنوي — ${c.name}`, detail: `${n} معاملات خلال آخر سنة دون عقد سارٍ`, services: [] });
  }
  for (const co of nitaqat) out.push({
    ...base(co.client), key: `nitaqat:${co.id}:${co.nitaqat}`, kind: "nitaqat", priority: co.nitaqat === "أحمر" ? 1 : 2,
    companyId: co.id, companyName: co.name, title: `تحسين نطاق ${co.name}`, detail: `المنشأة في النطاق ${co.nitaqat} — فرصة لخدمات التوطين والاستشارات`, services: ["السعودة", "التوطين", "نطاقات"],
  });
  for (const c of dormantCands) {
    const last = c.companies.flatMap((x) => x.transactions.map((t) => t.createdAt)).sort((a, b) => +b - +a)[0];
    if (!last) continue;
    out.push({ ...base(c), key: `dormant:${c.id}:${dateKey(last)}`, kind: "dormant", priority: 3, title: `إعادة تنشيط ${c.name}`, detail: `آخر معاملة قبل ${Math.round((today.getTime() - last.getTime()) / DAY_MS)} يوماً`, services: [] });
  }
  for (const c of leads) out.push({
    ...base(c), key: `lead:${c.id}`, kind: "lead", priority: 2, title: `متابعة العميل المحتمل ${c.name}`,
    detail: `مسجّل منذ ${Math.max(0, Math.round((today.getTime() - c.createdAt.getTime()) / DAY_MS))} يوماً ولا توجد صفقة له`, services: [],
  });

  // استبعاد ما فُتحت له صفقة أو جرى تجاهله
  const keys = out.map((o) => o.key);
  const [taken, dismissed] = await Promise.all([
    db.deal.findMany({ where: { opportunityKey: { in: keys } }, select: { opportunityKey: true } }),
    db.opportunityDismissal.findMany({ where: { key: { in: keys }, until: { gt: new Date() } }, select: { key: true } }),
  ]);
  const skip = new Set([...taken.map((d) => d.opportunityKey!), ...dismissed.map((d) => d.key)]);
  return out.filter((o) => !skip.has(o.key)).sort((a, b) => a.priority - b.priority || (a.due?.getTime() ?? Infinity) - (b.due?.getTime() ?? Infinity));
}
