import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { createTransaction } from "../../actions";
import TransactionFields, { loadTxOptions } from "../../fields";
import RequiredDocsHint from "@/components/clients/RequiredDocsHint";
import TxServiceHint from "@/components/TxServiceHint";
import { txNumber } from "@/lib/format";
import { validDocTypesByCompany } from "@/lib/client-service";

export default async function NewTransactionPage({
  searchParams,
}: { searchParams: Promise<{ companyId?: string; clientId?: string; title?: string; description?: string; serviceId?: string; workerId?: string; complianceId?: string; dealId?: string }> }) {
  await requireSection("requests", "EDIT");
  const { companyId, clientId, title, description, serviceId, workerId, complianceId, dealId } = await searchParams;
  const clip = (v: string | undefined, n: number) => v?.slice(0, n);
  const options = await loadTxOptions(db, clientId);
  // المستندات المطلوبة لكل خدمة وما هو متوفر لكل شركة (للتلميح الفوري)
  const [reqDocs, available, slaRows, openTx] = await Promise.all([
    db.serviceType.findMany({ where: { active: true, requiredDocs: { isEmpty: false } }, select: { id: true, requiredDocs: true } }),
    validDocTypesByCompany(options.companies.map((c) => c.id)),
    db.serviceType.findMany({ where: { active: true, slaDays: { not: null } }, select: { id: true, slaDays: true } }),
    // المعاملات الجارية (للتنبيه عند فتح معاملة مكررة لنفس الشركة والخدمة)
    db.transaction.findMany({
      where: { stage: { kind: "OPEN" }, serviceTypeId: { not: null }, companyId: { in: options.companies.map((c) => c.id) } },
      select: { id: true, number: true, title: true, companyId: true, serviceTypeId: true }, take: 3000,
    }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="معاملة جديدة" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "جديدة" }]} />
      <div className="card p-5">
        {options.companies.length === 0 ? (
          <p className="text-sm text-neutral-600">
            يجب تسجيل شركة أولاً. انتقل إلى <Link href="/clients/directory" className="link">العملاء</Link> وأضف العميل وشركته.
          </p>
        ) : (
          <ActionForm action={createTransaction} submitLabel="إنشاء المعاملة">
            {workerId && <input type="hidden" name="workerId" value={workerId} />}
            {complianceId && <input type="hidden" name="complianceId" value={complianceId} />}
            {dealId && <input type="hidden" name="dealId" value={dealId} />}
            <TransactionFields options={options} companyId={companyId}
              preset={{ title: clip(title, 200), description: clip(description, 2000), serviceId: clip(serviceId, 40) }} />
            <TxServiceHint sla={Object.fromEntries(slaRows.map((s) => [s.id, s.slaDays!]))}
              open={openTx.map((t) => ({ id: t.id, no: txNumber(t.number), title: t.title, companyId: t.companyId, serviceTypeId: t.serviceTypeId! }))} />
            <RequiredDocsHint required={Object.fromEntries(reqDocs.map((s) => [s.id, s.requiredDocs]))} available={available} />
          </ActionForm>
        )}
      </div>
    </div>
  );
}
