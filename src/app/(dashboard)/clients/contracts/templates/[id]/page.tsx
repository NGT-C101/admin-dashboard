import { notFound } from "next/navigation";
import { duplicateTemplate, saveTemplate } from "../../../contract-text-actions";
import ContentFields from "@/components/contracts/ContentFields";
import ActionForm from "@/components/ui/ActionForm";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { type Clause, TEMPLATE_TYPES } from "@/lib/contract-doc";
import { db } from "@/lib/db";

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  await requireSection("clients", "MANAGE");
  const { id } = await params;
  const t = id === "new" ? null : await db.contractTemplate.findUnique({ where: { id } });
  if (id !== "new" && !t) notFound();
  const content = t ? { title: t.title, preamble: t.preamble, clauses: t.clauses as Clause[] } : { title: "عقد تقديم خدمات", preamble: "", clauses: [{ title: "البند الأول", body: "" }] };

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader title={t ? t.name : "صيغة جديدة"} crumbs={[{ label: "صيغ العقود", href: "/clients/contracts/templates" }, { label: t ? t.name : "جديدة" }]}
        actions={t && <form action={duplicateTemplate}><input type="hidden" name="templateId" value={t.id} /><button className="btn-secondary">نسخ كصيغة جديدة</button></form>} />
      <div className="card p-5">
        <ActionForm action={saveTemplate} submitLabel="حفظ الصيغة" resetOnSuccess={false}>
          {t && <input type="hidden" name="templateId" value={t.id} />}
          <FieldGrid>
            <Field label="اسم الصيغة *"><input name="name" required defaultValue={t?.name} placeholder="مثال: عقد تأسيس شركة" className="input" /></Field>
            <Field label="نوع العقد"><select name="type" defaultValue={t?.type ?? "MONTHLY"} className="input">{Object.entries(TEMPLATE_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            {t && <Field label="الحالة"><select name="active" defaultValue={t.active ? "on" : "off"} className="input"><option value="on">مفعّلة</option><option value="off">موقوفة</option></select></Field>}
            <Field label="الخدمات المقترحة — خدمة في كل سطر (تُختار لكل عقد وتظهر مكان {{الخدمات}})" wide>
              <textarea name="servicesText" rows={8} defaultValue={t?.services.join("\n") ?? ""} className="input leading-7" />
            </Field>
          </FieldGrid>
          <ContentFields content={content} />
        </ActionForm>
      </div>
    </div>
  );
}
