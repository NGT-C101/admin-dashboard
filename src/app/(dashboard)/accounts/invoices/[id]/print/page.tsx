import { notFound } from "next/navigation";
import InvoiceDocument from "@/components/InvoiceDocument";
import { requireSection } from "@/lib/auth";

// الفاتورة الضريبية / الإشعار بصيغة A4 للطباعة
export default async function InvoicePrintPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSection("accounts");
  const { id } = await params;
  const doc = await InvoiceDocument({ id, backHref: `/accounts/invoices/${id}` });
  if (!doc) notFound();
  return doc;
}
