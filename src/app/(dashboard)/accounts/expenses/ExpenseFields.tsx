// حقول المصروف (مشتركة بين الإضافة والتعديل)
import DateField from "@/components/ui/DateField";
import FilePicker from "@/components/ui/FilePicker";
import { Field, FieldGrid } from "@/components/ui/Field";
import { EXPENSE_CATEGORIES } from "@/lib/expenses";
import { METHOD_LABELS } from "@/lib/invoices";
import CostCenterField, { type CenterOption } from "@/components/CostCenterField";

export type ExpenseDraft = {
  id?: string; date: string; category?: string; description?: string; payee?: string | null; supplierId?: string | null;
  amount?: string; vatAmount?: string; supplierVat?: string | null; invoiceRef?: string | null; method?: string; transactionNo?: string; notes?: string | null;
  assetId?: string | null; costCenterId?: string | null;
};

export type AssetOption = { id: string; label: string };

export default function ExpenseFields({ draft, suppliers, assets = [], centers = [] }: { draft: ExpenseDraft; suppliers: { id: string; name: string }[]; assets?: AssetOption[]; centers?: CenterOption[] }) {
  return (
    <FieldGrid>
      {draft.id && <input type="hidden" name="id" value={draft.id} />}
      <Field label="التاريخ *"><DateField name="date" defaultValue={draft.date} required /></Field>
      <Field label="الفئة *">
        <input name="category" list="expense-categories" required defaultValue={draft.category} className="input" placeholder="اختر أو اكتب" />
        <datalist id="expense-categories">{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
      <Field label="الوصف *" wide><input name="description" required defaultValue={draft.description} className="input" placeholder="مثال: إيجار المكتب لشهر ديسمبر" /></Field>
      <Field label="المورد المسجل">
        <select name="supplierId" defaultValue={draft.supplierId ?? ""} className="input">
          <option value="">— بدون —</option>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </Field>
      <Field label="أو المستفيد"><input name="payee" defaultValue={draft.payee ?? ""} className="input" placeholder="اسم الجهة أو الشخص" /></Field>
      <Field label="المبلغ المدفوع شامل الضريبة (ر.س) *"><input name="amount" required inputMode="decimal" dir="ltr" defaultValue={draft.amount} className="input" /></Field>
      <Field label="منها ضريبة القيمة المضافة (ر.س)"><input name="vatAmount" inputMode="decimal" dir="ltr" defaultValue={draft.vatAmount ?? ""} className="input" placeholder="فقط إن وُجدت فاتورة ضريبية" /></Field>
      <Field label="الرقم الضريبي للمورد"><input name="supplierVat" inputMode="numeric" dir="ltr" defaultValue={draft.supplierVat ?? ""} className="input" /></Field>
      <Field label="رقم فاتورة المورد / الإيصال"><input name="invoiceRef" dir="auto" defaultValue={draft.invoiceRef ?? ""} className="input" /></Field>
      <Field label="طريقة الدفع">
        <select name="method" defaultValue={draft.method ?? "BANK_TRANSFER"} className="input">
          {Object.entries(METHOD_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Field>
      <CostCenterField centers={centers} defaultValue={draft.costCenterId} hint="— غير محدد (أو مركز إدارة المعاملة) —" />
      <Field label="على معاملة (رقمها، اختياري)"><input name="transactionNo" dir="ltr" defaultValue={draft.transactionNo ?? ""} className="input" placeholder="NGT2026-00012" /></Field>
      {assets.length > 0 && (
        <Field label="صيانة أو إصلاح أصل (اختياري)">
          <select name="assetId" defaultValue={draft.assetId ?? ""} className="input">
            <option value="">— لا يخص أصلاً —</option>
            {assets.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </Field>
      )}
      <Field label="ملاحظات" wide><input name="notes" defaultValue={draft.notes ?? ""} className="input" /></Field>
      <Field label="الإيصال أو فاتورة المورد (PDF أو صورة)"><FilePicker name="receipt" accept="application/pdf,image/*" label="إرفاق الإيصال" /></Field>
    </FieldGrid>
  );
}
