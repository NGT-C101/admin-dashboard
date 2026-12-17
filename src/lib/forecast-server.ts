// توقع الإيرادات لـ12 شهراً قادماً (قبل الضريبة) من بيانات المنصة — تقدير لمساعدة القرار وليس قيداً محاسبياً
import "server-only";
import { db } from "./db";
import { STAGE_PROBABILITY, OPEN_STAGES, DEAL_STAGE_LABELS } from "./deals";
import {
  FORECAST_MONTHS, PART_ORDER, addMonthKey, contractPeriodIn, dealMonth, monthKey, monthsFrom, parseSettings,
  recencyAverage, renewalMonths, renewalRateFrom, scenarios, seasonFactor, DEFAULT_RENEWAL_RATE,
  type ForecastSettings, type MonthParts, type PartKey,
} from "./forecast";
import { monthElapsed } from "./unit-targets";
import { DAY_MS, monthBounds } from "./time";

const META = "revenue-forecast";
const n = (v: unknown) => Number(v ?? 0);
const r2 = (v: number) => Math.round(v * 100) / 100;

export async function getForecastSettings(): Promise<ForecastSettings> {
  const row = await db.appMeta.findUnique({ where: { key: META } });
  return parseSettings(row?.value);
}
export async function saveForecastSettings(s: ForecastSettings) {
  const value = JSON.stringify(s);
  await db.appMeta.upsert({ where: { key: META }, update: { value }, create: { key: META, value } });
}

/** الإيراد الفعلي لكل شهر: الإجمالي، والتعاقدي، وغير التعاقدي (دون ما جاء من صفقات مكسوبة) */
async function revenueHistory(from: string, to: string) {
  const start = monthBounds(from).start, end = monthBounds(to).end;
  const [inv, dealTx] = await Promise.all([
    db.invoice.findMany({
      where: { status: "ISSUED", issueDate: { gte: start, lt: end } },
      select: { kind: true, subtotal: true, issueDate: true, contractId: true, transactionId: true, original: { select: { contractId: true, transactionId: true } } },
    }),
    db.deal.findMany({ where: { transactionId: { not: null } }, select: { transactionId: true } }),
  ]);
  const fromDeal = new Set(dealTx.map((d) => d.transactionId!));
  const total = new Map<string, number>(), base = new Map<string, number>();
  for (const m of monthsFrom(from, monthsBetween(from, to) + 1)) { total.set(m, 0); base.set(m, 0); }
  for (const i of inv) {
    const m = monthKey(i.issueDate!);
    const v = (i.kind === "CREDIT_NOTE" ? -1 : 1) * n(i.subtotal);
    total.set(m, (total.get(m) ?? 0) + v);
    const contractId = i.contractId ?? i.original?.contractId;
    const txId = i.transactionId ?? i.original?.transactionId;
    if (!contractId && !(txId && fromDeal.has(txId))) base.set(m, (base.get(m) ?? 0) + v);
  }
  for (const map of [total, base]) for (const [k, v] of map) map.set(k, r2(v));
  return { total, base };
}
const monthsBetween = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5)) - Number(a.slice(5));

export type ForecastMonth = { m: string; parts: MonthParts; low: number; base: number; high: number; target: number | null; season: number };

export async function revenueForecast(today: Date, settings?: ForecastSettings) {
  const s = settings ?? (await getForecastSettings());
  const cur = monthKey(today);
  const months = monthsFrom(cur, FORECAST_MONTHS);
  const horizonEnd = monthBounds(months[months.length - 1]).end;
  const lastFull = addMonthKey(cur, -1);
  const yearAgo = new Date(today.getTime() - 365 * DAY_MS);

  const [hist, contracts, ending, endedPast, deals, closedDeals, targets] = await Promise.all([
    revenueHistory(addMonthKey(cur, -24), cur),
    db.contract.findMany({
      where: { type: { in: ["MONTHLY", "ANNUAL"] }, value: { gt: 0 }, companyId: { not: null }, cancelledAt: null, startDate: { lt: horizonEnd } },
      select: { id: true, title: true, type: true, value: true, startDate: true, endDate: true, autoRenew: true, client: { select: { id: true, name: true } }, invoices: { where: { status: "ISSUED" }, select: { period: true } } },
    }),
    // عقود تنتهي (أو انتهت حديثاً) دون تجديد تلقائي: مرشحة للتجديد
    db.contract.findMany({
      where: { type: { in: ["MONTHLY", "ANNUAL"] }, value: { gt: 0 }, cancelledAt: null, autoRenew: false, endDate: { gte: new Date(today.getTime() - 60 * DAY_MS), lt: horizonEnd } },
      select: { id: true, title: true, type: true, value: true, startDate: true, endDate: true, autoRenew: true, clientId: true, client: { select: { name: true } } },
    }),
    db.contract.findMany({
      where: { autoRenew: false, endDate: { gte: yearAgo, lt: today }, OR: [{ cancelledAt: null }, { cancelledAt: { gte: today } }] },
      select: { id: true, clientId: true, endDate: true },
    }),
    db.deal.findMany({
      where: { stage: { in: [...OPEN_STAGES] }, value: { gt: 0 } },
      select: { id: true, number: true, title: true, stage: true, value: true, expectedClose: true, client: { select: { name: true } }, owner: { select: { name: true } } },
    }),
    db.deal.groupBy({ by: ["stage"], where: { stage: { in: ["WON", "LOST"] }, closedAt: { gte: yearAgo } }, _count: true }),
    db.unitTarget.groupBy({ by: ["month"], where: { metric: "REVENUE", month: { gte: addMonthKey(cur, -6), lte: months[months.length - 1] } }, _sum: { target: true } }),
  ]);

  // نسبة التجديد التاريخية: عقد انتهى وتبعه عقد آخر للعميل نفسه خلال ±60 يوماً
  const clientIds = [...new Set([...endedPast.map((c) => c.clientId), ...ending.map((c) => c.clientId)])];
  const others = clientIds.length
    ? await db.contract.findMany({ where: { clientId: { in: clientIds }, cancelledAt: null }, select: { id: true, clientId: true, startDate: true } })
    : [];
  const followedBy = (c: { id: string; clientId: string; endDate: Date | null }) =>
    others.some((o) => o.clientId === c.clientId && o.id !== c.id && c.endDate && Math.abs(o.startDate.getTime() - c.endDate.getTime()) <= 60 * DAY_MS);
  const histRate = renewalRateFrom(endedPast.length, endedPast.filter(followedBy).length);
  const rate = s.renewalRate ?? histRate ?? DEFAULT_RENEWAL_RATE;
  const rateSource = s.renewalRate !== null ? "manual" : histRate !== null ? "history" : "default";

  const zero = (): MonthParts => ({ actual: 0, contracted: 0, renewals: 0, pipeline: 0, runRate: 0 });
  const parts = months.map(zero);
  const full = months.map(() => ({ renewals: 0, pipeline: 0 }));
  const at = (m: string) => months.indexOf(m);

  // 1) المحقق هذا الشهر
  parts[0].actual = hist.total.get(cur) ?? 0;

  // 2) المؤكد: كل فترة عقد سارٍ لم تُصدر فاتورتها
  const contractRows = new Map<string, { id: string; title: string; client: string; type: string; total: number }>();
  for (const c of contracts) {
    const issued = new Set(c.invoices.map((x) => x.period));
    for (const m of months) {
      const p = contractPeriodIn(c, m);
      if (!p || issued.has(p)) continue;
      parts[at(m)].contracted += n(c.value);
      const row = contractRows.get(c.id) ?? { id: c.id, title: c.title, client: c.client.name, type: c.type, total: 0 };
      row.total += n(c.value);
      contractRows.set(c.id, row);
    }
  }

  // 3) التجديدات المتوقعة: العقود المنتهية التي لم يتبعها عقد جديد بعد
  const renewalRows: { id: string; title: string; client: string; endDate: Date; value: number; expected: number }[] = [];
  for (const c of ending) {
    if (followedBy(c)) continue;
    const ms = renewalMonths({ ...c, endDate: c.endDate! }, months);
    if (!ms.length) continue;
    for (const m of ms) { parts[at(m)].renewals += n(c.value) * rate; full[at(m)].renewals += n(c.value); }
    renewalRows.push({ id: c.id, title: c.title, client: c.client.name, endDate: c.endDate!, value: r2(n(c.value) * ms.length), expected: r2(n(c.value) * ms.length * rate) });
  }

  // 4) الصفقات المرجّحة في شهر إغلاقها المتوقع
  const dealRows = deals.map((d) => {
    const m = dealMonth(d.expectedClose, d.stage, today);
    const p = STAGE_PROBABILITY[d.stage];
    return { id: d.id, number: d.number, title: d.title, client: d.client.name, owner: d.owner?.name ?? null, stage: DEAL_STAGE_LABELS[d.stage], prob: p, value: n(d.value), weighted: r2(n(d.value) * p), m, inRange: at(m) >= 0 };
  });
  for (const d of dealRows) if (d.inRange) { parts[at(d.m)].pipeline += d.weighted; full[at(d.m)].pipeline += d.value; }

  // 5) إيراد المعاملات المعتاد: متوسط مرجّح لآخر N أشهر كاملة × موسمية الشهر؛ الشهر الحالي بقدر ما تبقى منه
  const window = monthsFrom(addMonthKey(lastFull, -(s.runRateMonths - 1)), s.runRateMonths);
  const runRate = recencyAverage(window.map((m) => hist.base.get(m) ?? 0));
  const seasons = months.map((m) => (s.seasonality ? seasonFactor(hist.base, m, lastFull) : 1));
  const elapsed = monthElapsed(cur, today);
  months.forEach((_, k) => { parts[k].runRate = runRate * seasons[k] * (k === 0 ? 1 - elapsed : 1); });

  const tmap = new Map(targets.map((t) => [t.month, n(t._sum.target)]));
  const out: ForecastMonth[] = months.map((m, k) => {
    const p = Object.fromEntries(PART_ORDER.map((key) => [key, r2(parts[k][key])])) as MonthParts;
    return { m, parts: p, ...scenarios(p, full[k]), target: tmap.get(m) ?? null, season: seasons[k] };
  });

  const won = closedDeals.find((x) => x.stage === "WON")?._count ?? 0;
  const lost = closedDeals.find((x) => x.stage === "LOST")?._count ?? 0;
  const past = monthsFrom(addMonthKey(cur, -6), 6).map((m) => ({ m, actual: hist.total.get(m) ?? 0, target: tmap.get(m) ?? null }));

  return {
    months: out, past, settings: s,
    assumptions: {
      runRate, runRateWindow: window, renewalRate: rate, renewalRateSource: rateSource as "manual" | "history" | "default", histRenewalRate: histRate, endedSample: endedPast.length,
      winRate: won + lost ? Math.round((won / (won + lost)) * 100) : null, closedSample: won + lost, seasonality: s.seasonality, seasonActive: seasons.some((x) => x !== 1), elapsed,
    },
    details: {
      contracts: [...contractRows.values()].map((r) => ({ ...r, total: r2(r.total) })).sort((a, b) => b.total - a.total),
      renewals: renewalRows.sort((a, b) => a.endDate.getTime() - b.endDate.getTime()),
      deals: dealRows.sort((a, b) => b.weighted - a.weighted),
    },
  };
}
export type RevenueForecast = Awaited<ReturnType<typeof revenueForecast>>;

/** دقة التوقعات السابقة: أول لقطة لكل شهر مقابل الإيراد الفعلي */
export async function forecastAccuracy(today: Date) {
  const cur = monthKey(today);
  const months = monthsFrom(addMonthKey(cur, -6), 6);
  const [snaps, hist] = await Promise.all([
    db.revenueForecastSnapshot.findMany({ where: { month: { in: months } }, orderBy: { madeOn: "asc" } }),
    revenueHistory(months[0], months[months.length - 1]),
  ]);
  return months.map((m) => {
    const sn = snaps.find((x) => x.month === m);
    return { m, madeOn: sn?.madeOn ?? null, low: sn ? n(sn.low) : null, base: sn ? n(sn.base) : null, high: sn ? n(sn.high) : null, actual: hist.total.get(m) ?? 0 };
  });
}

/** حفظ لقطة التوقع للشهر الحالي والشهرين التاليين (مرة واحدة لكل يوم) */
export async function saveForecastSnapshot(today: Date, f?: RevenueForecast) {
  const fc = f ?? (await revenueForecast(today));
  for (const x of fc.months.slice(0, 3)) {
    const data = { low: x.low, base: x.base, high: x.high, parts: x.parts as Record<PartKey, number> };
    await db.revenueForecastSnapshot.upsert({ where: { month_madeOn: { month: x.m, madeOn: today } }, update: data, create: { month: x.m, madeOn: today, ...data } });
  }
  return fc;
}
