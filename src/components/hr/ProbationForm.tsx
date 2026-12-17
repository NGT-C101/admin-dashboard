import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import { DECISION_LABELS, maxProbationEnd } from "@/lib/onboarding";
import { dateKey } from "@/lib/time";
import { decideProbation } from "@/app/(dashboard)/employees/onboarding-actions";

// قرار نهاية فترة التجربة: تثبيت، تمديد (حتى 180 يوماً من المباشرة)، أو عدم تثبيت
export default function ProbationForm({ employeeId, hireDate }: { employeeId: string; hireDate: Date }) {
  return (
    <ActionForm action={decideProbation} submitLabel="حفظ القرار" className="space-y-3">
      <input type="hidden" name="employeeId" value={employeeId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="القرار">
          <select name="decision" required defaultValue="" className="input">
            <option value="" disabled>اختر</option>
            {Object.keys(DECISION_LABELS).map((k) => <option key={k} value={k}>{k === "CONFIRMED" ? "تثبيت" : k === "EXTENDED" ? "تمديد فترة التجربة" : "عدم التثبيت"}</option>)}
          </select>
        </Field>
        <Field label={`نهاية التجربة الجديدة (عند التمديد، حتى ${dateKey(maxProbationEnd(hireDate))})`}><DateField name="newEnd" /></Field>
      </div>
      <Field label="الملاحظات (مطلوبة عند عدم التثبيت)"><textarea name="notes" rows={2} maxLength={1000} className="input" /></Field>
    </ActionForm>
  );
}
