// تنبيهات الحسابات اليومية: فواتير تجاوزت الاستحقاق، ومعاملات منجزة لم تُفوتر (مرة واحدة لكل فاتورة/معاملة)
import "server-only";
import { db } from "./db";
import { formatSAR, txNumber } from "./format";
import { getInvoiceSettings, readyToBillWhere } from "./invoice-data";
import { balanceOf, invoiceNumber } from "./invoices";
import { notify, sectionUsers } from "./notifications";

export async function invoiceAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  if (!(await getInvoiceSettings()).overdueAlerts) return 0;
  const [late, ready] = await Promise.all([
    db.invoice.findMany({
      where: { kind: "INVOICE", status: "ISSUED", dueDate: { lt: today } },
      select: { id: true, kind: true, number: true, total: true, paid: true, credited: true, client: { select: { name: true } } },
      orderBy: { dueDate: "asc" },
    }),
    db.transaction.findMany({
      where: readyToBillWhere(),
      select: { id: true, number: true, fee: true, company: { select: { name: true } } },
      orderBy: { stageChangedAt: "asc" },
    }),
  ]);
  const newLate = [];
  for (const i of late) if (balanceOf(i) > 0 && (await once(`inv-overdue:${i.id}`))) newLate.push(i);
  const newReady = [];
  for (const t of ready) if (await once(`inv-ready:${t.id}`)) newReady.push(t);
  if (!newLate.length && !newReady.length) return 0;

  const to = await sectionUsers("accounts", "EDIT");
  if (newLate.length) {
    await notify({
      to, kind: "ACCOUNTS", href: "/accounts/invoices?status=overdue",
      title: newLate.length === 1 ? "فاتورة تجاوزت تاريخ الاستحقاق" : `${newLate.length} فواتير تجاوزت تاريخ الاستحقاق`,
      body: newLate.slice(0, 6).map((i) => `${invoiceNumber(i.kind, i.number)} — ${i.client.name}: ${formatSAR(balanceOf(i))}`).join("\n"),
    });
  }
  if (newReady.length) {
    await notify({
      to, kind: "ACCOUNTS", href: "/accounts/invoices?status=ready",
      title: newReady.length === 1 ? "معاملة منجزة جاهزة للفوترة" : `${newReady.length} معاملات منجزة جاهزة للفوترة`,
      body: newReady.slice(0, 6).map((t) => `${txNumber(t.number)} — ${t.company.name}: ${formatSAR(t.fee)}`).join("\n"),
    });
  }
  return newLate.length + newReady.length;
}
