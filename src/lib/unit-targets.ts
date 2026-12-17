// مستهدفات الإدارات الشهرية: المحقّق مقابل المستهدف لكل إدارة (OrgUnit) حسب الخدمات المنسوبة لها
import "server-only";
import type { UnitMetric } from "@prisma/client";
import { db } from "./db";
import { DAY_MS, monthBounds, riyadhToday } from "./time";

export const METRICS: UnitMetric[] = ["TX_OPENED", "TX_DONE", "REVENUE"];
export const METRIC_LABELS: Record<UnitMetric, string> = { TX_OPENED: "معاملات جديدة", TX_DONE: "معاملات مكتملة", REVENUE: "الإيرادات (قبل الضريبة)" };
export const METRIC_SHORT: Record<UnitMetric, string> = { TX_OPENED: "جديدة", TX_DONE: "مكتملة", REVENUE: "الإيرادات" };

const n = (v: unknown) => Number(v ?? 0);
type Vals = Record<UnitMetric, number>;
const zero = (): Vals => ({ TX_OPENED: 0, TX_DONE: 0, REVENUE: 0 });

/** المحقّق لكل إدارة في الشهر */
export async function unitActuals(month: string) {
  const { start, end } = monthBounds(month);
  const [opened, done, items] = await Promise.all([
    db.transaction.findMany({ where: { createdAt: { gte: start, lt: end }, serviceType: { orgUnitId: { not: null } } }, select: { serviceType: { select: { orgUnitId: true } } } }),
    db.transaction.findMany({ where: { stage: { kind: "DONE" }, stageChangedAt: { gte: start, lt: end }, serviceType: { orgUnitId: { not: null } } }, select: { serviceType: { select: { orgUnitId: true } } } }),
    db.invoiceItem.findMany({
      where: { invoice: { status: "ISSUED", kind: { in: ["INVOICE", "CREDIT_NOTE", "DEBIT_NOTE"] }, issueDate: { gte: start, lt: end } } },
      select: { lineTotal: true, serviceType: { select: { orgUnitId: true } }, invoice: { select: { kind: true, transaction: { select: { serviceType: { select: { orgUnitId: true } } } } } } },
    }),
  ]);
  const map = new Map<string, Vals>();
  const at = (id: string | null | undefined) => {
    if (!id) return null;
    let v = map.get(id);
    if (!v) { v = zero(); map.set(id, v); }
    return v;
  };
  for (const t of opened) { const v = at(t.serviceType?.orgUnitId); if (v) v.TX_OPENED++; }
  for (const t of done) { const v = at(t.serviceType?.orgUnitId); if (v) v.TX_DONE++; }
  for (const i of items) {
    const v = at(i.serviceType?.orgUnitId ?? i.invoice.transaction?.serviceType?.orgUnitId);
    if (v) v.REVENUE += (i.invoice.kind === "CREDIT_NOTE" ? -1 : 1) * n(i.lineTotal);
  }
  for (const v of map.values()) v.REVENUE = Math.round(v.REVENUE * 100) / 100;
  return map;
}

/** نسبة ما مضى من الشهر (1 للأشهر الماضية، 0 للقادمة) — لقياس الوتيرة */
export function monthElapsed(month: string, now = new Date()) {
  const { start, end } = monthBounds(month);
  const today = riyadhToday(now).getTime() + DAY_MS; // اليوم محسوب كاملاً
  if (today >= end.getTime()) return 1;
  if (today <= start.getTime()) return 0;
  return (today - start.getTime()) / (end.getTime() - start.getTime());
}

export type TargetState = "done" | "track" | "behind" | "none";
export const STATE_LABELS: Record<TargetState, string> = { done: "تحقق", track: "على المسار", behind: "متأخر", none: "بلا مستهدف" };

export function targetState(actual: number, target: number | null, elapsed: number): TargetState {
  if (!target || target <= 0) return "none";
  if (actual >= target) return "done";
  return actual >= target * elapsed * 0.9 ? "track" : "behind";
}

export async function unitTargetsData(month: string) {
  const [units, targets, actuals] = await Promise.all([
    db.orgUnit.findMany({
      select: { id: true, name: true, section: { select: { id: true, name: true } }, manager: { select: { fullName: true } } },
      orderBy: [{ section: { order: "asc" } }, { order: "asc" }],
    }),
    db.unitTarget.findMany({ where: { month }, select: { unitId: true, metric: true, target: true } }),
    unitActuals(month),
  ]);
  const elapsed = monthElapsed(month);
  const tmap = new Map(targets.map((t) => [`${t.unitId}:${t.metric}`, n(t.target)]));
  const rows = units.map((u) => {
    const a = actuals.get(u.id) ?? zero();
    const metrics = METRICS.map((m) => {
      const target = tmap.get(`${u.id}:${m}`) ?? null;
      return { metric: m, actual: a[m], target, pct: target ? Math.round((a[m] / target) * 100) : null, state: targetState(a[m], target, elapsed) };
    });
    return { ...u, metrics };
  });
  const all = rows.flatMap((r) => r.metrics).filter((m) => m.target);
  return {
    rows, elapsed,
    summary: { total: all.length, done: all.filter((m) => m.state === "done").length, track: all.filter((m) => m.state === "track").length, behind: all.filter((m) => m.state === "behind").length },
  };
}
