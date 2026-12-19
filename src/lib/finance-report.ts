// التقارير المالية: قائمة الدخل، الاتجاه الشهري، ملخص ضريبة القيمة المضافة، أكبر العملاء والخدمات (خادم فقط)
import "server-only";
import { db } from "./db";

export type Period = { year: number; key: string; label: string; start: Date; end: Date };
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export const monthName = (m: number) => MONTHS[m];

// key: year | q1..q4 | m1..m12
export function parsePeriod(yearRaw: string | undefined, keyRaw: string | undefined, now: Date): Period {
  const year = /^\d{4}$/.test(yearRaw ?? "") ? Number(yearRaw) : now.getUTCFullYear();
  const key = /^(year|q[1-4]|m([1-9]|1[0-2]))$/.test(keyRaw ?? "") ? keyRaw! : "year";
  const d = (m: number) => new Date(Date.UTC(year, m, 1));
  if (key.startsWith("q")) { const q = Number(key[1]) - 1; return { year, key, label: `الربع ${q + 1} من ${year}`, start: d(q * 3), end: d(q * 3 + 3) }; }
  if (key.startsWith("m")) { const m = Number(key.slice(1)) - 1; return { year, key, label: `${MONTHS[m]} ${year}`, start: d(m), end: d(m + 1) }; }
  return { year, key, label: `سنة ${year}`, start: d(0), end: d(12) };
}

// الفترة السابقة المقابلة للمقارنة: الشهر السابق، أو الربع السابق، أو السنة السابقة
export function prevPeriod(p: Period): Period {
  if (p.key.startsWith("m")) { const m = Number(p.key.slice(1)); return m === 1 ? parsePeriod(String(p.year - 1), "m12", p.start) : parsePeriod(String(p.year), `m${m - 1}`, p.start); }
  if (p.key.startsWith("q")) { const q = Number(p.key[1]); return q === 1 ? parsePeriod(String(p.year - 1), "q4", p.start) : parsePeriod(String(p.year), `q${q - 1}`, p.start); }
  return parsePeriod(String(p.year - 1), "year", p.start);
}

// التغيّر بالنسبة المئوية (لا يُحسب على أساس صفري)
export const changePct = (now: number, before: number) => (before ? Math.round(((now - before) / Math.abs(before)) * 100) : null);

const n = (v: unknown) => Number(v ?? 0);
const r2 = (v: number) => Math.round(v * 100) / 100;

export async function financeReport(p: Period) {
  const yStart = new Date(Date.UTC(p.year, 0, 1)), yEnd = new Date(Date.UTC(p.year + 1, 0, 1));
  const [invoices, payments, expenses, runs, purchases] = await Promise.all([
    db.invoice.findMany({
      where: { status: "ISSUED", issueDate: { gte: yStart, lt: yEnd } },
      select: {
        id: true, kind: true, number: true, issueDate: true, subtotal: true, vatAmount: true, total: true,
        client: { select: { id: true, name: true } }, company: { select: { name: true } },
        items: { select: { lineTotal: true, serviceType: { select: { name: true } } } },
      },
      orderBy: [{ issueDate: "asc" }, { number: "asc" }],
    }),
    db.invoicePayment.findMany({
      where: { paidOn: { gte: yStart, lt: yEnd } },
      select: { paidOn: true, amount: true, method: true, reference: true, invoice: { select: { kind: true, number: true, client: { select: { name: true } } } } },
      orderBy: { paidOn: "asc" },
    }),
    db.expense.findMany({
      where: { date: { gte: yStart, lt: yEnd } },
      select: { number: true, date: true, category: true, description: true, amount: true, vatAmount: true, payee: true, supplier: { select: { name: true } }, invoiceRef: true },
      orderBy: { date: "asc" },
    }),
    db.payrollRun.findMany({ where: { month: { startsWith: `${p.year}-` }, status: { in: ["APPROVED", "PAID"] } }, select: { month: true, slips: { select: { gross: true } } } }),
    db.purchaseRequest.findMany({ where: { status: "RECEIVED", receivedAt: { gte: yStart, lt: yEnd } }, select: { receivedAt: true, totalActual: true } }),
  ]);

  const inP = (d: Date | null) => !!d && d >= p.start && d < p.end;
  const sign = (k: string) => (k === "CREDIT_NOTE" ? -1 : 1);

  // الاتجاه الشهري للسنة كاملة
  const months = Array.from({ length: 12 }, (_, m) => ({ m, revenue: 0, collected: 0, expenses: 0, profit: 0 }));
  for (const i of invoices) months[i.issueDate!.getUTCMonth()].revenue += sign(i.kind) * n(i.subtotal);
  for (const x of payments) months[x.paidOn.getUTCMonth()].collected += n(x.amount);
  for (const e of expenses) months[e.date.getUTCMonth()].expenses += n(e.amount) - n(e.vatAmount);
  for (const r of runs) months[Number(r.month.slice(5, 7)) - 1].expenses += r.slips.reduce((s, x) => s + n(x.gross), 0);
  for (const x of purchases) months[x.receivedAt!.getUTCMonth()].expenses += n(x.totalActual);
  for (const m of months) { m.revenue = r2(m.revenue); m.collected = r2(m.collected); m.expenses = r2(m.expenses); m.profit = r2(m.revenue - m.expenses); }

  // قائمة الدخل للفترة
  const pInv = invoices.filter((i) => inP(i.issueDate));
  const revenue = r2(pInv.reduce((s, i) => s + sign(i.kind) * n(i.subtotal), 0));
  const creditNotes = r2(pInv.filter((i) => i.kind === "CREDIT_NOTE").reduce((s, i) => s + n(i.subtotal), 0));
  const cats = new Map<string, number>();
  for (const e of expenses.filter((x) => inP(x.date))) cats.set(e.category, (cats.get(e.category) ?? 0) + n(e.amount) - n(e.vatAmount));
  const salaries = r2(runs.filter((r) => inP(new Date(`${r.month}-01T00:00:00Z`))).reduce((s, r) => s + r.slips.reduce((a, x) => a + n(x.gross), 0), 0));
  const purchasesTotal = r2(purchases.filter((x) => inP(x.receivedAt)).reduce((s, x) => s + n(x.totalActual), 0));
  const expenseLines = [
    ...(salaries ? [{ label: "الرواتب (مسيرات معتمدة)", value: salaries, auto: true }] : []),
    ...(purchasesTotal ? [{ label: "المشتريات المستلمة (شامل الضريبة)", value: purchasesTotal, auto: true }] : []),
    ...[...cats.entries()].map(([label, value]) => ({ label, value: r2(value), auto: false })),
  ].sort((a, b) => b.value - a.value);
  const totalExpenses = r2(expenseLines.reduce((s, l) => s + l.value, 0));
  const collected = r2(payments.filter((x) => inP(x.paidOn)).reduce((s, x) => s + n(x.amount), 0));

  // ضريبة القيمة المضافة لكل ربع من السنة
  const vat = [0, 1, 2, 3].map((q) => {
    const inQ = (d: Date | null) => !!d && Math.floor(d.getUTCMonth() / 3) === q;
    const sales = r2(invoices.filter((i) => inQ(i.issueDate)).reduce((s, i) => s + sign(i.kind) * n(i.subtotal), 0));
    const output = r2(invoices.filter((i) => inQ(i.issueDate)).reduce((s, i) => s + sign(i.kind) * n(i.vatAmount), 0));
    const input = r2(expenses.filter((e) => inQ(e.date)).reduce((s, e) => s + n(e.vatAmount), 0));
    return { q: q + 1, sales, output, input, net: r2(output - input) };
  });

  // أكبر العملاء والخدمات في الفترة (صافي قبل الضريبة)
  const clients = new Map<string, { id: string; name: string; value: number; count: number }>();
  const services = new Map<string, number>();
  for (const i of pInv) {
    const c = clients.get(i.client.id) ?? { id: i.client.id, name: i.client.name, value: 0, count: 0 };
    c.value += sign(i.kind) * n(i.subtotal); if (i.kind === "INVOICE") c.count++;
    clients.set(i.client.id, c);
    for (const it of i.items) { const k = it.serviceType?.name ?? "بنود أخرى"; services.set(k, (services.get(k) ?? 0) + sign(i.kind) * n(it.lineTotal)); }
  }
  const topClients = [...clients.values()].map((c) => ({ ...c, value: r2(c.value) })).sort((a, b) => b.value - a.value).slice(0, 10);
  const topServices = [...services.entries()].map(([name, value]) => ({ name, value: r2(value) })).sort((a, b) => b.value - a.value).slice(0, 10);

  return {
    months, revenue, creditNotes, collected, expenseLines, totalExpenses, profit: r2(revenue - totalExpenses), vat, topClients, topServices,
    rows: { invoices: pInv, payments: payments.filter((x) => inP(x.paidOn)), expenses: expenses.filter((x) => inP(x.date)) },
  };
}
