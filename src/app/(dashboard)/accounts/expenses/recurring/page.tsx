import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { EVERY_MONTHS } from "@/lib/budget";
import { db } from "@/lib/db";
import CostCenterField, { type CenterOption } from "@/components/CostCenterField";
import { activeCenters } from "@/lib/cost-centers";
import { EXPENSE_CATEGORIES, expenseNumber } from "@/lib/expenses";
import { formatDate, formatSAR } from "@/lib/format";
import { METHOD_LABELS } from "@/lib/invoices";
import { DAY_MS, dateKey, riyadhToday } from "@/lib/time";
import { createRecurring, deleteRecurring, recordRecurring, toggleRecurring, updateRecurring } from "../../budget-actions";

export const dynamic = "force-dynamic";

type Rec = Awaited<ReturnType<typeof load>>[number];
const load = () => db.recurringExpense.findMany({
  orderBy: [{ active: "desc" }, { nextDue: "asc" }],
  include: { supplier: { select: { name: true } }, expenses: { select: { id: true, number: true, date: true, amount: true }, orderBy: { date: "desc" }, take: 3 } },
});

function RecFields({ r, suppliers, centers }: { r?: Rec; suppliers: { id: string; name: string }[]; centers: CenterOption[] }) {
  return (
    <FieldGrid>
      {r && <input type="hidden" name="id" value={r.id} />}
      <Field label="الوصف *" wide><input name="title" required defaultValue={r?.title} className="input" placeholder="مثال: إيجار المكتب" /></Field>
      <Field label="الفئة *">
        <input name="category" list="rec-categories" required defaultValue={r?.category} className="input" placeholder="اختر أو اكتب" />
        <datalist id="rec-categories">{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
      <Field label="المورد المسجل">
        <select name="supplierId" defaultValue={r?.supplierId ?? ""} className="input">
          <option value="">— بدون —</option>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </Field>
      <Field label="أو المستفيد"><input name="payee" defaultValue={r?.payee ?? ""} className="input" /></Field>
      <Field label="المبلغ شامل الضريبة *"><input name="amount" required inputMode="decimal" dir="ltr" defaultValue={r ? Number(r.amount).toFixed(2) : ""} className="input" /></Field>
      <Field label="منها ضريبة القيمة المضافة"><input name="vatAmount" inputMode="decimal" dir="ltr" defaultValue={r && Number(r.vatAmount) ? Number(r.vatAmount).toFixed(2) : ""} className="input" /></Field>
      <Field label="الرقم الضريبي للمورد"><input name="supplierVat" inputMode="numeric" dir="ltr" defaultValue={r?.supplierVat ?? ""} className="input" /></Field>
      <Field label="طريقة الدفع">
        <select name="method" defaultValue={r?.method ?? "BANK_TRANSFER"} className="input">
          {Object.entries(METHOD_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Field>
      <Field label="التكرار">
        <select name="everyMonths" defaultValue={r?.everyMonths ?? 1} className="input">
          {Object.entries(EVERY_MONTHS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Field>
      <Field label="موعد الاستحقاق القادم *"><DateField name="nextDue" defaultValue={r ? dateKey(r.nextDue) : dateKey(riyadhToday())} required /></Field>
      <CostCenterField centers={centers} defaultValue={r?.costCenterId} />
      <Field label="ملاحظات" wide><input name="notes" defaultValue={r?.notes ?? ""} className="input" /></Field>
    </FieldGrid>
  );
}

// المصروفات المتكررة: الإيجار والاشتراكات والتأمين… بتذكير قبل الموعد وتسجيل بضغطة
export default async function RecurringExpensesPage() {
  const user = await requireSection("accounts");
  const edit = can(user, "accounts", "EDIT"), manage = can(user, "accounts", "MANAGE");
  const today = riyadhToday();
  const [rows, centers, suppliers] = await Promise.all([
    load(),
    activeCenters(),
    db.supplier.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const active = rows.filter((r) => r.active);
  const monthly = active.reduce((s, r) => s + Number(r.amount) / r.everyMonths, 0);
  const dueSoon = active.filter((r) => r.nextDue.getTime() <= today.getTime() + 7 * DAY_MS);

  return (
    <div className="space-y-6">
      <PageHeader title="المصروفات المتكررة" crumbs={[{ label: "المصروفات", href: "/accounts/expenses" }, { label: "المتكررة" }]}
        actions={<Link href="/accounts/expenses/budget" className="btn-secondary">الموازنة</Link>} />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><div className="text-xs text-neutral-500">مصروفات متكررة نشطة</div><div className="mt-1 text-2xl font-bold">{active.length}</div></div>
        <div className="card p-4"><div className="text-xs text-neutral-500">ما يعادلها شهرياً</div><div className="mt-1 text-2xl font-bold">{formatSAR(monthly)}</div></div>
        <div className="card p-4"><div className="text-xs text-neutral-500">تستحق خلال 7 أيام أو متأخرة</div><div className={`mt-1 text-2xl font-bold ${dueSoon.length ? "text-amber-700" : ""}`}>{dueSoon.length}</div></div>
      </div>

      {edit && (
        <Collapsible label="إضافة مصروف متكرر">
          <ActionForm action={createRecurring} submitLabel="حفظ">
            <RecFields suppliers={suppliers} centers={centers} />
          </ActionForm>
        </Collapsible>
      )}

      {rows.length === 0 ? <p className="card p-6 text-center text-sm text-neutral-500">لا توجد مصروفات متكررة بعد.</p> : (
        <div className="space-y-3">
          {rows.map((r) => {
            const late = r.active && r.nextDue < today;
            const soon = r.active && !late && r.nextDue.getTime() <= today.getTime() + 7 * DAY_MS;
            return (
              <div key={r.id} className={`card space-y-3 p-4 ${r.active ? "" : "opacity-60"}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold">{r.title} <span className="text-xs font-normal text-neutral-500">— {r.category} · {EVERY_MONTHS[r.everyMonths]}</span></div>
                    <div className="text-sm text-neutral-600">{r.supplier?.name ?? r.payee ?? "—"} · {METHOD_LABELS[r.method]}</div>
                  </div>
                  <div className="text-left">
                    <div className="text-lg font-bold">{formatSAR(r.amount)}</div>
                    <div className="text-sm">
                      {!r.active ? <Badge className="bg-neutral-100 text-neutral-600 ring-neutral-200">موقوف</Badge>
                        : late ? <Badge className="bg-rose-50 text-rose-700 ring-rose-200">متأخر — {formatDate(r.nextDue)}</Badge>
                        : soon ? <Badge className="bg-amber-50 text-amber-800 ring-amber-200">يستحق {formatDate(r.nextDue)}</Badge>
                        : <span className="text-neutral-500">القادم {formatDate(r.nextDue)}</span>}
                    </div>
                  </div>
                </div>
                {r.expenses.length > 0 && (
                  <div className="text-xs text-neutral-500">آخر التسجيلات: {r.expenses.map((e, k) => <span key={e.id}>{k > 0 && "، "}<Link href={`/accounts/expenses/${e.id}`} className="link" dir="ltr">{expenseNumber(e.number)}</Link> {formatDate(e.date)}</span>)}</div>
                )}
                {edit && r.active && (
                  <ActionForm action={recordRecurring} submitLabel={`تسجيل دورة ${formatDate(r.nextDue)}`} resetOnSuccess={false} className="flex flex-wrap items-end gap-3">
                    <input type="hidden" name="id" value={r.id} />
                    <Field label="المبلغ (إن اختلف)"><input name="amount" inputMode="decimal" dir="ltr" className="input w-36" placeholder={Number(r.amount).toFixed(2)} /></Field>
                    <Field label="رقم الفاتورة / الإيصال"><input name="invoiceRef" dir="auto" className="input w-44" /></Field>
                  </ActionForm>
                )}
                {edit && (
                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    {r.active && <ActionForm action={recordRecurring} submitLabel="تخطي هذه الدورة" tone="danger" resetOnSuccess={false} confirm="تخطي هذه الدورة دون تسجيل مصروف؟" className="inline"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="skip" value="1" /></ActionForm>}
                    <ConfirmForm action={toggleRecurring} fields={{ id: r.id }} confirm={r.active ? "إيقاف هذا المصروف المتكرر؟" : "إعادة تفعيله؟"} label={r.active ? "إيقاف" : "تفعيل"} className="text-sky-700 hover:underline" />
                    {manage && <ConfirmForm action={deleteRecurring} fields={{ id: r.id }} confirm="حذف المصروف المتكرر؟ تبقى المصروفات المسجلة منه." label="حذف" className="text-rose-700 hover:underline" />}
                  </div>
                )}
                {edit && (
                  <Collapsible label="تعديل">
                    <ActionForm action={updateRecurring} submitLabel="حفظ التعديلات" resetOnSuccess={false}><RecFields r={r} suppliers={suppliers} centers={centers} /></ActionForm>
                  </Collapsible>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
