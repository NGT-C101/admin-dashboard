// فاتورة من معاملة: بنود عرض السعر المقبول إن وُجد، وإلا الخدمة + أتعاب المعاملة.
// مشتركة بين صفحة «فاتورة جديدة» وزر «إصدار الفاتورة» في صفحة المعاملة.
import "server-only";
import type { InvoiceKind } from "@prisma/client";
import { db } from "@/lib/db";
import { txNumber } from "@/lib/format";
import { quoteTotals } from "@/lib/quotes";

export type TxInvoiceItem = { description: string; quantity: number; unitPrice: number; serviceTypeId: string | null };
export type TxInvoiceDraft = {
  clientId: string; companyId: string; companyName: string; transactionId: string; quoteId: string | null;
  items: TxInvoiceItem[]; source: string; existing: { id: string; kind: InvoiceKind; number: number | null; status: string }[];
  totals: { subtotal: number; vatAmount: number; total: number };
};

export async function txInvoiceDraft(txId: string): Promise<TxInvoiceDraft | null> {
  const t = await db.transaction.findUnique({
    where: { id: txId },
    select: {
      id: true, number: true, title: true, fee: true,
      company: { select: { id: true, name: true, clientId: true } }, serviceType: { select: { id: true, name: true } },
      quote: { select: { id: true, status: true, items: { orderBy: { order: "asc" }, select: { description: true, quantity: true, unitPrice: true, serviceTypeId: true } } } },
      invoices: { where: { kind: "INVOICE" }, select: { id: true, kind: true, number: true, status: true } },
    },
  });
  if (!t) return null;
  const fromQuote = t.quote?.status === "ACCEPTED" && t.quote.items.length > 0;
  const items: TxInvoiceItem[] = fromQuote
    ? t.quote!.items.map((i) => ({ description: i.description, quantity: Number(i.quantity), unitPrice: Number(i.unitPrice), serviceTypeId: i.serviceTypeId }))
    : [{ description: t.serviceType?.name ? `${t.serviceType.name} — ${t.title}` : t.title, quantity: 1, unitPrice: Number(t.fee ?? 0), serviceTypeId: t.serviceType?.id ?? null }];
  return {
    clientId: t.company.clientId, companyId: t.company.id, companyName: t.company.name, transactionId: t.id,
    quoteId: fromQuote ? t.quote!.id : null, items, existing: t.invoices,
    source: `المعاملة ${txNumber(t.number)}${fromQuote ? " (بنود عرض السعر المقبول)" : ""}`,
    totals: quoteTotals(items),
  };
}
