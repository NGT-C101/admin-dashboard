// مكونات الأهداف: شريط الإنجاز ونموذج الهدف
import type { GoalMetric } from "@prisma/client";
import ActionForm from "@/components/ui/ActionForm";
import { Field, FieldGrid } from "@/components/ui/Field";
import { saveGoal } from "@/app/(dashboard)/employees/goal-actions";
import { METRIC_INFO, pctColor, pctText } from "@/lib/goals";

export function PctBar({ pct, label }: { pct: number | null; label?: string }) {
  const w = pct == null ? 0 : Math.round(pct * 100);
  return (
    <div className="flex items-center gap-2 min-w-0" title={label}>
      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-neutral-200" role="progressbar" aria-valuenow={w} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? "نسبة الإنجاز"}>
        <div className="h-full rounded-full transition-all" style={{ width: `${w}%`, background: pctColor(pct) }} />
      </div>
      <span className="w-11 shrink-0 text-left text-sm font-bold tabular-nums" style={{ color: pctColor(pct) }}>{pctText(pct)}</span>
    </div>
  );
}

export function GoalForm({ employeeId, month, goal }: {
  employeeId: string; month: string;
  goal?: { id: string; title: string; metric: GoalMetric; target: unknown; weight: number };
}) {
  return (
    <ActionForm action={saveGoal} submitLabel={goal ? "حفظ" : "إضافة الهدف"} resetOnSuccess={!goal}>
      <input type="hidden" name="employeeId" value={employeeId} />
      <input type="hidden" name="month" value={month} />
      {goal && <input type="hidden" name="goalId" value={goal.id} />}
      <FieldGrid>
        <Field label="الهدف *" wide><input name="title" required maxLength={300} defaultValue={goal?.title} placeholder="مثال: إنجاز 20 معاملة، أو إنهاء دورة الامتثال" className="input" /></Field>
        <Field label="طريقة القياس">
          <select name="metric" defaultValue={goal?.metric ?? "TX_COMPLETED"} className="input">
            {(Object.keys(METRIC_INFO) as GoalMetric[]).map((m) => <option key={m} value={m}>{METRIC_INFO[m].label}{METRIC_INFO[m].auto ? " (تلقائي)" : ""}</option>)}
          </select>
        </Field>
        <Field label="المستهدف *"><input name="target" required inputMode="decimal" dir="ltr" defaultValue={goal ? Number(goal.target) : ""} className="input" /></Field>
        <Field label="الوزن (1–10)"><input name="weight" type="number" min={1} max={10} defaultValue={goal?.weight ?? 1} className="input" /></Field>
      </FieldGrid>
      {!goal && (
        <ul className="grid gap-1 text-xs text-neutral-500 sm:grid-cols-2">
          {(Object.keys(METRIC_INFO) as GoalMetric[]).map((m) => <li key={m}><b className="text-neutral-700">{METRIC_INFO[m].label}:</b> {METRIC_INFO[m].hint}</li>)}
        </ul>
      )}
    </ActionForm>
  );
}
