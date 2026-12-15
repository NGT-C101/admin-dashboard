import Link from "next/link";
import { redirect } from "next/navigation";
import ActionForm from "@/components/ui/ActionForm";
import PageHeader from "@/components/ui/PageHeader";
import { orgIcon } from "@/components/sections/OrgIcon";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ORG_ARTS, ORG_ICONS, canManageOrg } from "@/lib/org";
import { deleteOrgSection, deleteOrgUnit, saveOrgSection, saveOrgUnit } from "./actions";

export const dynamic = "force-dynamic";

type Emp = { id: string; fullName: string; jobTitle: string };

function ManagerSelect({ name = "managerId", value, staff, label }: { name?: string; value?: string | null; staff: Emp[]; label: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <select name={name} defaultValue={value ?? ""} className="input">
        <option value="">— لم يُحدَّد —</option>
        {staff.map((e) => <option key={e.id} value={e.id}>{e.fullName} — {e.jobTitle}</option>)}
      </select>
    </label>
  );
}

function SectionFields({ s, staff }: { s?: { name: string; description: string | null; icon: string; art: string; order: number; managerId: string | null }; staff: Emp[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className="block text-sm"><span className="mb-1 block font-medium">اسم القسم *</span><input name="name" required defaultValue={s?.name} className="input" placeholder="مثال: الدعم الفني" /></label>
      <label className="block text-sm sm:col-span-2"><span className="mb-1 block font-medium">الوصف (يظهر على البطاقة)</span><input name="description" defaultValue={s?.description ?? ""} maxLength={160} className="input" /></label>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">الأيقونة</span>
        <select name="icon" defaultValue={s?.icon ?? "building"} className="input">
          {Object.entries(ORG_ICONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">رسمة البطاقة</span>
        <select name="art" defaultValue={s?.art ?? "admin-affairs"} className="input">
          {Object.entries(ORG_ARTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <label className="block text-sm"><span className="mb-1 block font-medium">الترتيب</span><input name="order" type="number" min={0} max={999} defaultValue={s?.order ?? 0} className="input" /></label>
      <ManagerSelect value={s?.managerId} staff={staff} label="مدير القسم" />
    </div>
  );
}

// إدارة الأقسام الإدارية وإداراتها (مدير النظام أو الإدارة الكاملة على الموظفين)
export default async function OrgManagePage() {
  const user = await requireUser();
  if (!canManageOrg(user)) redirect("/org");
  const [sections, staff] = await Promise.all([
    db.orgSection.findMany({
      orderBy: [{ order: "asc" }, { name: "asc" }],
      include: { units: { orderBy: [{ order: "asc" }, { name: "asc" }] } },
    }),
    db.employee.findMany({ where: { status: { not: "TERMINATED" } }, select: { id: true, fullName: true, jobTitle: true }, orderBy: { fullName: "asc" } }),
  ]);

  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader
        title="إدارة الأقسام الإدارية"
        subtitle="أضف الأقسام وإداراتها وحدّد مديريها. اسم القسم هو نفسه خانة «الإدارة» في ملف الموظف."
        crumbs={[{ label: "الأقسام الإدارية", href: "/org" }, { label: "الإدارة" }]}
      />

      <section className="card p-5 space-y-4">
        <h2 className="font-semibold">إضافة قسم جديد</h2>
        <ActionForm action={saveOrgSection} submitLabel="إضافة القسم" className="space-y-4">
          <SectionFields staff={staff} />
        </ActionForm>
      </section>

      {sections.map((s) => {
        const Icon = orgIcon(s.icon);
        return (
          <details key={s.id} id={`s-${s.id}`} className="card p-5 group">
            <summary className="flex cursor-pointer items-center justify-between gap-3">
              <span className="flex items-center gap-3 font-semibold text-lg">
                <Icon size={22} className="text-gold-600" aria-hidden="true" /> {s.name}
                <span className="text-sm font-normal text-neutral-500">{s.units.length} إدارات</span>
              </span>
              <Link href={`/org/${s.id}`} className="text-sm underline">عرض القسم</Link>
            </summary>

            <div className="mt-5 space-y-6">
              <ActionForm action={saveOrgSection} submitLabel="حفظ القسم" resetOnSuccess={false} className="space-y-4">
                <input type="hidden" name="id" value={s.id} />
                <SectionFields s={s} staff={staff} />
              </ActionForm>

              <div className="space-y-3">
                <h3 className="font-semibold">إدارات القسم</h3>
                {s.units.length === 0 && <p className="text-sm text-neutral-500">لا توجد إدارات بعد.</p>}
                {s.units.map((u) => (
                  <div key={u.id} className="rounded-xl border border-neutral-200 p-3 space-y-2">
                    <ActionForm action={saveOrgUnit} submitLabel="حفظ" resetOnSuccess={false} className="grid gap-3 sm:grid-cols-[2fr_2fr_90px_auto] sm:items-end">
                      <input type="hidden" name="id" value={u.id} />
                      <input type="hidden" name="sectionId" value={s.id} />
                      <label className="block text-sm"><span className="mb-1 block font-medium">اسم الإدارة</span><input name="name" required defaultValue={u.name} className="input" /></label>
                      <ManagerSelect value={u.managerId} staff={staff} label="مدير الإدارة" />
                      <label className="block text-sm"><span className="mb-1 block font-medium">الترتيب</span><input name="order" type="number" min={0} max={999} defaultValue={u.order} className="input" /></label>
                    </ActionForm>
                    <ActionForm action={deleteOrgUnit} submitLabel="حذف الإدارة" confirm={`حذف إدارة «${u.name}»؟ يبقى موظفوها في القسم بدون إدارة محددة.`}>
                      <input type="hidden" name="id" value={u.id} />
                    </ActionForm>
                  </div>
                ))}
                <ActionForm action={saveOrgUnit} submitLabel="إضافة الإدارة" className="grid gap-3 rounded-xl border border-dashed border-neutral-300 p-3 sm:grid-cols-[2fr_2fr_90px_auto] sm:items-end">
                  <input type="hidden" name="sectionId" value={s.id} />
                  <label className="block text-sm"><span className="mb-1 block font-medium">إدارة جديدة</span><input name="name" required className="input" placeholder="اسم الإدارة" /></label>
                  <ManagerSelect staff={staff} label="مدير الإدارة" />
                  <label className="block text-sm"><span className="mb-1 block font-medium">الترتيب</span><input name="order" type="number" min={0} max={999} defaultValue={s.units.length} className="input" /></label>
                </ActionForm>
              </div>

              <ActionForm action={deleteOrgSection} submitLabel="حذف القسم" confirm={`حذف قسم «${s.name}» وكل إداراته؟`}>
                <input type="hidden" name="id" value={s.id} />
              </ActionForm>
            </div>
          </details>
        );
      })}
    </div>
  );
}
