// بند جديد: رخصة أو شهادة أو اشتراك أو تأمين أو عقد خدمة للشركة
import OrgItemFields from "@/components/org-items/OrgItemFields";
import ActionForm from "@/components/ui/ActionForm";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { createOrgItem } from "../actions";

export const metadata = { title: "بند جديد — التراخيص والاشتراكات" };

export default async function NewOrgItemPage() {
  await requireSection("admin-affairs", "EDIT");
  const users = await db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  return (
    <div className="space-y-6">
      <PageHeader title="بند جديد" crumbs={[{ label: "الشؤون الإدارية" }, { label: "التراخيص والاشتراكات", href: "/admin-affairs/licenses" }, { label: "بند جديد" }]} />
      <section className="card p-5">
        <ActionForm action={createOrgItem} submitLabel="حفظ" className="space-y-4"><OrgItemFields users={users} /></ActionForm>
      </section>
    </div>
  );
}
