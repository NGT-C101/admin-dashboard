// موازنة المشتريات الشهرية لكل قسم إداري: المصروف الفعلي (المستلم) + الملتزم به (المعتمد ولم يُشترَ بعد)،
// وفحص الطلب قبل اعتماده، وتنبيه عند بلوغ 80% أو تجاوز الموازنة (خادم فقط)
import "server-only";
import type { Prisma } from "@prisma/client";
import { baseDb, db } from "./db";
import { formatSAR } from "./format";
import { addMonths } from "./installments";
import { riyadhToday } from "./time";

const KEY = "purchase-dept-budgets";
export type DeptBudget = { sectionId: string; monthly: number };

export async function getDeptBudgets(): Promise<DeptBudget[]> {
  const row = await db.appMeta.findUnique({ where: { key: KEY } });
  try { return row ? (JSON.parse(row.value) as DeptBudget[]) : []; } catch { return []; }
}
export async function saveDeptBudgets(lines: DeptBudget[]) {
  const value = JSON.stringify(lines.filter((l) => l.monthly > 0));
  await db.appMeta.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}

export const monthStartOf = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

// طلبات قسم: مقدّم الطلب موظف في إدارة فرعية تابعة للقسم
const ofSection = (sectionId: string): Prisma.PurchaseRequestWhereInput => ({ requestedBy: { employee: { orgUnit: { sectionId } } } });

const estimate = (items: { quantity: number; estUnitPrice: Prisma.Decimal | null }[]) =>
  items.reduce((s, i) => s + i.quantity * Number(i.estUnitPrice ?? 0), 0);

/** المصروف والملتزم به لقسم في شهر */
export async function sectionSpend(sectionId: string, monthStart: Date, excludeId?: string) {
  const end = addMonths(monthStart, 1);
  const [spent, committed] = await Promise.all([
    db.purchaseRequest.aggregate({ where: { ...ofSection(sectionId), status: "RECEIVED", receivedAt: { gte: monthStart, lt: end } }, _sum: { totalActual: true } }),
    db.purchaseRequest.findMany({ where: { ...ofSection(sectionId), status: "APPROVED", id: excludeId ? { not: excludeId } : undefined }, select: { items: { select: { quantity: true, estUnitPrice: true } } } }),
  ]);
  return { spent: Number(spent._sum.totalActual ?? 0), committed: committed.reduce((s, p) => s + estimate(p.items), 0) };
}

/** القسم الذي يتبعه مقدّم الطلب */
export async function requesterSection(userId: string) {
  const e = await db.employee.findUnique({ where: { userId }, select: { orgUnit: { select: { section: { select: { id: true, name: true, manager: { select: { userId: true } } } } } } } });
  return e?.orgUnit?.section ?? null;
}

export type BudgetCheck = { section: string; budget: number; spent: number; committed: number; thisAmount: number; after: number; pct: number; over: boolean };

/** فحص طلب شراء مقابل موازنة قسمه هذا الشهر (قبل الاعتماد أو الشراء) */
export async function purchaseBudgetCheck(p: { id: string; requestedById: string; items: { quantity: number; estUnitPrice: Prisma.Decimal | null }[] }): Promise<BudgetCheck | null> {
  const sec = await requesterSection(p.requestedById);
  if (!sec) return null;
  const line = (await getDeptBudgets()).find((b) => b.sectionId === sec.id);
  if (!line) return null;
  const { spent, committed } = await sectionSpend(sec.id, monthStartOf(riyadhToday()), p.id);
  const thisAmount = estimate(p.items);
  const after = spent + committed + thisAmount;
  return { section: sec.name, budget: line.monthly, spent, committed, thisAmount, after, pct: Math.round((after / line.monthly) * 100), over: after > line.monthly };
}

/** تقرير موازنات الأقسام لشهر */
export async function deptBudgetReport(monthStart: Date) {
  const [sections, lines] = await Promise.all([db.orgSection.findMany({ orderBy: { order: "asc" }, select: { id: true, name: true } }), getDeptBudgets()]);
  return Promise.all(sections.map(async (s) => {
    const budget = lines.find((l) => l.sectionId === s.id)?.monthly ?? 0;
    const { spent, committed } = await sectionSpend(s.id, monthStart);
    return { id: s.id, name: s.name, budget, spent, committed, pct: budget > 0 ? Math.round(((spent + committed) / budget) * 100) : null };
  }));
}

async function once(key: string) {
  try { await baseDb.reminderLog.create({ data: { key } }); return true; } catch { return false; }
}

/** بعد الاعتماد أو الاستلام: تنبيه الحسابات ومدير القسم عند بلوغ 80% أو تجاوز الموازنة (مرة لكل مستوى وشهر) */
export async function deptBudgetAlert(requestedById: string, actorId: string) {
  const sec = await requesterSection(requestedById);
  if (!sec) return;
  const line = (await getDeptBudgets()).find((b) => b.sectionId === sec.id);
  if (!line) return;
  const month = monthStartOf(riyadhToday());
  const { spent, committed } = await sectionSpend(sec.id, month);
  const used = spent + committed, pct = Math.round((used / line.monthly) * 100);
  const level = pct >= 100 ? "100" : pct >= 80 ? "80" : null;
  if (!level || !(await once(`dept-budget:${sec.id}:${month.toISOString().slice(0, 7)}:${level}`))) return;
  const { notify, sectionUsers } = await import("./notifications");
  await notify({
    to: [...(await sectionUsers("accounts", "MANAGE")), sec.manager?.userId], actorId, kind: "ACCOUNTS", href: "/accounts/expenses/budget",
    title: `مشتريات ${sec.name}: ${level === "100" ? "تجاوزت موازنة الشهر" : "بلغت 80% من موازنة الشهر"} (${pct}%)`,
    body: `المصروف ${formatSAR(spent)} + الملتزم به ${formatSAR(committed)} من موازنة ${formatSAR(line.monthly)}`,
  });
}
