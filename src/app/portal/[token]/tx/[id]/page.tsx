// تفاصيل معاملة داخل بوابة العميل
import Link from "next/link";
import { notFound } from "next/navigation";
import ClientTxView, { loadClientTx } from "@/components/portal/ClientTxView";
import { portalClient, portalHref, portalTxWhere } from "@/lib/client-portal";
import { portalT } from "@/lib/portal-i18n";

export async function generateMetadata() { return { title: (await portalT()).t.titles.tx }; }

export default async function PortalTxPage({ params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const client = await portalClient(token);
  if (!client) return null;
  const tx = await loadClientTx({ id, ...portalTxWhere(client.id) });
  if (!tx) notFound();
  const { lang, t } = await portalT();
  return (
    <div>
      <div className="px-5 pt-4 sm:px-6"><Link href={portalHref(token, "/transactions")} className="text-sm font-semibold text-[#0d1a3d] hover:underline">{t.tx.back}</Link></div>
      <ClientTxView tx={tx} keys={{ portal: token, txId: id }} lang={lang} />
    </div>
  );
}
