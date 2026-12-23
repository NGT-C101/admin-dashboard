import "server-only";
// لوحة الإدارة التنفيذية: مؤشرات كل الأقسام في صفحة واحدة (الشهر الحالي مقابل السابق + اتجاه 6 أشهر)
import { db } from "@/lib/db";
import { OPEN_STAGES } from "@/lib/deals";
import { balanceOf } from "@/lib/invoices";
import { DAY_MS, monthBounds, riyadhToday } from "@/lib/time";
import type { CurrentUser } from "@/lib/auth";

const VIEWERS_KEY = "executive-viewers";
export async function executiveViewers(): Promise<string[]> {
  const row = await db.appMeta.findUnique({ where: { key: VIEWERS_KEY } });
  try { return row ? (JSON.parse(row.value) as string[]) : []; } catch { return []; }
}
export async function saveExecutiveViewers(ids: string[]) {
  const value = JSON.stringify([...new Set(ids)]);
  await db.appMeta.upsert({ where: { key: VIEWERS_KEY }, update: { value }, create: { key: VIEWERS_KEY, value } });
}
/** مدير النظام دائماً، ومن يختارهم */
export async function canSeeExecutive(user: CurrentUser) {
  return user.isAdmin || (await executiveViewers()).includes(user.id);
}

const n = (v: unknown) => Number(v ?? 0);
const r2 = (v: number) => Math.round(v * 100) / 100;
export const monthKeyOf = (d: Date) => d.toISOString().slice(0, 7);
export const shiftMonth = (month: string, k: number) => {
  const [y, m] = month.split("-").map(Number);
  return monthKeyOf(new Date(Date.UTC(y, m - 1 + k, 1)));
};
export const MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export const monthLabel = (m: string) => `${MONTHS_AR[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;

type MonthNums = { revenue: number; collected: number; expenses: number; profit: number; txNew: number; txDone: number; clientsNew: number; csat: number | null; csatN: number };

/** أرقام شهر واحد (إيراد قبل الضريبة، تحصيل، مصروفات شاملة الرواتب والمشتريات، معاملات، عملاء، رضا) */
export async function monthNumbers(month: string): Promise<MonthNums> {
  const { start, end } = monthBounds(month);
  const [inv, pay, exp, run, pur, txNew, txDone, clientsNew, csat] = await Promise.all([
    db.invoice.findMany({ where: { status: "ISSUED", issueDate: { gte: start, lt: end } }, select: { kind: true, subtotal: true } }),
    db.invoicePayment.aggregate({ where: { paidOn: { gte: start, lt: end } }, _sum: { amount: true } }),
    db.expense.findMany({ where: { date: { gte: start, lt: end } }, select: { amount: true, vatAmount: true } }),
    db.payslip.aggregate({ where: { run: { month, status: { in: ["APPROVED", "PAID"] } } }, _sum: { gross: true } }),
    db.purchaseRequest.aggregate({ where: { status: "RECEIVED", receivedAt: { gte: start, lt: end } }, _sum: { totalActual: true } }),
    db.transaction.count({ where: { createdAt: { gte: start, lt: end } } }),
    db.transaction.count({ where: { stage: { kind: "DONE" }, events: { some: { createdAt: { gte: start, lt: end }, stage: { kind: "DONE" } } } } }),
    db.client.count({ where: { createdAt: { gte: start, lt: end }, status: { not: "LEAD" } } }),
    db.survey.aggregate({ where: { status: "ANSWERED", answeredAt: { gte: start, lt: end }, overall: { not: null } }, _avg: { overall: true }, _count: { overall: true } }),
  ]);
  const revenue = r2(inv.reduce((s, i) => s + (i.kind === "CREDIT_NOTE" ? -1 : 1) * n(i.subtotal), 0));
  const expenses = r2(exp.reduce((s, e) => s + n(e.amount) - n(e.vatAmount), 0) + n(run._sum.gross) + n(pur._sum.totalActual));
  return {
    revenue, collected: r2(n(pay._sum.amount)), expenses, profit: r2(revenue - expenses), txNew, txDone, clientsNew,
    csat: csat._avg.overall === null ? null : Math.round(csat._avg.overall * 10) / 10, csatN: csat._count.overall,
  };
}

export async function executiveData(month: string) {
  const today = riyadhToday();
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  const trend = await Promise.all(months.map(async (m) => ({ m, ...(await monthNumbers(m)) })));
  const cur = trend[5], prev = trend[4];
  const isCurrent = month === monthKeyOf(today);
  const asOf = isCurrent ? today : new Date(monthBounds(month).end.getTime() - DAY_MS);

  const [openInv, govFees, bankOpen, proofs, openTx, waitingTx, overdueTx, complaints, deals, wonDeals, clientsActive, headcount, present, onLeave, pendingLeaves, pendingAdvances, incentives] = await Promise.all([
    db.invoice.findMany({ where: { status: "ISSUED", kind: { in: ["INVOICE", "DEBIT_NOTE"] } }, select: { total: true, paid: true, credited: true, debited: true, dueDate: true, kind: true } }),
    db.txPayment.aggregate({ where: { payer: "OFFICE", reimbursedAt: null }, _sum: { amount: true }, _count: true }),
    db.bankLine.aggregate({ where: { status: "OPEN" }, _sum: { amount: true }, _count: true }),
    db.paymentProof.count({ where: { status: "PENDING" } }),
    db.transaction.count({ where: { stage: { kind: "OPEN" } } }),
    db.transaction.count({ where: { stage: { kind: "OPEN" }, waitingSince: { not: null } } }),
    db.transaction.count({ where: { stage: { kind: "OPEN" }, waitingSince: null, dueDate: { lt: today } } }),
    db.clientComplaint.groupBy({ by: ["severity"], where: { status: { not: "RESOLVED" } }, _count: true }),
    db.deal.aggregate({ where: { stage: { in: [...OPEN_STAGES] } }, _sum: { value: true }, _count: true }),
    db.deal.aggregate({ where: { stage: "WON", closedAt: { gte: monthBounds(month).start, lt: monthBounds(month).end } }, _sum: { value: true }, _count: true }),
    db.client.count({ where: { status: "ACTIVE", archivedAt: null } }),
    db.employee.count({ where: { status: { not: "TERMINATED" } } }),
    db.attendance.count({ where: { date: today, checkIn: { not: null } } }),
    db.leaveRequest.count({ where: { status: "APPROVED", kind: "LEAVE", startDate: { lte: today }, endDate: { gte: today } } }),
    db.leaveRequest.count({ where: { status: "PENDING" } }),
    db.salaryAdvance.count({ where: { status: { in: ["PENDING_MANAGER", "PENDING_HR"] } } }),
    db.incentiveAward.aggregate({ where: { month }, _sum: { amount: true }, _count: true }),
  ]);
  let receivables = 0, overdue = 0, over90 = 0;
  for (const i of openInv) {
    const b = balanceOf(i);
    if (b <= 0) continue;
    receivables += b;
    if (i.dueDate && i.dueDate < asOf) {
      overdue += b;
      if ((asOf.getTime() - i.dueDate.getTime()) / DAY_MS > 90) over90 += b;
    }
  }

  // أفضل الموظفين هذا الشهر: المعاملات المنجزة ومتوسط التقييم
  const { start, end } = monthBounds(month);
  const [doneBy, ratings] = await Promise.all([
    db.transaction.groupBy({ by: ["assigneeId"], where: { assigneeId: { not: null }, stage: { kind: "DONE" }, events: { some: { createdAt: { gte: start, lt: end }, stage: { kind: "DONE" } } } }, _count: true }),
    db.txRating.groupBy({ by: ["userId"], where: { createdAt: { gte: start, lt: end } }, _avg: { score: true }, _count: true }),
  ]);
  const users = await db.user.findMany({ where: { id: { in: [...doneBy.map((d) => d.assigneeId!), ...ratings.map((r) => r.userId)] } }, select: { id: true, name: true } });
  const nameOf = new Map(users.map((u) => [u.id, u.name]));
  const top = doneBy.map((d) => {
    const r = ratings.find((x) => x.userId === d.assigneeId);
    return { id: d.assigneeId!, name: nameOf.get(d.assigneeId!) ?? "—", done: d._count, rating: r?._avg.score ? Math.round(r._avg.score * 10) / 10 : null };
  }).sort((a, b) => b.done - a.done || (b.rating ?? 0) - (a.rating ?? 0)).slice(0, 5);

  const sev = (k: string) => complaints.find((c) => c.severity === k)?._count ?? 0;
  return {
    month, months, trend, cur, prev, isCurrent,
    finance: {
      receivables: r2(receivables), overdue: r2(overdue), over90: r2(over90),
      govFees: n(govFees._sum.amount), govFeesN: govFees._count, bankOpen: n(bankOpen._sum.amount), bankOpenN: bankOpen._count, proofs,
    },
    tx: { open: openTx, waiting: waitingTx, overdue: overdueTx },
    clients: { active: clientsActive, complaints: complaints.reduce((s, c) => s + c._count, 0), complaintsHigh: sev("HIGH") },
    sales: { pipeline: n(deals._sum.value), pipelineN: deals._count, won: n(wonDeals._sum.value), wonN: wonDeals._count },
    hr: { headcount, present, onLeave, pendingLeaves, pendingAdvances, incentives: n(incentives._sum.amount), incentivesN: incentives._count },
    top,
  };
}

/** نسبة التغير مقابل الشهر السابق */
export function delta(a: number, b: number) {
  if (!b) return a ? null : 0;
  return Math.round(((a - b) / Math.abs(b)) * 100);
}
