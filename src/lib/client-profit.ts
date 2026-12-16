// ربحية العميل (للحسابات فقط): الإيراد الفعلي من الفواتير الصادرة (قبل الضريبة) والمحصّل منها،
// مقابل تكاليف معاملاته: الإسناد الخارجي، الرسوم الحكومية غير المستردة، المصروفات على المعاملة، ووقت الفريق
import "server-only";
import { db } from "./db";
import { getHourlyRate } from "./tx-fingerprint";

const n = (v: unknown) => Number(v ?? 0);
const r2 = (v: number) => Math.round(v * 100) / 100;

export type ClientProfit = {
  clientId: string; name: string;
  revenue: number; collected: number; outstanding: number;
  external: number; unreimbursed: number; expenses: number; staff: number; hours: number;
  costs: number; profit: number; margin: number | null; txCount: number;
};

/** ربحية عميل أو مجموعة عملاء في فترة [start, end) */
export async function clientProfits(start: Date, end: Date, clientIds?: string[]): Promise<ClientProfit[]> {
  const cw = clientIds ? { clientId: { in: clientIds } } : {};
  const [invoices, txs, rate] = await Promise.all([
    db.invoice.findMany({
      where: { ...cw, status: "ISSUED", issueDate: { gte: start, lt: end } },
      select: { clientId: true, kind: true, subtotal: true, total: true, paid: true, credited: true, debited: true, client: { select: { name: true } } },
    }),
    // معاملات العميل التي بدأت في الفترة (تكاليفها تُنسب لها)
    db.transaction.findMany({
      where: { createdAt: { gte: start, lt: end }, company: clientIds ? { clientId: { in: clientIds } } : {} },
      select: {
        id: true, company: { select: { clientId: true, client: { select: { name: true } } } },
        externals: { select: { cost: true, status: true } }, payments: { select: { amount: true, payer: true, reimbursedAt: true } },
        expenses: { select: { amount: true, vatAmount: true } },
      },
    }),
    getHourlyRate(),
  ]);
  const mins = txs.length ? await db.txTimeLog.groupBy({ by: ["transactionId"], where: { transactionId: { in: txs.map((t) => t.id) } }, _sum: { minutes: true } }) : [];
  const mm = new Map(mins.map((x) => [x.transactionId, x._sum.minutes ?? 0]));

  const map = new Map<string, ClientProfit>();
  const row = (id: string, name: string) => {
    let x = map.get(id);
    if (!x) { x = { clientId: id, name, revenue: 0, collected: 0, outstanding: 0, external: 0, unreimbursed: 0, expenses: 0, staff: 0, hours: 0, costs: 0, profit: 0, margin: null, txCount: 0 }; map.set(id, x); }
    return x;
  };
  for (const i of invoices) {
    const x = row(i.clientId, i.client.name);
    // الإشعار الدائن يُنقص الإيراد، والمدين يزيده — قبل الضريبة
    const sign = i.kind === "CREDIT_NOTE" ? -1 : 1;
    x.revenue += sign * n(i.subtotal);
    if (i.kind === "INVOICE") {
      x.collected += n(i.paid);
      x.outstanding += Math.max(0, n(i.total) + n(i.debited) - n(i.paid) - n(i.credited));
    }
  }
  for (const t of txs) {
    const x = row(t.company.clientId, t.company.client.name);
    x.txCount++;
    x.external += t.externals.filter((e) => e.status !== "CANCELLED").reduce((s, e) => s + n(e.cost), 0);
    x.unreimbursed += t.payments.filter((p) => p.payer === "OFFICE" && !p.reimbursedAt).reduce((s, p) => s + n(p.amount), 0);
    x.expenses += t.expenses.reduce((s, e) => s + n(e.amount) - n(e.vatAmount), 0); // دون ضريبة المدخلات المستردة
    const h = (mm.get(t.id) ?? 0) / 60;
    x.hours += h;
    x.staff += h * rate;
  }
  return [...map.values()].map((x) => {
    const costs = x.external + x.unreimbursed + x.expenses + x.staff;
    const profit = x.revenue - costs;
    return {
      ...x, revenue: r2(x.revenue), collected: r2(x.collected), outstanding: r2(x.outstanding), external: r2(x.external), unreimbursed: r2(x.unreimbursed),
      expenses: r2(x.expenses), staff: r2(x.staff), hours: Math.round(x.hours * 10) / 10, costs: r2(costs), profit: r2(profit),
      margin: x.revenue > 0 ? Math.round((profit / x.revenue) * 100) : null,
    };
  }).sort((a, b) => b.profit - a.profit);
}
