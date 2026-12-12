// الموازنة الشهرية لكل فئة مصروفات مقابل الفعلي، والمصروفات المتكررة (خادم فقط)
import "server-only";
import { db } from "./db";
import { formatDate, formatSAR } from "./format";
import { addMonths } from "./installments";
import { DAY_MS, monthLabel } from "./time";

// فئتان تُحسبان تلقائياً من وحداتهما
export const PAYROLL_CAT = "الرواتب (المسيرات)";
export const PURCHASES_CAT = "المشتريات المستلمة";

const KEY = "expense-budgets";
export type BudgetLine = { category: string; monthly: number };
export async function getBudgets(): Promise<BudgetLine[]> {
  const row = await db.appMeta.findUnique({ where: { key: KEY } });
  try { return row ? (JSON.parse(row.value) as BudgetLine[]) : []; } catch { return []; }
}
export async function saveBudgets(lines: BudgetLine[]) {
  const value = JSON.stringify(lines);
  await db.appMeta.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}

/** الفعلي لكل فئة في فترة [start, end): المصروفات اليدوية + الرواتب + المشتريات المستلمة */
export async function actualByCategory(start: Date, end: Date) {
  const months: string[] = [];
  for (let d = start; d < end; d = addMonths(d, 1)) months.push(d.toISOString().slice(0, 7));
  const [exp, runs, purch] = await Promise.all([
    db.expense.groupBy({ by: ["category"], where: { date: { gte: start, lt: end } }, _sum: { amount: true } }),
    db.payrollRun.findMany({ where: { month: { in: months }, status: { in: ["APPROVED", "PAID"] } }, select: { slips: { select: { gross: true } } } }),
    db.purchaseRequest.aggregate({ where: { status: "RECEIVED", receivedAt: { gte: start, lt: end } }, _sum: { totalActual: true } }),
  ]);
  const m = new Map<string, number>();
  for (const e of exp) m.set(e.category, Number(e._sum.amount ?? 0));
  const pay = runs.reduce((s, r) => s + r.slips.reduce((a, x) => a + Number(x.gross), 0), 0);
  if (pay) m.set(PAYROLL_CAT, pay);
  const pu = Number(purch._sum.totalActual ?? 0);
  if (pu) m.set(PURCHASES_CAT, pu);
  return m;
}

export type BudgetRow = { category: string; budget: number; actual: number; pct: number | null };
export async function budgetReport(start: Date, end: Date, monthsCount: number) {
  const [lines, actual] = await Promise.all([getBudgets(), actualByCategory(start, end)]);
  const cats = new Set([...lines.map((l) => l.category), ...actual.keys()]);
  const rows: BudgetRow[] = [...cats].map((c) => {
    const budget = (lines.find((l) => l.category === c)?.monthly ?? 0) * monthsCount;
    const a = Math.round((actual.get(c) ?? 0) * 100) / 100;
    return { category: c, budget, actual: a, pct: budget > 0 ? Math.round((a / budget) * 100) : null };
  }).sort((x, y) => (y.pct ?? -1) - (x.pct ?? -1) || y.actual - x.actual);
  return rows;
}

/** نسبة استهلاك فئة واحدة هذا الشهر — لرسالة ما بعد تسجيل المصروف */
export async function categoryUsage(category: string, monthStart: Date) {
  const lines = await getBudgets();
  const b = lines.find((l) => l.category === category)?.monthly;
  if (!b) return null;
  const a = (await actualByCategory(monthStart, addMonths(monthStart, 1))).get(category) ?? 0;
  return { budget: b, actual: a, pct: Math.round((a / b) * 100) };
}

/** تنبيه يومي: فئة بلغت 80% أو تجاوزت موازنة الشهر (مرة لكل فئة ومستوى وشهر) */
export async function budgetAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  const lines = await getBudgets();
  if (!lines.length) return 0;
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const actual = await actualByCategory(start, addMonths(start, 1));
  const hits: string[] = [];
  for (const l of lines) {
    if (l.monthly <= 0) continue;
    const a = actual.get(l.category) ?? 0, pct = Math.round((a / l.monthly) * 100);
    const level = pct >= 100 ? "100" : pct >= 80 ? "80" : null;
    if (!level || !(await once(`budget:${l.category}:${start.toISOString().slice(0, 7)}:${level}`))) continue;
    hits.push(`${l.category}: ${formatSAR(a)} من ${formatSAR(l.monthly)} (${pct}%)${level === "100" ? " — تجاوز الموازنة" : ""}`);
  }
  if (!hits.length) return 0;
  const { notify, sectionUsers } = await import("./notifications");
  await notify({
    to: await sectionUsers("accounts", "MANAGE"), kind: "ACCOUNTS", href: "/accounts/expenses/budget",
    title: `الموازنة: ${hits.length === 1 ? "فئة تقترب من حدها أو تجاوزته" : `${hits.length} فئات تقترب من حدها أو تجاوزته`} — ${monthLabel(start.toISOString().slice(0, 7))}`,
    body: hits.join("\n"),
  });
  return hits.length;
}

export const EVERY_MONTHS: Record<number, string> = { 1: "شهرياً", 3: "كل 3 أشهر", 6: "كل 6 أشهر", 12: "سنوياً" };

/** تذكير يومي بالمصروفات المتكررة: قبل موعدها بثلاثة أيام، وعند تأخر تسجيلها (مرة لكل دورة) */
export async function recurringExpenseAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  const soon = new Date(today.getTime() + 3 * DAY_MS);
  const due = await db.recurringExpense.findMany({ where: { active: true, nextDue: { lte: soon } }, orderBy: { nextDue: "asc" } });
  const fresh = [];
  for (const r of due) {
    const late = r.nextDue < today;
    if (await once(`rexp:${r.id}:${r.nextDue.toISOString().slice(0, 10)}:${late ? "late" : "soon"}`)) fresh.push({ r, late });
  }
  if (!fresh.length) return 0;
  const { notify, sectionUsers } = await import("./notifications");
  await notify({
    to: await sectionUsers("accounts", "EDIT"), kind: "ACCOUNTS", href: "/accounts/expenses/recurring",
    title: fresh.length === 1 ? `مصروف متكرر ${fresh[0].late ? "متأخر" : "يستحق قريباً"}: ${fresh[0].r.title}` : `${fresh.length} مصروفات متكررة تستحق`,
    body: fresh.slice(0, 8).map(({ r, late }) => `${r.title} — ${formatSAR(r.amount)} — ${formatDate(r.nextDue)}${late ? " (متأخر)" : ""}`).join("\n"),
  });
  return fresh.length;
}
