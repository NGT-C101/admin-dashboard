// التدفق النقدي المتوقع لستة أشهر: المتوقع تحصيله (فواتير وأقساط ومسودات وعقود) مقابل المتوقع صرفه
// (رواتب، مصروفات تشغيلية، مشتريات معتمدة، ضريبة القيمة المضافة) — تقدير لمساعدة القرار وليس قيداً محاسبياً
import "server-only";
import { db } from "./db";
import { financeReport, parsePeriod } from "./finance-report";
import { formatSAR } from "./format";
import { getInvoiceSettings } from "./invoice-data";
import { addMonths, allocate } from "./installments";
import { balanceOf, num } from "./invoices";
import { DAY_MS } from "./time";

const META = "cash-balance";
export type CashBalance = { amount: number; asOf: string; by: string };
export async function getCashBalance(): Promise<CashBalance | null> {
  const row = await db.appMeta.findUnique({ where: { key: META } });
  try { return row ? (JSON.parse(row.value) as CashBalance) : null; } catch { return null; }
}
export async function saveCashBalance(v: CashBalance) {
  const value = JSON.stringify(v);
  await db.appMeta.upsert({ where: { key: META }, update: { value }, create: { key: META, value } });
}

export type FlowLine = { key: string; label: string; values: number[]; note?: string };
const MONTHS = 6;
const r2 = (v: number) => Math.round(v * 100) / 100;
const mKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

export async function cashflow(today: Date, includeLate: boolean) {
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const months = Array.from({ length: MONTHS }, (_, k) => new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + k, 1)));
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + MONTHS, 1));
  const idx = (d: Date) => (d < start ? 0 : d >= end ? -1 : (d.getUTCFullYear() - start.getUTCFullYear()) * 12 + d.getUTCMonth() - start.getUTCMonth());
  const zero = () => Array(MONTHS).fill(0) as number[];
  const lines = {
    late: zero(), invoices: zero(), installments: zero(), drafts: zero(), contracts: zero(), govFees: zero(),
    payroll: zero(), recurring: zero(), expenses: zero(), bills: zero(), purchases: zero(), vat: zero(),
  };
  const add = (arr: number[], d: Date, v: number) => { const i = idx(d); if (i >= 0) arr[i] += v; };

  const settings = await getInvoiceSettings();
  const [open, drafts, contracts, runs, recentExp, monthExp, approvedPurch, recurring, govFees, bills] = await Promise.all([
    db.invoice.findMany({
      where: { kind: "INVOICE", status: "ISSUED" },
      select: { id: true, total: true, paid: true, credited: true, debited: true, dueDate: true, issueDate: true, installments: { select: { id: true, seq: true, dueOn: true, amount: true } } },
    }),
    db.invoice.findMany({ where: { kind: "INVOICE", status: "DRAFT" }, select: { total: true, dueDate: true, contractId: true, period: true } }),
    db.contract.findMany({
      where: { type: { in: ["MONTHLY", "ANNUAL"] }, value: { gt: 0 }, companyId: { not: null }, cancelledAt: null, startDate: { lt: end }, OR: [{ endDate: null }, { endDate: { gte: start } }] },
      select: { id: true, type: true, value: true, startDate: true, endDate: true, invoices: { select: { period: true } } },
    }),
    db.payrollRun.findMany({ where: { status: { in: ["APPROVED", "PAID"] } }, orderBy: { month: "desc" }, take: 3, select: { month: true, status: true, slips: { select: { gross: true } } } }),
    // المتكررة لها سطر خاص بمواعيدها، فتُستبعد من المتوسط
    db.expense.aggregate({ where: { recurringId: null, bill: { is: null }, date: { gte: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 3, 1)), lt: start } }, _sum: { amount: true } }),
    db.expense.aggregate({ where: { recurringId: null, bill: { is: null }, date: { gte: start, lte: today } }, _sum: { amount: true } }),
    db.purchaseRequest.findMany({ where: { status: "APPROVED" }, select: { neededBy: true, quotes: { where: { selected: true }, select: { amount: true } }, items: { select: { quantity: true, estUnitPrice: true } } } }),
    db.recurringExpense.findMany({ where: { active: true, nextDue: { lt: end } }, select: { amount: true, nextDue: true, everyMonths: true } }),
    db.txPayment.aggregate({ where: { payer: "OFFICE", reimbursedAt: null }, _sum: { amount: true } }),
    // فواتير الموردين الآجلة لها سطر بمواعيد استحقاقها، فتُستبعد من متوسط المصروفات
    db.supplierBill.findMany({ where: { status: "OPEN" }, select: { amount: true, paid: true, dueDate: true } }),
  ]);

  // 1) الفواتير الصادرة: المتبقي في تاريخ الاستحقاق، أو كل قسط في موعده؛ وما فات موعده «متأخرات»
  for (const i of open) {
    const bal = balanceOf(i);
    if (bal <= 0.004) continue;
    if (i.installments.length) {
      for (const r of allocate(i.installments, i.paid, today)) {
        if (r.remaining <= 0) continue;
        if (r.dueOn < today) lines.late[0] += r.remaining; else add(lines.installments, r.dueOn, r.remaining);
      }
    } else {
      const due = i.dueDate ?? new Date((i.issueDate ?? today).getTime() + settings.dueDays * DAY_MS);
      if (due < today) lines.late[0] += bal; else add(lines.invoices, due, bal);
    }
  }
  // 2) المسودات (ستُصدر وتُحصَّل): في تاريخ استحقاقها، أو بعد مدة السداد الافتراضية
  for (const d of drafts) add(lines.drafts, d.dueDate && d.dueDate >= today ? d.dueDate : new Date(today.getTime() + settings.dueDays * DAY_MS), num(d.total));
  // 3) العقود السارية: الأشهر القادمة التي لم تُنشأ فاتورتها بعد (القيمة + الضريبة)
  const vatF = 1.15;
  for (const c of contracts) {
    const have = new Set(c.invoices.map((x) => x.period));
    for (const m of months) {
      if (c.startDate >= new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) continue;
      if (c.endDate && c.endDate < m) continue;
      const monthly = c.type === "MONTHLY";
      if (!monthly && c.startDate.getUTCMonth() !== m.getUTCMonth()) continue;
      const period = monthly ? mKey(m) : String(m.getUTCFullYear());
      if (have.has(period)) continue;
      add(lines.contracts, new Date(m.getTime() + settings.dueDays * DAY_MS), num(c.value) * vatF);
    }
  }

  // رسوم حكومية دفعها المكتب عن العملاء: يُتوقع استردادها هذا الشهر
  lines.govFees[0] = num(govFees._sum.amount);

  // 4) الرواتب: إجمالي آخر مسير معتمد كل شهر (يُستثنى الشهر الحالي إن صُرف مسيره)
  const lastRun = runs[0];
  const payroll = lastRun ? lastRun.slips.reduce((s, x) => s + num(x.gross), 0) : 0;
  if (payroll) {
    months.forEach((m, k) => {
      const run = runs.find((r) => r.month === mKey(m));
      if (run?.status === "PAID") return;
      lines.payroll[k] = run ? run.slips.reduce((s, x) => s + num(x.gross), 0) : payroll;
    });
  }
  // 5) المصروفات التشغيلية: متوسط آخر 3 أشهر (والشهر الحالي ناقص ما صُرف فعلاً)
  const avgExp = num(recentExp._sum.amount) / 3;
  if (avgExp > 0) months.forEach((_, k) => { lines.expenses[k] = k === 0 ? Math.max(0, avgExp - num(monthExp._sum.amount)) : avgExp; });
  // المصروفات المتكررة في مواعيدها (المتأخر منها في الشهر الحالي)
  for (const r of recurring) {
    for (let d = r.nextDue; d < end; d = addMonths(d, r.everyMonths)) add(lines.recurring, d < start ? start : d, num(r.amount));
  }
  // فواتير الموردين غير المسددة: في تاريخ استحقاقها (المتأخر منها في الشهر الحالي)
  for (const b of bills) { const bal = num(b.amount) - num(b.paid); if (bal > 0.004) add(lines.bills, b.dueDate < start ? start : b.dueDate, bal); }
  // 6) طلبات الشراء المعتمدة ولم تُستلم: عرض المورد المختار أو التقدير
  for (const p of approvedPurch) {
    const v = p.quotes[0] ? num(p.quotes[0].amount) : p.items.reduce((s, x) => s + x.quantity * num(x.estUnitPrice), 0) * vatF;
    if (v > 0) add(lines.purchases, p.neededBy && p.neededBy > today ? p.neededBy : today, v);
  }
  // 7) ضريبة القيمة المضافة: صافي كل ربع يُسدَّد في الشهر التالي لنهايته (الإقرار الربعي)
  const years = [...new Set([start.getUTCFullYear() - (start.getUTCMonth() < 3 ? 1 : 0), start.getUTCFullYear()])];
  for (const y of years) {
    const rep = await financeReport(parsePeriod(String(y), "year", today));
    for (const q of rep.vat) {
      const pay = new Date(Date.UTC(y, q.q * 3, 1)); // الشهر التالي لنهاية الربع
      if (q.net > 0 && pay >= start) add(lines.vat, pay, q.net);
    }
  }

  const round = (a: number[]) => a.map(r2);
  const inflow: FlowLine[] = [
    { key: "late", label: "متأخرات مستحقة (تحصيل غير مضمون)", values: round(includeLate ? lines.late : zero()), note: includeLate ? undefined : `مستبعدة من التوقع: ${formatSAR(r2(lines.late[0]))}` },
    { key: "invoices", label: "فواتير صادرة حسب تاريخ الاستحقاق", values: round(lines.invoices) },
    { key: "installments", label: "أقساط خطط السداد", values: round(lines.installments) },
    { key: "drafts", label: "مسودات فواتير (بعد إصدارها)", values: round(lines.drafts) },
    { key: "contracts", label: "الباقات والعقود السارية (لم تُفوتر بعد)", values: round(lines.contracts) },
    { key: "govFees", label: "استرداد رسوم حكومية دفعها المكتب", values: round(lines.govFees) },
  ];
  const outflow: FlowLine[] = [
    { key: "payroll", label: "الرواتب (حسب آخر مسير)", values: round(lines.payroll) },
    { key: "recurring", label: "المصروفات المتكررة (إيجار، اشتراكات…)", values: round(lines.recurring) },
    { key: "expenses", label: "مصروفات أخرى (متوسط 3 أشهر)", values: round(lines.expenses) },
    { key: "bills", label: "فواتير موردين آجلة (حسب الاستحقاق)", values: round(lines.bills) },
    { key: "purchases", label: "طلبات شراء معتمدة لم تُستلم", values: round(lines.purchases) },
    { key: "vat", label: "ضريبة القيمة المضافة المستحقة (ربعياً)", values: round(lines.vat) },
  ];
  const sum = (ls: FlowLine[]) => months.map((_, k) => r2(ls.reduce((s, l) => s + l.values[k], 0)));
  const ins = sum(inflow), outs = sum(outflow);
  return { months, inflow, outflow, ins, outs, net: ins.map((v, k) => r2(v - outs[k])), lateTotal: r2(lines.late[0]) };
}
