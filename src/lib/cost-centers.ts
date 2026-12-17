import "server-only";
// تقرير مراكز التكلفة: المصروفات المنسوبة (صافي الضريبة)، رواتب أعضاء الإدارة المرتبطة، ومشترياتها المستلمة،
// ثم توزيع المراكز المشتركة ومقارنة الموازنة
import { allocateShared, budgetUse, monthsIn } from "./cost-alloc";
import { db } from "./db";

const n = (v: unknown) => Number(v ?? 0);
const r2 = (v: number) => Math.round(v * 100) / 100;
const ym = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

export type CenterRow = {
  id: string; code: string; name: string; shared: boolean; active: boolean; orgUnit: string | null; members: number;
  expenses: number; salaries: number; purchases: number; direct: number; allocated: number; total: number;
  budget: number | null; pct: number | null; level: "none" | "ok" | "warn" | "over";
};

export async function centerReport(start: Date, end: Date) {
  const months: string[] = [];
  for (let d = new Date(start); d < end; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) months.push(ym(d));
  const [centers, exps, slips, purchases] = await Promise.all([
    db.costCenter.findMany({ orderBy: [{ shared: "asc" }, { code: "asc" }], include: { orgUnit: { select: { name: true, _count: { select: { members: true } } } } } }),
    db.expense.groupBy({ by: ["costCenterId"], where: { date: { gte: start, lt: end } }, _sum: { amount: true, vatAmount: true }, _count: true }),
    db.payslip.findMany({ where: { run: { month: { in: months }, status: { in: ["APPROVED", "PAID"] } } }, select: { gross: true, employee: { select: { orgUnitId: true } } } }),
    db.purchaseRequest.findMany({
      where: { status: "RECEIVED", receivedAt: { gte: start, lt: end } },
      select: { totalActual: true, bill: { select: { costCenterId: true, status: true } }, requestedBy: { select: { employee: { select: { orgUnitId: true } } } } },
    }),
  ]);
  const byUnit = new Map(centers.filter((c) => c.orgUnitId).map((c) => [c.orgUnitId!, c.id]));
  const acc = new Map<string, { expenses: number; salaries: number; purchases: number }>(centers.map((c) => [c.id, { expenses: 0, salaries: 0, purchases: 0 }]));
  const none = { expenses: 0, salaries: 0, purchases: 0, expenseCount: 0 };
  for (const e of exps) {
    const net = n(e._sum.amount) - n(e._sum.vatAmount);
    const a = e.costCenterId ? acc.get(e.costCenterId) : undefined;
    if (a) a.expenses += net; else { none.expenses += net; none.expenseCount += e._count; }
  }
  for (const s of slips) {
    const id = s.employee.orgUnitId ? byUnit.get(s.employee.orgUnitId) : undefined;
    if (id) acc.get(id)!.salaries += n(s.gross); else none.salaries += n(s.gross);
  }
  for (const p of purchases) {
    const billCc = p.bill?.status === "OPEN" ? p.bill.costCenterId : null;
    const unit = p.requestedBy.employee?.orgUnitId;
    const id = billCc ?? (unit ? byUnit.get(unit) : undefined);
    if (id && acc.has(id)) acc.get(id)!.purchases += n(p.totalActual); else none.purchases += n(p.totalActual);
  }
  const base = centers.map((c) => { const a = acc.get(c.id)!; return { c, a, direct: a.expenses + a.salaries + a.purchases }; });
  const alloc = allocateShared(base.filter((x) => x.c.active || x.direct).map((x) => ({ id: x.c.id, shared: x.c.shared, total: x.direct, weight: x.c.orgUnit?._count.members ?? 0 })));
  const mCount = monthsIn(start, end);
  const rows: CenterRow[] = base.map(({ c, a, direct }) => {
    const allocated = alloc.get(c.id) ?? 0;
    const budget = c.monthlyBudget ? n(c.monthlyBudget) * mCount : null;
    const u = budgetUse(direct, budget); // الموازنة تُقارن بالتكلفة المباشرة (ما يتحكم فيه المركز)
    return {
      id: c.id, code: c.code, name: c.name, shared: c.shared, active: c.active, orgUnit: c.orgUnit?.name ?? null, members: c.orgUnit?._count.members ?? 0,
      expenses: r2(a.expenses), salaries: r2(a.salaries), purchases: r2(a.purchases), direct: r2(direct), allocated: r2(allocated), total: r2(direct + allocated),
      budget, pct: u.pct, level: u.level,
    };
  });
  const unallocated = { expenses: r2(none.expenses), salaries: r2(none.salaries), purchases: r2(none.purchases), expenseCount: none.expenseCount, total: r2(none.expenses + none.salaries + none.purchases) };
  return { rows, unallocated, months: mCount };
}

/** مركز التكلفة المقترح لمصروف على معاملة: مركز الإدارة المنفّذة لخدمتها */
export async function centerForTransaction(transactionId: string | null | undefined) {
  if (!transactionId) return null;
  const t = await db.transaction.findUnique({ where: { id: transactionId }, select: { serviceType: { select: { orgUnit: { select: { costCenter: { select: { id: true, active: true } } } } } } } });
  const cc = t?.serviceType?.orgUnit?.costCenter;
  return cc?.active ? cc.id : null;
}

export const activeCenters = () => db.costCenter.findMany({ where: { active: true }, select: { id: true, code: true, name: true }, orderBy: { code: "asc" } });

/** تنبيه يومي: مركز بلغ 80% من موازنة الشهر أو تجاوزها (مرة لكل مستوى في الشهر) */
export async function costCenterAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1));
  const { rows } = await centerReport(start, end);
  const hits = [];
  for (const r of rows) {
    if (!r.active || (r.level !== "warn" && r.level !== "over")) continue;
    if (await once(`cc-budget:${r.id}:${ym(start)}:${r.level}`)) hits.push(r);
  }
  if (!hits.length) return 0;
  const { notify, sectionUsers } = await import("./notifications");
  const to = await sectionUsers("accounts", "MANAGE");
  for (const r of hits) {
    await notify({ to, kind: "ACCOUNTS", href: `/accounts/cost-centers/${r.id}`, title: `مركز التكلفة ${r.code} — ${r.name}: ${r.level === "over" ? "تجاوز" : "بلغ 80% من"} موازنة الشهر`, body: `المستخدم ${r.pct}% من الموازنة الشهرية` });
  }
  return hits.length;
}
