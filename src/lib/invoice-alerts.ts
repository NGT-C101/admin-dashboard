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
      select: { id: true, kind: true, number: true, total: true, paid: true, credited: true, debited: true, client: { select: { name: true } } },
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

// مسودات فواتير العقود: باقة شهرية سارية كل شهر، وعقد سنوي في شهر بدايته كل سنة (تُراجع وتُصدر يدوياً)
export async function contractDrafts(today: Date, once: (key: string) => Promise<boolean>) {
  const s = await getInvoiceSettings();
  if (!s.contractDrafts) return 0;
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const contracts = await db.contract.findMany({
    where: {
      type: { in: ["MONTHLY", "ANNUAL"] }, value: { gt: 0 }, companyId: { not: null }, cancelledAt: null,
      startDate: { lte: today }, OR: [{ endDate: null }, { endDate: { gte: monthStart } }],
    },
    select: { id: true, number: true, title: true, type: true, value: true, startDate: true, clientId: true, companyId: true, createdById: true },
  });
  const { lineTotal, quoteTotals } = await import("./quotes");
  const { periodLabel } = await import("./tx-finance");
  const dueDate = new Date(today.getTime() + s.dueDays * 86400000);
  let made = 0;
  for (const c of contracts) {
    const monthly = c.type === "MONTHLY";
    if (!monthly && c.startDate.getUTCMonth() !== today.getUTCMonth()) continue;
    const period = monthly ? `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, "0")}` : String(today.getUTCFullYear());
    if (await db.invoice.findFirst({ where: { contractId: c.id, period }, select: { id: true } })) continue;
    if (!(await once(`inv-contract:${c.id}:${period}`))) continue;
    const price = Number(c.value);
    const item = { description: `${monthly ? "باقة شهرية" : "عقد سنوي"} — ${c.title} — ${monthly ? periodLabel(monthStart) : `سنة ${period}`}`, quantity: 1, unitPrice: price, serviceTypeId: null, order: 0 };
    await db.invoice.create({
      data: {
        clientId: c.clientId, companyId: c.companyId!, contractId: c.id, period, dueDate, notes: s.notes, createdById: c.createdById,
        ...quoteTotals([item]), items: { create: [{ ...item, lineTotal: lineTotal(item) }] },
      },
    });
    made++;
  }
  if (made) {
    await notify({
      to: await sectionUsers("accounts", "EDIT"), kind: "ACCOUNTS", href: "/accounts/invoices?status=draft",
      title: made === 1 ? "مسودة فاتورة عقد جاهزة للمراجعة" : `${made} مسودات فواتير عقود جاهزة للمراجعة`,
      body: "أُنشئت تلقائياً من الباقات الشهرية والعقود السنوية — راجعها وأصدرها.",
    });
  }
  return made;
}
