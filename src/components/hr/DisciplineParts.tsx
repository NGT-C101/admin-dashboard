// مكونات المخالفات والجزاءات: صف في القائمة، نموذج التبليغ، وتحرير بند في اللائحة
import Link from "next/link";
import type { ViolationCategory, ViolationStatus } from "@prisma/client";
import { Gavel } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import { reportViolation, saveViolationType } from "@/app/(dashboard)/employees/discipline-actions";
import { CATEGORY_LABELS, STEP_KINDS, VIOLATION_STATUS_LABELS, VIOLATION_STATUS_STYLES, parseSteps, stepText, violationNumber } from "@/lib/discipline";
import { formatDate, formatSAR } from "@/lib/format";
import { MODULE_COLORS } from "@/lib/module-colors";
import { stripe } from "@/lib/status-stripe";
import { dateKey, riyadhToday } from "@/lib/time";

type Row = {
  id: string; number: number; status: ViolationStatus; occurredAt: Date; replyDeadline: Date; penaltyText: string | null; deductionAmount: unknown;
  employee: { id: string; fullName: string }; type: { name: string; category: ViolationCategory };
};

export function ViolationRow({ v, showEmployee = true }: { v: Row; showEmployee?: boolean }) {
  const today = riyadhToday();
  const late = v.status === "PENDING_REPLY" && v.replyDeadline < today;
  return (
    <li>
      <Link href={`/employees/discipline/${v.id}`} className="flex flex-wrap items-start gap-3 p-4 hover:bg-neutral-50" style={stripe(VIOLATION_STATUS_STYLES[v.status])}>
        <span className="size-10 shrink-0 rounded-xl flex items-center justify-center" style={{ background: MODULE_COLORS.employees.soft, color: MODULE_COLORS.employees.text }} aria-hidden="true"><Gavel size={18} /></span>
        <span className="min-w-48 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span dir="ltr" className="text-xs font-semibold text-neutral-500 tabular-nums">{violationNumber(v.number)}</span>
            {showEmployee && <span className="font-semibold text-navy-900">{v.employee.fullName}</span>}
            <Badge className={VIOLATION_STATUS_STYLES[v.status]}>{VIOLATION_STATUS_LABELS[v.status]}</Badge>
            {late && <Badge className="bg-orange-50 text-orange-700 ring-orange-200">انتهت مهلة الرد</Badge>}
          </span>
          <span className="block text-sm text-neutral-700">{v.type.name}</span>
          <span className="block text-xs text-neutral-500">
            {CATEGORY_LABELS[v.type.category]} · وقعت في {formatDate(v.occurredAt)}
            {v.status === "PENDING_REPLY" && !late && ` · مهلة الرد حتى ${formatDate(v.replyDeadline)}`}
          </span>
          {v.penaltyText && <span className="block text-sm font-medium text-red-700">{v.penaltyText}{v.deductionAmount ? ` — ${formatSAR(v.deductionAmount as never)}` : ""}</span>}
        </span>
      </Link>
    </li>
  );
}

type TypeOpt = { id: string; name: string; category: ViolationCategory };

export function ReportViolationForm({ employees, types, prefill }: { employees: { id: string; fullName: string }[]; types: TypeOpt[]; prefill?: { employeeId: string; typeId: string | null; occurredAt: string; description: string } }) {
  const today = dateKey(riyadhToday());
  return (
    <ActionForm action={reportViolation} submitLabel="تسجيل المخالفة وإبلاغ الموظف">
      <FieldGrid>
        <Field label="الموظف *">
          <select name="employeeId" required defaultValue={prefill?.employeeId ?? ""} className="input">
            <option value="" disabled>اختر الموظف</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
          </select>
        </Field>
        <Field label="المخالفة (من اللائحة) *" wide>
          <select name="typeId" required defaultValue={prefill?.typeId ?? ""} className="input">
            <option value="" disabled>اختر المخالفة</option>
            {(Object.keys(CATEGORY_LABELS) as ViolationCategory[]).map((c) => (
              <optgroup key={c} label={CATEGORY_LABELS[c]}>
                {types.filter((t) => t.category === c).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </optgroup>
            ))}
          </select>
        </Field>
        <div className="space-y-1"><span className="text-sm text-neutral-600">تاريخ وقوع المخالفة *</span><DateField name="occurredAt" defaultValue={prefill?.occurredAt ?? today} required ariaLabel="تاريخ وقوع المخالفة" /></div>
        <div className="space-y-1"><span className="text-sm text-neutral-600">تاريخ اكتشافها *</span><DateField name="discoveredAt" defaultValue={today} required ariaLabel="تاريخ اكتشاف المخالفة" /></div>
        <Field label="وصف المخالفة *" wide><textarea name="description" required rows={3} maxLength={2000} defaultValue={prefill?.description} placeholder="ماذا حدث؟ متى وأين؟ ومن شهد ذلك؟" className="input" /></Field>
      </FieldGrid>
      <p className="text-xs text-neutral-500">
        يصل الموظف إشعار بالمخالفة ويكتب إفادته خلال 3 أيام عمل، ثم تبتّ الموارد البشرية في الجزاء. لا يجوز التبليغ عن مخالفة مضى على اكتشافها أكثر من 30 يوماً.
      </p>
    </ActionForm>
  );
}

// تحرير بند في اللائحة: المخالفة وجزاء المرات الأربع
export function ViolationTypeForm({ t, nextOrder }: { t?: { id: string; name: string; category: ViolationCategory; steps: unknown; order: number; active: boolean }; nextOrder?: number }) {
  const steps = parseSteps(t?.steps);
  return (
    <ActionForm action={saveViolationType} submitLabel={t ? "حفظ" : "إضافة المخالفة"} resetOnSuccess={!t} className="space-y-3">
      {t && <input type="hidden" name="id" value={t.id} />}
      <div className="flex flex-wrap gap-2">
        <input name="order" type="number" min={0} defaultValue={t?.order ?? nextOrder ?? 0} aria-label="الترتيب" className="input w-20" />
        <select name="category" defaultValue={t?.category ?? "ATTENDANCE"} aria-label="الفئة" className="input w-auto">
          {(Object.keys(CATEGORY_LABELS) as ViolationCategory[]).map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
        </select>
        <input name="name" required defaultValue={t?.name} placeholder="نص المخالفة" aria-label="نص المخالفة" className="input min-w-64 flex-1" />
        {t && (
          <select name="active" defaultValue={t.active ? "on" : "off"} aria-label="الحالة" className="input w-auto">
            <option value="on">مفعّلة</option>
            <option value="off">موقوفة</option>
          </select>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => {
          const s = steps[i - 1];
          return (
            <fieldset key={i} className="rounded-xl border border-neutral-200 p-2 space-y-1">
              <legend className="px-1 text-xs text-neutral-500">المرة {["الأولى", "الثانية", "الثالثة", "الرابعة"][i - 1]}</legend>
              <select name={`k${i}`} defaultValue={s?.kind ?? ""} aria-label={`جزاء المرة ${i}`} className="input !py-1.5 text-xs">
                <option value="">—</option>
                {STEP_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <input name={`v${i}`} defaultValue={s?.value ?? ""} inputMode="decimal" dir="ltr" placeholder="القيمة (نسبة أو أيام)" aria-label={`قيمة جزاء المرة ${i}`} className="input !py-1.5 text-xs" />
            </fieldset>
          );
        })}
      </div>
      {t && <p className="text-xs text-neutral-500">الحالي: {steps.map(stepText).join(" ← ")}</p>}
    </ActionForm>
  );
}
