import ActionForm from "@/components/ui/ActionForm";
import PageHeader from "@/components/ui/PageHeader";
import DealFields from "@/components/clients/DealFields";
import { requireSection } from "@/lib/auth";
import { dealOptions } from "@/lib/client-ops";
import { createDeal } from "../../deal-actions";

export const metadata = { title: "صفقة جديدة" };

export default async function NewDealPage({ searchParams }: {
  searchParams: Promise<{ clientId?: string; title?: string; serviceId?: string; source?: string; notes?: string; key?: string; campaignId?: string; eventId?: string; guestId?: string; name?: string; phone?: string }>;
}) {
  const user = await requireSection("clients", "EDIT");
  const sp = await searchParams;
  const opts = await dealOptions();
  return (
    <div className="space-y-6">
      <PageHeader title="صفقة جديدة" crumbs={[{ label: "مسار المبيعات", href: "/clients/pipeline" }, { label: "جديدة" }]} />
      <div className="card p-5">
        <ActionForm action={createDeal} submitLabel="إنشاء الصفقة" resetOnSuccess={false}>
          {sp.key && <input type="hidden" name="opportunityKey" value={sp.key} />}
          {sp.guestId && <input type="hidden" name="guestId" value={sp.guestId} />}
          <DealFields opts={opts} me={user.id} preset={{ clientId: sp.clientId, title: sp.title, serviceId: sp.serviceId, source: sp.source, notes: sp.notes, campaignId: sp.campaignId, eventId: sp.eventId, newClientName: sp.name, newClientPhone: sp.phone }} />
        </ActionForm>
      </div>
    </div>
  );
}
