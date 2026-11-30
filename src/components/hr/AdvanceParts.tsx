// مكونات السلف: نموذج الطلب، صف في القائمة، وملخص المتبقي
import { stripe } from "@/lib/status-stripe";
import Link from "next/link";
import { HandCoins } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import { MonthField } from "@/components/ui/DateField";
import Badge from "@/components/ui/Badge";
import { Field, FieldGrid } from "@/components/ui/Field";
import { recordAdvance, requestAdvance } from "@/app/(dashboard)/employees/advance-actions";
import { ADVANCE_STATUS_LABELS, ADVANCE_STATUS_STYLES, MAX_INSTALLMENTS, advanceNumber, remainingOf } from "@/lib/advances";
import { formatDate, formatSAR } from "@/lib/format";
import { MODULE_COLORS } from "@/lib/module-colors";
import { monthLabel } from "@/lib/time";
import type { AdvanceStatus } from "@prisma/client";

export function AdvanceRequestForm({ maxAmount, employees }: { maxAmount?: number; employees?: { id: string; fullName: string }[] }) {
  return (
    <ActionForm action={requestAdvance} submitLabel="إرسال طلب السلفة">
      <FieldGrid>
        {employees && (
          <Field label="الموظف *">
            <select name="employeeId" required defaultValue="" className="input">
              <option value="" disabled>اختر الموظف</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
            </select>
          </Field>
        )}
        <Field label="مبلغ السلفة (ريال) *"><input name="amount" required inputMode="decimal" dir="ltr" className="input" /></Field>
        <Field label="عدد الأقساط الشهرية *"><input name="installments" required type="number" min={1} max={MAX_INSTALLMENTS} defaultValue={3} className="input" /></Field>
        <Field label="السبب (اختياري)" wide><textarea name="reason" rows={2} maxLength={500} className="input" /></Field>
      </FieldGrid>
      <p className="text-xs text-neutral-500">
        {maxAmount ? `الحد الأقصى إجمالي راتب شهر واحد (${formatSAR(maxAmount)}). ` : ""}
        لا يمكن طلب سلفة جديدة قبل سداد الحالية. يمر الطلب على مديرك المباشر ثم الموارد البشرية، وتُخصم الأقساط تلقائياً من الراتب.
      </p>
    </ActionForm>
  );
}

// تسجيل سلفة مباشرة من الموارد البشرية (مثلاً سلفة قائمة قبل استخدام المنصة)
export function RecordAdvanceForm({ employees, startMonth }: { employees: { id: string; fullName: string }[]; startMonth: string }) {
  return (
    <ActionForm action={recordAdvance} submitLabel="تسجيل السلفة">
      <FieldGrid>
        <Field label="الموظف *">
          <select name="employeeId" required defaultValue="" className="input">
            <option value="" disabled>اختر الموظف</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
          </select>
        </Field>
        <Field label="مبلغ السلفة الأصلي (ريال) *"><input name="amount" required inputMode="decimal" dir="ltr" className="input" /></Field>
        <Field label="المسدد منها سابقاً (ريال)"><input name="paidBefore" inputMode="decimal" dir="ltr" placeholder="0" className="input" /></Field>
        <Field label="عدد الأقساط المتبقية *"><input name="installments" required type="number" min={1} max={MAX_INSTALLMENTS} className="input" /></Field>
        <Field label="أول شهر خصم *"><MonthField name="startMonth" defaultValue={startMonth} /></Field>
        <Field label="ملاحظة"><input name="reason" maxLength={500} className="input" /></Field>
      </FieldGrid>
      <p className="text-xs text-neutral-500">تُعتمد مباشرة دون دورة موافقات، ويُقسَّم المتبقي على عدد الأقساط.</p>
    </ActionForm>
  );
}

type Row = {
  id: string; number: number; status: AdvanceStatus; amount: unknown; installments: number; installmentAmount: unknown; startMonth: string | null;
  createdAt: Date; employee: { id: string; fullName: string; jobTitle?: string | null }; repayments: { amount: unknown; payslipId?: string | null }[];
};

export function AdvanceRow({ a, showEmployee = true }: { a: Row; showEmployee?: boolean }) {
  const left = remainingOf(a);
  const active = a.status === "ACTIVE";
  return (
    <li>
      <Link href={`/employees/advances/${a.id}`} className="flex flex-wrap items-center gap-3 p-4 hover:bg-neutral-50" style={stripe(ADVANCE_STATUS_STYLES[a.status])}>
        <span className="size-10 shrink-0 rounded-xl flex items-center justify-center" style={{ background: MODULE_COLORS.payroll.soft, color: MODULE_COLORS.payroll.text }} aria-hidden="true"><HandCoins size={18} /></span>
        <span className="min-w-48 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span dir="ltr" className="text-xs font-semibold text-neutral-500 tabular-nums">{advanceNumber(a.number)}</span>
            {showEmployee && <span className="font-semibold text-navy-900">{a.employee.fullName}</span>}
            <Badge className={ADVANCE_STATUS_STYLES[a.status]}>{ADVANCE_STATUS_LABELS[a.status]}</Badge>
          </span>
          <span className="block text-sm text-neutral-600">
            {formatSAR(a.amount as never)} · {a.installments} قسط
            {active && a.installmentAmount != null && ` × ${formatSAR(a.installmentAmount as never)}`}
            {active && a.startMonth && ` · من راتب ${monthLabel(a.startMonth)}`}
          </span>
          <span className="block text-xs text-neutral-400">{formatDate(a.createdAt)}</span>
        </span>
        {(active || a.status === "SETTLED") && (
          <span className="text-left">
            <span className="block text-xs text-neutral-500">المتبقي</span>
            <span className={`font-bold tabular-nums ${left > 0 ? "text-brand-800" : "text-emerald-700"}`}>{formatSAR(left)}</span>
          </span>
        )}
      </Link>
    </li>
  );
}
