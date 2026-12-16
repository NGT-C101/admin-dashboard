// تفاصيل معاملة داخل بوابة العميل
import Link from "next/link";
import { notFound } from "next/navigation";
import ClientTxView, { loadClientTx } from "@/components/portal/ClientTxView";
import { portalClient, portalHref, portalTxWhere } from "@/lib/client-portal";

export const metadata = { title: "تفاصيل المعاملة" };

export default async function PortalTxPage({ params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const client = await portalClient(token);
  if (!client) return null;
  const tx = await loadClientTx({ id, ...portalTxWhere(client.id) });
  if (!tx) notFound();
  return (
    <div>
      <div className="px-5 pt-4 sm:px-6"><Link href={portalHref(token, "/transactions")} className="text-sm font-semibold text-[#0d1a3d] hover:underline">→ كل المعاملات</Link></div>
      <ClientTxView tx={tx} keys={{ portal: token, txId: id }} />
    </div>
  );
}
