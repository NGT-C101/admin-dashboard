import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { DOC_TYPE_LABELS, docTypesFor } from "@/lib/documents";
import { saveRequiredDocs } from "../required-docs-actions";

export const metadata = { title: "المستندات المطلوبة لكل خدمة" };

export default async function RequiredDocsPage() {
  const user = await requireSection("clients");
  const manage = can(user, "clients", "MANAGE");
  const [services, entities] = await Promise.all([
    db.serviceType.findMany({ where: { active: true }, orderBy: { order: "asc" }, select: { id: true, name: true, govEntityId: true, requiredDocs: true } }),
    db.govEntity.findMany({ where: { active: true }, orderBy: { order: "asc" }, select: { id: true, name: true } }),
  ]);
  const types = docTypesFor("company");
  const groups = [
    ...entities.map((e) => ({ id: e.id, name: e.name, items: services.filter((s) => s.govEntityId === e.id) })),
    { id: "general", name: "خدمات عامة", items: services.filter((s) => !s.govEntityId) },
  ].filter((g) => g.items.length);
  const set = services.filter((s) => s.requiredDocs.length).length;

  return (
    <div className="space-y-6">
      <PageHeader title="المستندات المطلوبة لكل خدمة" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "الشركات", href: "/clients/companies" }, { label: "المستندات المطلوبة" }]} />
      <p className="text-sm text-navy-100">
        حدّد المستندات التي يجب توفرها (سارية) قبل البدء في كل خدمة. تظهر حالتها تلقائياً عند إنشاء المعاملة وفي صفحتها وفي ملف الشركة،
        مع زر لطلب الناقص من العميل عبر واتساب. يُقبل المستند المرفوع في ملف الشركة أو في ملف العميل. ({set} من {services.length} خدمة محدّدة)
      </p>
      {groups.map((g) => (
        <details key={g.id} className="card" open={groups.length <= 2}>
          <summary className="cursor-pointer select-none p-4 font-semibold">{g.name} <span className="text-xs font-normal text-neutral-500">({g.items.length} خدمة)</span></summary>
          <ul className="divide-y divide-neutral-100 border-t border-neutral-100">
            {g.items.map((s) => (
              <li key={s.id} className="p-4">
                <form action={saveRequiredDocs} className="space-y-2">
                  <input type="hidden" name="id" value={s.id} />
                  <p className="font-medium">{s.name}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {types.map((t) => (
                      <label key={t} className="flex items-center gap-1.5 text-sm">
                        <input type="checkbox" name="docs" value={t} defaultChecked={s.requiredDocs.includes(t)} disabled={!manage} className="size-4 accent-brand-600" />
                        {DOC_TYPE_LABELS[t]}
                      </label>
                    ))}
                  </div>
                  {manage && <button className="btn-secondary !px-3 !py-1 !text-xs">حفظ</button>}
                </form>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}
