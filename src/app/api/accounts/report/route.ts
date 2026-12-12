// تصدير التقرير المالي للفترة إلى Excel: الملخص، الفواتير، الدفعات، المصروفات، الضريبة
import { can, getCurrentUser } from "@/lib/auth";
import { ExcelJS, addSheet, xlsxResponse } from "@/lib/excel";
import { financeReport, monthName, parsePeriod } from "@/lib/finance-report";
import { expenseNumber } from "@/lib/expenses";
import { METHOD_LABELS, invoiceNumber } from "@/lib/invoices";
import { riyadhToday } from "@/lib/time";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !can(user, "accounts")) return new Response("غير مسموح", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const p = parsePeriod(sp.get("year") ?? undefined, sp.get("period") ?? undefined, riyadhToday());
  const r = await financeReport(p);
  const wb = new ExcelJS.Workbook();
  addSheet(wb, "الملخص", [{ header: "البند", key: "k", width: 40 }, { header: "المبلغ", key: "v", money: true }], [
    { k: `الفترة: ${p.label}`, v: null },
    { k: "الإيرادات (قبل الضريبة)", v: r.revenue },
    ...r.expenseLines.map((l) => ({ k: `مصروف: ${l.label}`, v: -l.value })),
    { k: "إجمالي المصروفات", v: -r.totalExpenses },
    { k: "صافي الربح", v: r.profit },
    { k: "المحصّل (شامل الضريبة)", v: r.collected },
  ]);
  addSheet(wb, "شهري", [{ header: "الشهر", key: "m" }, { header: "الإيرادات", key: "revenue", money: true }, { header: "المحصّل", key: "collected", money: true }, { header: "المصروفات", key: "expenses", money: true }, { header: "الربح", key: "profit", money: true }],
    r.months.map((m) => ({ ...m, m: monthName(m.m) })));
  addSheet(wb, "الفواتير", [
    { header: "الرقم", key: "no" }, { header: "النوع", key: "kind" }, { header: "التاريخ", key: "date", date: true }, { header: "العميل", key: "client", width: 28 },
    { header: "الشركة", key: "company", width: 28 }, { header: "قبل الضريبة", key: "sub", money: true }, { header: "الضريبة", key: "vat", money: true }, { header: "الإجمالي", key: "total", money: true },
  ], r.rows.invoices.map((i) => {
    const s = i.kind === "CREDIT_NOTE" ? -1 : 1;
    return { no: invoiceNumber(i.kind, i.number), kind: i.kind === "CREDIT_NOTE" ? "إشعار دائن" : "فاتورة", date: i.issueDate, client: i.client.name, company: i.company.name, sub: s * Number(i.subtotal), vat: s * Number(i.vatAmount), total: s * Number(i.total) };
  }));
  addSheet(wb, "الدفعات", [{ header: "التاريخ", key: "date", date: true }, { header: "الفاتورة", key: "inv" }, { header: "العميل", key: "client", width: 28 }, { header: "المبلغ", key: "amount", money: true }, { header: "الطريقة", key: "method" }, { header: "المرجع", key: "ref" }],
    r.rows.payments.map((x) => ({ date: x.paidOn, inv: invoiceNumber(x.invoice.kind, x.invoice.number), client: x.invoice.client.name, amount: Number(x.amount), method: METHOD_LABELS[x.method], ref: x.reference ?? "" })));
  addSheet(wb, "المصروفات", [
    { header: "الرقم", key: "no" }, { header: "التاريخ", key: "date", date: true }, { header: "الفئة", key: "cat", width: 24 }, { header: "الوصف", key: "desc", width: 36 },
    { header: "المستفيد", key: "payee", width: 24 }, { header: "المبلغ", key: "amount", money: true }, { header: "ضريبة المدخلات", key: "vat", money: true }, { header: "فاتورة المورد", key: "ref" },
  ], r.rows.expenses.map((e) => ({ no: expenseNumber(e.number), date: e.date, cat: e.category, desc: e.description, payee: e.supplier?.name ?? e.payee ?? "", amount: Number(e.amount), vat: Number(e.vatAmount), ref: e.invoiceRef ?? "" })));
  addSheet(wb, "الضريبة", [{ header: "الربع", key: "q" }, { header: "المبيعات الخاضعة", key: "sales", money: true }, { header: "ضريبة المخرجات", key: "output", money: true }, { header: "ضريبة المدخلات", key: "input", money: true }, { header: "الصافي", key: "net", money: true }],
    r.vat.map((v) => ({ ...v, q: `الربع ${v.q} ${p.year}` })));
  return xlsxResponse(wb, `التقرير-المالي-${p.year}-${p.key}.xlsx`);
}
