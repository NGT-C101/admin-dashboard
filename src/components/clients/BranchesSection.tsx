// فروع الشركة (سجلات فرعية ورخصها)
import Link from "next/link";
import type { CompanyBranch } from "@prisma/client";
import { ExpiryCell } from "@/components/clients/WorkersSection";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import { deleteBranch, saveBranch } from "@/app/(dashboard)/clients/rep-actions";
import { dayInput } from "@/lib/pr";

function BranchForm({ companyId, b }: { companyId: string; b?: CompanyBranch }) {
  return (
    <ActionForm action={saveBranch} submitLabel={b ? "حفظ" : "إضافة الفرع"} resetOnSuccess={!b}>
      <input type="hidden" name="companyId" value={companyId} />
      {b && <input type="hidden" name="id" value={b.id} />}
      <FieldGrid>
        <Field label="اسم الفرع"><input name="name" required defaultValue={b?.name} className="input" placeholder="مثال: فرع جدة" /></Field>
        <Field label="السجل الفرعي"><input name="crNumber" dir="ltr" defaultValue={b?.crNumber ?? ""} className="input" /></Field>
        <Field label="المدينة"><input name="city" defaultValue={b?.city ?? ""} className="input" /></Field>
        <Field label="انتهاء السجل الفرعي"><DateField name="crExpiry" defaultValue={dayInput(b?.crExpiry)} /></Field>
        <Field label="انتهاء رخصة البلدية"><DateField name="licenseExpiry" defaultValue={dayInput(b?.licenseExpiry)} /></Field>
        <Field label="عدد العمال"><input name="workersCount" inputMode="numeric" defaultValue={b?.workersCount ?? ""} className="input" /></Field>
        <Field label="مدير الفرع"><input name="managerName" defaultValue={b?.managerName ?? ""} className="input" /></Field>
        <Field label="جوال الفرع"><input name="phone" dir="ltr" defaultValue={b?.phone ?? ""} className="input" /></Field>
        <Field label="العنوان"><input name="address" defaultValue={b?.address ?? ""} className="input" /></Field>
        <Field label="ملاحظات" wide><input name="notes" defaultValue={b?.notes ?? ""} className="input" /></Field>
      </FieldGrid>
    </ActionForm>
  );
}

export default function BranchesSection({ companyId, branches, today, edit, manage, editId }: {
  companyId: string; branches: CompanyBranch[]; today: Date; edit: boolean; manage: boolean; editId?: string;
}) {
  const base = `/clients/companies/${companyId}?tab=branches`;
  const editing = editId ? branches.find((b) => b.id === editId) : undefined;
  return (
    <div className="space-y-4">
      {editing && edit && (
        <section className="card space-y-3 p-4">
          <div className="flex items-center gap-2"><h3 className="font-semibold">تعديل: {editing.name}</h3><Link href={base} className="link ms-auto text-sm">إغلاق</Link></div>
          <BranchForm companyId={companyId} b={editing} />
        </section>
      )}
      {edit && !editing && <Collapsible label="إضافة فرع" defaultOpen={branches.length === 0}><BranchForm companyId={companyId} /></Collapsible>}
      <div className="card overflow-x-auto p-0">
        {branches.length === 0 ? <p className="p-8 text-center text-neutral-500">لا توجد فروع مسجّلة.</p> : (
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-xs text-neutral-500"><tr><th className="p-3 text-start">الفرع</th><th className="p-3 text-start">السجل الفرعي</th><th className="p-3 text-start">انتهاء السجل</th><th className="p-3 text-start">رخصة البلدية</th><th className="p-3 text-start">المدير</th><th className="p-3" /></tr></thead>
            <tbody className="divide-y divide-neutral-100">
              {branches.map((b) => (
                <tr key={b.id}>
                  <td className="p-3"><div className="font-semibold">{b.name}</div><div className="text-xs text-neutral-500">{[b.city, b.workersCount != null ? `${b.workersCount} عامل` : null].filter(Boolean).join(" · ")}</div></td>
                  <td className="p-3">{b.crNumber ? <span dir="ltr">{b.crNumber}</span> : "—"}</td>
                  <td className="p-3"><ExpiryCell date={b.crExpiry} today={today} /></td>
                  <td className="p-3"><ExpiryCell date={b.licenseExpiry} today={today} /></td>
                  <td className="p-3 text-xs">{b.managerName ?? "—"}{b.phone && <div dir="ltr" className="text-right">{b.phone}</div>}</td>
                  <td className="p-3">
                    <div className="flex justify-end gap-3 whitespace-nowrap text-xs">
                      {edit && <Link href={`${base}&edit=${b.id}`} className="link">تعديل</Link>}
                      {manage && <ConfirmForm action={deleteBranch} fields={{ id: b.id }} confirm={`حذف ${b.name}؟`} label="حذف" className="text-rose-600 hover:underline" />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
