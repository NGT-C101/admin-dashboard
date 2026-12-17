// حقول تعريف مركز التكلفة (إضافة وتعديل)
import { Field, FieldGrid } from "@/components/ui/Field";

type C = { id: string; code: string; name: string; orgUnitId: string | null; shared: boolean; monthlyBudget: unknown; note: string | null; active: boolean };

export default function CostCenterFields({ c, units }: { c?: C; units: { id: string; label: string }[] }) {
  return (
    <FieldGrid>
      {c && <input type="hidden" name="id" value={c.id} />}
      <Field label="الرمز *"><input name="code" required dir="ltr" defaultValue={c?.code} className="input" placeholder="CC-10" /></Field>
      <Field label="الاسم *"><input name="name" required defaultValue={c?.name} className="input" placeholder="مثال: إدارة التأشيرات" /></Field>
      <Field label="الإدارة المرتبطة (رواتب أعضائها ومشترياتهم ومعاملات خدماتها)">
        <select name="orgUnitId" defaultValue={c?.orgUnitId ?? ""} className="input">
          <option value="">— بدون —</option>
          {units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
        </select>
      </Field>
      <Field label="الموازنة الشهرية (ر.س)"><input name="monthlyBudget" inputMode="decimal" dir="ltr" defaultValue={c?.monthlyBudget ? Number(c.monthlyBudget).toFixed(2) : ""} className="input" placeholder="اختياري" /></Field>
      <Field label="النوع"><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="shared" defaultChecked={c?.shared} /> مركز مشترك (إيجار، أنظمة، إدارة عامة) يُوزَّع على المراكز حسب عدد الموظفين</label></Field>
      {c && <Field label="الحالة"><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={c.active} /> المركز فعّال</label></Field>}
      <Field label="ملاحظات" wide><input name="note" defaultValue={c?.note ?? ""} className="input" /></Field>
    </FieldGrid>
  );
}
