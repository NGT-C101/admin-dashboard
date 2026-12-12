// فاتورة العميل من رابط «حساب العميل» (للعرض والطباعة/التنزيل PDF)
import { notFound } from "next/navigation";
import InvoiceDocument from "@/components/InvoiceDocument";
import { db } from "@/lib/db";
import { validPortalToken } from "@/lib/portal";

export const metadata = { title: "فاتورة", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function ClientInvoicePage({ params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const client = validPortalToken(token) ? await db.client.findUnique({ where: { portalToken: token }, select: { id: true } }) : null;
  if (!client) notFound();
  const doc = await InvoiceDocument({ id, backHref: `/account/${token}`, clientId: client.id });
  if (!doc) notFound();
  return <main className="min-h-screen bg-[#eef2f1] px-3 py-6 print:bg-white print:p-0">{doc}</main>;
}
