// تسجيل سيارة جديدة: تُنشأ أصلاً في «الأصول والعُهد» (تصنيف السيارات) مع بياناتها
import { VehicleFields } from "@/components/fleet/FleetParts";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { createVehicle } from "../actions";

export const metadata = { title: "سيارة جديدة" };

export default async function NewVehiclePage() {
  await requireSection("admin-affairs", "EDIT");
  return (
    <div className="space-y-6">
      <PageHeader title="سيارة جديدة" crumbs={[{ label: "الشؤون الإدارية" }, { label: "أسطول السيارات", href: "/admin-affairs/fleet" }, { label: "سيارة جديدة" }]} />
      <section className="card p-5">
        <ActionForm action={createVehicle} submitLabel="حفظ السيارة" className="space-y-4">
          <VehicleFields />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="تاريخ الشراء"><DateField name="purchaseDate" /></Field>
            <Field label="سعر الشراء (ر.س)"><input name="purchasePrice" inputMode="decimal" className="input" /></Field>
          </div>
          <p className="text-xs text-neutral-500">تُسجَّل السيارة أصلاً في «الأصول والعُهد»؛ ومن صفحة الأصل تُسلَّم لسائقها كعهدة يقرّ باستلامها.</p>
        </ActionForm>
      </section>
    </div>
  );
}
