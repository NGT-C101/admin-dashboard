// بيانات أداء الخدمات من المعاملات الفعلية (آخر 12 شهراً): الحجم، الالتزام بالمدة، الإيراد والهامش، الموظفون، الخطوات
import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DAY_MS } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";
import { fingerprint, getHourlyRate } from "@/lib/tx-fingerprint";
import { doneDays } from "@/lib/tx-insights";
import { DEFAULT_TARGET_MARGIN, monthlyMoves, onTimePct, priceAdvice, quantile, stepActuals, suggestSla } from "@/lib/service-insights";

const MARGIN_KEY = "service-target-margin";
export async function getTargetMargin(): Promise<number> {
  const row = await db.appMeta.findUnique({ where: { key: MARGIN_KEY } });
  const n = Number(row?.value);
  return Number.isFinite(n) && n >= 0 && n <= 90 ? n : DEFAULT_TARGET_MARGIN;
}
export async function setTargetMargin(n: number) {
  const value = String(Math.round(n));
  await db.appMeta.upsert({ where: { key: MARGIN_KEY }, create: { key: MARGIN_KEY, value }, update: { value } });
}

const YEAR = 365 * DAY_MS;
const doneSelect = {
  id: true, fee: true, serviceTypeId: true, assigneeId: true, createdAt: true, stageChangedAt: true, pausedDays: true,
  externals: { select: { cost: true, status: true } }, payments: { select: { amount: true, payer: true, reimbursedAt: true } },
} as const;

async function minutesOf(ids: string[]) {
  if (!ids.length) return new Map<string, number>();
  const rows = await db.txTimeLog.groupBy({ by: ["transactionId"], where: { transactionId: { in: ids } }, _sum: { minutes: true } });
  return new Map(rows.map((r) => [r.transactionId, r._sum.minutes ?? 0]));
}

// ===== بطاقة خدمة واحدة =====
export async function serviceProfile(user: CurrentUser, s: { id: string; slaDays: number | null; stdFee: unknown }) {
  const vis = visibleTxWhere(user);
  const since = new Date(Date.now() - YEAR);
  const base = { AND: [vis, { serviceTypeId: s.id }] };
  const [created, done, cancelled, notesN, prices, rate, target] = await Promise.all([
    db.transaction.findMany({ where: { AND: [base, { createdAt: { gte: since } }] }, select: { createdAt: true, company: { select: { client: { select: { id: true, name: true } } } } } }),
    db.transaction.findMany({
      where: { AND: [base, { stage: { kind: "DONE" }, stageChangedAt: { gte: since } }] },
      select: { ...doneSelect, steps: { select: { order: true, title: true, days: true, doneAt: true } } },
    }),
    db.transaction.count({ where: { AND: [base, { stage: { kind: "CANCELLED" }, stageChangedAt: { gte: since } }] } }),
    db.txGovNote.count({ where: { createdAt: { gte: since }, transaction: base } }),
    db.clientPrice.aggregate({ where: { serviceTypeId: s.id }, _count: true, _min: { price: true }, _max: { price: true } }),
    getHourlyRate(), getTargetMargin(),
  ]);
  const mm = await minutesOf(done.map((t) => t.id));
  const fps = done.map((t) => ({ t, fp: fingerprint({ ...t, minutes: mm.get(t.id) ?? 0 }, rate), days: doneDays(t) }));
  const days = fps.map((x) => x.days);
  const revenue = fps.reduce((a, x) => a + x.fp.fee, 0);
  const cost = fps.reduce((a, x) => a + x.fp.costs, 0);
  const priced = fps.filter((x) => x.fp.fee > 0);
  const avgFee = priced.length ? priced.reduce((a, x) => a + x.fp.fee, 0) / priced.length : 0;
  const avgCost = priced.length ? priced.reduce((a, x) => a + x.fp.costs, 0) / priced.length : 0;
  const std = s.stdFee != null ? Number(s.stdFee) : null;

  // أكثر العملاء طلباً للخدمة
  const clients = new Map<string, { name: string; n: number }>();
  for (const t of created) { const c = t.company.client; const x = clients.get(c.id) ?? { name: c.name, n: 0 }; x.n++; clients.set(c.id, x); }

  // الموظفون: عدد المنجز، وسيط المدة، متوسط التقييم الداخلي على معاملات الخدمة
  const byUser = new Map<string, number[]>();
  for (const x of fps) if (x.t.assigneeId) byUser.set(x.t.assigneeId, [...(byUser.get(x.t.assigneeId) ?? []), x.days]);
  const uids = [...byUser.keys()];
  const [users, ratings] = uids.length ? await Promise.all([
    db.user.findMany({ where: { id: { in: uids } }, select: { id: true, name: true } }),
    db.txRating.groupBy({ by: ["userId"], where: { userId: { in: uids }, transactionId: { in: done.map((t) => t.id) } }, _avg: { score: true } }),
  ]) : [[], []];
  const rmap = new Map(ratings.map((r) => [r.userId, r._avg.score]));
  const staff = users.map((u) => {
    const v = (byUser.get(u.id) ?? []).sort((a, b) => a - b);
    return { id: u.id, name: u.name, n: v.length, median: Math.round(quantile(v, 0.5)), onTime: s.slaDays ? onTimePct(v, s.slaDays) : null, rating: rmap.get(u.id) ?? null };
  }).sort((a, b) => b.n - a.n).slice(0, 8);

  return {
    opened: created.length, done: done.length, cancelled,
    cancelRate: done.length + cancelled ? Math.round((cancelled / (done.length + cancelled)) * 100) : null,
    notesPer10: created.length ? Math.round((notesN / created.length) * 100) / 10 : null,
    onTime: s.slaDays ? onTimePct(days, s.slaDays) : null,
    sla: suggestSla(days, s.slaDays),
    monthly: monthlyMoves(created.map((t) => t.createdAt), done.map((t) => t.stageChangedAt), 12, new Date()),
    topClients: [...clients.values()].sort((a, b) => b.n - a.n).slice(0, 5),
    staff,
    steps: stepActuals(done),
    money: {
      revenue, cost, profit: revenue - cost, avgFee, avgCost, target, rate,
      advice: priceAdvice({ n: priced.length, avgFee, avgCost, target }),
      belowStd: std != null ? priced.filter((x) => x.fp.fee < std).length : 0,
      unpriced: fps.length - priced.length,
      special: { n: prices._count, min: prices._min.price != null ? Number(prices._min.price) : null, max: prices._max.price != null ? Number(prices._max.price) : null },
    },
  };
}

// ===== لوحة كل الخدمات =====
export async function servicesOverview(user: CurrentUser) {
  const vis = visibleTxWhere(user);
  const since = new Date(Date.now() - YEAR);
  const [services, created, done, rate, target] = await Promise.all([
    db.serviceType.findMany({ where: { active: true }, orderBy: { order: "asc" }, select: { id: true, name: true, slaDays: true, stdFee: true, govEntity: { select: { name: true } } } }),
    db.transaction.groupBy({ by: ["serviceTypeId"], where: { AND: [vis, { serviceTypeId: { not: null }, createdAt: { gte: since } }] }, _count: true }),
    db.transaction.findMany({ where: { AND: [vis, { serviceTypeId: { not: null }, stage: { kind: "DONE" }, stageChangedAt: { gte: since } }] }, select: doneSelect }),
    getHourlyRate(), getTargetMargin(),
  ]);
  const mm = await minutesOf(done.map((t) => t.id));
  const opened = new Map(created.map((c) => [c.serviceTypeId, c._count]));
  const groups = new Map<string, { days: number[]; fee: number; cost: number; priced: number; pricedFee: number; pricedCost: number }>();
  for (const t of done) {
    const fp = fingerprint({ ...t, minutes: mm.get(t.id) ?? 0 }, rate);
    const g = groups.get(t.serviceTypeId!) ?? { days: [], fee: 0, cost: 0, priced: 0, pricedFee: 0, pricedCost: 0 };
    g.days.push(doneDays(t)); g.fee += fp.fee; g.cost += fp.costs;
    if (fp.fee > 0) { g.priced++; g.pricedFee += fp.fee; g.pricedCost += fp.costs; }
    groups.set(t.serviceTypeId!, g);
  }
  const rows = services.map((s) => {
    const g = groups.get(s.id);
    const days = g?.days ?? [];
    return {
      id: s.id, name: s.name, entity: s.govEntity?.name ?? "خدمة عامة", slaDays: s.slaDays, stdFee: s.stdFee != null ? Number(s.stdFee) : null,
      opened: opened.get(s.id) ?? 0, done: days.length,
      median: days.length ? Math.round(quantile([...days].sort((a, b) => a - b), 0.5)) : null,
      onTime: s.slaDays ? onTimePct(days, s.slaDays) : null,
      sla: suggestSla(days, s.slaDays),
      revenue: g?.fee ?? 0, profit: (g?.fee ?? 0) - (g?.cost ?? 0),
      advice: priceAdvice({ n: g?.priced ?? 0, avgFee: g?.priced ? g.pricedFee / g.priced : 0, avgCost: g?.priced ? g.pricedCost / g.priced : 0, target }),
    };
  });
  return { rows, rate, target };
}
