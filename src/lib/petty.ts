// العهدة النقدية: أرصدة الصندوق (النقدية لدى الأمين، الرصيد الدفتري، المعلّق) واقتراح التعويض
import type { PettySpendStatus, PrismaClient } from "@prisma/client";

export const pettyNumber = (n: number) => `PC-${String(n).padStart(4, "0")}`;
export const SPEND_STATUS_LABELS: Record<PettySpendStatus, string> = { PENDING: "بانتظار الاعتماد", APPROVED: "معتمد", REJECTED: "مرفوض" };
export const SPEND_STATUS_STYLES: Record<PettySpendStatus, string> = {
  PENDING: "bg-amber-50 text-amber-800 ring-amber-200", APPROVED: "bg-emerald-50 text-emerald-700 ring-emerald-200", REJECTED: "bg-rose-50 text-rose-700 ring-rose-200",
};
export const LOW_BALANCE_PCT = 20; // تنبيه الأمين والحسابات عند نزول النقدية عن هذه النسبة من السقف

export type FundSums = { funded: number; returned: number; approved: number; pending: number; pendingCount: number };
/** بالهللات لتفادي أخطاء الكسور */
export function fundBalances(limit: number, s: FundSums) {
  const cash = s.funded - s.returned - s.approved - s.pending; // النقدية الفعلية لدى الأمين
  const book = s.funded - s.returned - s.approved; // رصيد حساب العهدة في الدفاتر
  const lim = Math.round(limit * 100);
  return {
    cash, book, pending: s.pending, pendingCount: s.pendingCount, limit: lim,
    replenish: Math.max(0, lim - book), // التعويض المقترح: يعيد الصندوق لسقفه بعد المعتمد (المعلّق يُعوَّض بعد اعتماده)
    pct: lim > 0 ? Math.max(0, Math.round((cash / lim) * 100)) : 0,
    low: lim > 0 && cash * 100 < lim * LOW_BALANCE_PCT,
  };
}

const c = (v: unknown) => Math.round(Number(v ?? 0) * 100);
/** مجاميع كل صندوق (بالهللات) */
export async function fundSums(db: PrismaClient, fundIds: string[]): Promise<Map<string, FundSums>> {
  const [moves, spends] = await Promise.all([
    db.pettyMove.groupBy({ by: ["fundId", "kind"], where: { fundId: { in: fundIds } }, _sum: { amount: true } }),
    db.pettySpend.groupBy({ by: ["fundId", "status"], where: { fundId: { in: fundIds }, status: { not: "REJECTED" } }, _sum: { amount: true }, _count: true }),
  ]);
  const m = new Map<string, FundSums>(fundIds.map((id) => [id, { funded: 0, returned: 0, approved: 0, pending: 0, pendingCount: 0 }]));
  for (const r of moves) { const s = m.get(r.fundId)!; if (r.kind === "FUND") s.funded += c(r._sum.amount); else s.returned += c(r._sum.amount); }
  for (const r of spends) { const s = m.get(r.fundId)!; if (r.status === "APPROVED") s.approved += c(r._sum.amount); else { s.pending += c(r._sum.amount); s.pendingCount += r._count; } }
  return m;
}
export const sar = (cents: number) => cents / 100;
