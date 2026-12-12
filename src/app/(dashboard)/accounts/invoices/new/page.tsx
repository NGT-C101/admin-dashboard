import type { InvoiceKind } from "@prisma/client";
import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { txNumber } from "@/lib/format";
import { getInvoiceSettings } from "@/lib/invoice-data";
import { invoiceNumber } from "@/lib/invoices";
import { dateKey, DAY_MS, riyadhToday } from "@/lib/time";
import { loadQuoteOptions } from "../../../requests/quotes/options";
import { createInvoice } from "../../invoice-actions";
import InvoiceFields, { type InvoiceDraft } from "../InvoiceFields";

type SP = { transactionId?: string; quoteId?: string; clientId?: string; companyId?: string };
const s = (v: unknown) => (v == null ? "" : String(v));

// فاتورة جديدة: فارغة، أو من معاملة منجزة (بنود عرض السعر المقبول إن وُجد، وإلا الأتعاب)، أو من عرض سعر
export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSection("accounts", "EDIT");
  const sp = await searchParams;
  const settings = await getInvoiceSettings();
  const draft: InvoiceDraft = {
    clientId: sp.clientId, companyId: sp.companyId, notes: settings.notes, items: [],
    dueDate: dateKey(new Date(riyadhToday().getTime() + settings.dueDays * DAY_MS)),
  };
  let source = "";
  let existing: { id: string; kind: InvoiceKind; number: number | null }[] = [];

  const quoteItems = (q: { items: { description: string; quantity: unknown; unitPrice: unknown; serviceTypeId: string | null }[] }) =>
    q.items.map((i) => ({ description: i.description, quantity: s(i.quantity), unitPrice: s(i.unitPrice), serviceTypeId: i.serviceTypeId }));

  if (sp.transactionId) {
    const t = await db.transaction.findUnique({
      where: { id: sp.transactionId },
      include: {
        company: { select: { id: true, clientId: true } }, serviceType: { select: { id: true, name: true } },
        quote: { include: { items: { orderBy: { order: "asc" } } } },
        invoices: { where: { kind: "INVOICE" }, select: { id: true, kind: true, number: true } },
      },
    });
    if (t) {
      Object.assign(draft, { clientId: t.company.clientId, companyId: t.company.id, transactionId: t.id });
      existing = t.invoices;
      if (t.quote?.status === "ACCEPTED" && t.quote.items.length) {
        draft.items = quoteItems(t.quote);
        draft.quoteId = t.quote.id;
        source = `المعاملة ${txNumber(t.number)} (بنود عرض السعر المقبول)`;
      } else {
        draft.items = [{ description: t.serviceType?.name ? `${t.serviceType.name} — ${t.title}` : t.title, quantity: "1", unitPrice: s(t.fee ?? ""), serviceTypeId: t.serviceType?.id ?? null }];
        source = `المعاملة ${txNumber(t.number)}`;
      }
    }
  } else if (sp.quoteId) {
    const q = await db.quote.findUnique({ where: { id: sp.quoteId }, include: { items: { orderBy: { order: "asc" } }, invoices: { where: { kind: "INVOICE" }, select: { id: true, kind: true, number: true } } } });
    if (q) {
      Object.assign(draft, { clientId: q.clientId, companyId: q.companyId, quoteId: q.id, transactionId: q.transactionId, items: quoteItems(q) });
      existing = q.invoices;
      source = "عرض السعر";
    }
  }
  const { clients, services, special } = await loadQuoteOptions(draft.clientId);

  return (
    <div className="space-y-6">
      <PageHeader title="فاتورة جديدة" crumbs={[{ label: "الفواتير", href: "/accounts/invoices" }, { label: "جديدة" }]} />
      {source && <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-800">البيانات مأخوذة من {source} — راجعها قبل الحفظ.</p>}
      {existing.length > 0 && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">
          تنبيه: لهذه المعاملة فاتورة سابقة: {existing.map((e, i) => <span key={e.id}>{i ? "، " : ""}<Link href={`/accounts/invoices/${e.id}`} className="link" dir="ltr">{invoiceNumber(e.kind, e.number)}</Link></span>)} — تأكد أنك لا تكرر الفوترة.
        </p>
      )}
      <div className="card p-5">
        <ActionForm action={createInvoice} submitLabel="حفظ كمسودة" resetOnSuccess={false}>
          <InvoiceFields clients={clients} services={services} special={special} draft={draft} />
        </ActionForm>
      </div>
    </div>
  );
}
