// متوسط تكلفة تنفيذ كل خدمة من معاملاتها المنجزة خلال السنة الماضية:
// الإسناد الخارجي + الرسوم الحكومية التي دفعها المكتب ولم تُسترد + مصروفات المعاملة (دون الضريبة) + وقت الفريق
// يُستخدم لتنبيه هامش الربح في عروض الأسعار والفواتير
import "server-only";
import { db } from "./db";
import { getHourlyRate } from "./tx-fingerprint";

export type ServiceCost = { avg: number; n: number };
const n = (v: unknown) => Number(v ?? 0);
export const MIN_SAMPLE = 2;

export async function serviceCosts(today: Date): Promise<Record<string, ServiceCost>> {
  const since = new Date(today.getTime() - 365 * 86400000);
  const [txs, rate] = await Promise.all([
    db.transaction.findMany({
      where: { serviceTypeId: { not: null }, stage: { kind: "DONE" }, createdAt: { gte: since } },
      select: {
        id: true, serviceTypeId: true,
        externals: { select: { cost: true, status: true } }, payments: { select: { amount: true, payer: true, reimbursedAt: true } },
        expenses: { select: { amount: true, vatAmount: true } },
      },
    }),
    getHourlyRate(),
  ]);
  const mins = txs.length ? await db.txTimeLog.groupBy({ by: ["transactionId"], where: { transactionId: { in: txs.map((t) => t.id) } }, _sum: { minutes: true } }) : [];
  const mm = new Map(mins.map((x) => [x.transactionId, x._sum.minutes ?? 0]));
  const acc = new Map<string, { sum: number; n: number }>();
  for (const t of txs) {
    const cost = t.externals.filter((e) => e.status !== "CANCELLED").reduce((s, e) => s + n(e.cost), 0)
      + t.payments.filter((p) => p.payer === "OFFICE" && !p.reimbursedAt).reduce((s, p) => s + n(p.amount), 0)
      + t.expenses.reduce((s, e) => s + n(e.amount) - n(e.vatAmount), 0)
      + ((mm.get(t.id) ?? 0) / 60) * rate;
    const a = acc.get(t.serviceTypeId!) ?? { sum: 0, n: 0 };
    a.sum += cost; a.n++;
    acc.set(t.serviceTypeId!, a);
  }
  const out: Record<string, ServiceCost> = {};
  for (const [id, a] of acc) if (a.n >= MIN_SAMPLE && a.sum > 0) out[id] = { avg: Math.round((a.sum / a.n) * 100) / 100, n: a.n };
  return out;
}
