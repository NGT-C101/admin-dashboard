import ActionForm from "@/components/ui/ActionForm";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { createContract } from "../../contract-actions";
import ContractFields, { loadContractClients } from "../fields";

export default async function NewContractPage({ searchParams }: { searchParams: Promise<{ clientId?: string; companyId?: string }> }) {
  await requireSection("clients", "EDIT");
  const { clientId, companyId } = await searchParams;
  const [clients, templates] = await Promise.all([
    loadContractClients(db),
    db.contractTemplate.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, type: true } }),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title="عقد جديد" crumbs={[{ label: "العقود والاتفاقيات", href: "/clients/contracts" }, { label: "جديد" }]} />
      <div className="card p-5">
        <ActionForm action={createContract} submitLabel="حفظ العقد">
          {templates.length > 0 && (
            <div className="rounded-xl border border-gold-300 bg-gold-100/40 p-4 space-y-2">
              <Field label="صيغة العقد">
                <select name="templateId" defaultValue={templates.find((t) => t.type === "MONTHLY")?.id ?? templates[0].id} className="input">
                  <option value="">بدون نص (تسجيل عقد فقط)</option>
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </Field>
              <p className="text-xs text-neutral-600">يُنشأ نص العقد من الصيغة ببياناتك وبيانات العميل، وتقدر تعدّله لهذا العميل وتطبعه من صفحة العقد. لو تركت تاريخ النهاية فارغاً تكون المدة 12 شهراً.</p>
            </div>
          )}
          <ContractFields clients={clients} clientId={clientId} companyId={companyId} />
        </ActionForm>
      </div>
    </div>
  );
}
