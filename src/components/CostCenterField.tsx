// حقل اختيار مركز التكلفة (يُخفى إن لم تُعرَّف مراكز بعد)
import { Field } from "@/components/ui/Field";

export type CenterOption = { id: string; code: string; name: string };

export default function CostCenterField({ centers, defaultValue, hint = "— غير محدد —" }: { centers: CenterOption[]; defaultValue?: string | null; hint?: string }) {
  if (!centers.length) return null;
  return (
    <Field label="مركز التكلفة">
      <select name="costCenterId" defaultValue={defaultValue ?? ""} className="input">
        <option value="">{hint}</option>
        {centers.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
      </select>
    </Field>
  );
}
