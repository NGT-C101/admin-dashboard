// ربحية الإدارات (للحسابات فقط): إيراد الخدمات المنسوبة لكل إدارة منفّذة (ServiceType.orgUnitId)
// مقابل رواتب أعضائها، والتكاليف المباشرة لمعاملات خدماتها، ومشترياتها المستلمة
import "server-only";
import { db } from "./db";

const n = (v: unknown) => Number(v ?? 0);
const r2 = (v: number) => Math.round(v * 100) / 100;
const ym = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

export const UNASSIGNED = "_none";

export type UnitProfit = {
  unitId: string; unitName: string; sectionId: string | null; sectionName: string;
  revenue: number; salaries: number; direct: number; purchases: number;
  costs: number; profit: number; margin: number | null; members: number; txCount: number;
};

/** ربحية كل إدارة في الفترة [start, end) — صف UNASSIGNED لما لا يُنسب لإدارة */
export async function unitProfits(start: Date, end: Date): Promise<UnitProfit[]> {
  const months: string[] = [];
  for (let d = new Date(start); d < end; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) months.push(ym(d));

  const [units, items, slips, txs, purchases] = await Promise.all([
    db.orgUnit.findMany({
      select: { id: true, name: true, section: { select: { id: true, name: true, order: true } }, order: true, _count: { select: { members: true } } },
      orderBy: [{ section: { order: "asc" } }, { order: "asc" }],
    }),
    // سطور الفواتير الصادرة في الفترة: الخدمة من السطر، وإلا من معاملة الفاتورة
    db.invoiceItem.findMany({
      where: { invoice: { status: "ISSUED", kind: { in: ["INVOICE", "CREDIT_NOTE", "DEBIT_NOTE"] }, issueDate: { gte: start, lt: end } } },
      select: {
        lineTotal: true, serviceType: { select: { orgUnitId: true } },
        invoice: { select: { kind: true, transaction: { select: { serviceType: { select: { orgUnitId: true } } } } } },
      },
    }),
    db.payslip.findMany({
      where: { run: { month: { in: months }, status: { in: ["APPROVED", "PAID"] } } },
      select: { gross: true, employee: { select: { orgUnitId: true } } },
    }),
    db.transaction.findMany({
      where: { createdAt: { gte: start, lt: end } },
      select: {
        serviceType: { select: { orgUnitId: true } },
        externals: { select: { cost: true, status: true } }, payments: { select: { amount: true, payer: true, reimbursedAt: true } },
        expenses: { select: { amount: true, vatAmount: true } },
      },
    }),
    db.purchaseRequest.findMany({
      where: { status: "RECEIVED", receivedAt: { gte: start, lt: end } },
      select: { totalActual: true, requestedBy: { select: { employee: { select: { orgUnitId: true } } } } },
    }),
  ]);

  const map = new Map<string, UnitProfit>();
  for (const u of units) map.set(u.id, { unitId: u.id, unitName: u.name, sectionId: u.section.id, sectionName: u.section.name, revenue: 0, salaries: 0, direct: 0, purchases: 0, costs: 0, profit: 0, margin: null, members: u._count.members, txCount: 0 });
  const row = (id: string | null | undefined) => {
    const k = id && map.has(id) ? id : UNASSIGNED;
    let x = map.get(k);
    if (!x) { x = { unitId: UNASSIGNED, unitName: "غير منسوب لإدارة", sectionId: null, sectionName: "—", revenue: 0, salaries: 0, direct: 0, purchases: 0, costs: 0, profit: 0, margin: null, members: 0, txCount: 0 }; map.set(k, x); }
    return x;
  };

  for (const i of items) {
    const unit = i.serviceType?.orgUnitId ?? i.invoice.transaction?.serviceType?.orgUnitId;
    row(unit).revenue += (i.invoice.kind === "CREDIT_NOTE" ? -1 : 1) * n(i.lineTotal);
  }
  for (const s of slips) row(s.employee.orgUnitId).salaries += n(s.gross);
  for (const t of txs) {
    const x = row(t.serviceType?.orgUnitId);
    x.txCount++;
    x.direct += t.externals.filter((e) => e.status !== "CANCELLED").reduce((s, e) => s + n(e.cost), 0)
      + t.payments.filter((p) => p.payer === "OFFICE" && !p.reimbursedAt).reduce((s, p) => s + n(p.amount), 0)
      + t.expenses.reduce((s, e) => s + n(e.amount) - n(e.vatAmount), 0);
  }
  for (const p of purchases) row(p.requestedBy.employee?.orgUnitId).purchases += n(p.totalActual);

  return [...map.values()]
    .filter((x) => x.unitId !== UNASSIGNED || x.revenue || x.salaries || x.direct || x.purchases)
    .map((x) => {
      const costs = x.salaries + x.direct + x.purchases;
      const profit = x.revenue - costs;
      return {
        ...x, revenue: r2(x.revenue), salaries: r2(x.salaries), direct: r2(x.direct), purchases: r2(x.purchases),
        costs: r2(costs), profit: r2(profit), margin: x.revenue > 0 ? Math.round((profit / x.revenue) * 100) : null,
      };
    });
}
