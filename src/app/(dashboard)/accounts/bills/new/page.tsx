// تسجيل فاتورة مورد آجلة (ومن طلب شراء مستلم عند فتحها من صفحته)
import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import FilePicker from "@/components/ui/FilePicker";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { EXPENSE_CATEGORIES } from "@/lib/expenses";
import { formatSAR } from "@/lib/format";
import { purchaseNumber } from "@/lib/purchases";
import { DAY_MS, dateKey, riyadhToday } from "@/lib/time";
import { createBill } from "../../bill-actions";
import CostCenterField from "@/components/CostCenterField";
import { activeCenters } from "@/lib/cost-centers";

export const metadata = { title: "فاتورة مورد جديدة" };

export default async function NewBillPage({ searchParams }: { searchParams: Promise<{ purchase?: string; supplier?: string }> }) {
  await requireSection("accounts", "EDIT");
  const sp = await searchParams;
  const [suppliers, purchase, centers] = await Promise.all([
    db.supplier.findMany({ where: { active: true }, select: { id: true, name: true, vatNumber: true }, orderBy: { name: "asc" } }),
    sp.purchase ? db.purchaseRequest.findFirst({ where: { id: sp.purchase, status: "RECEIVED", bill: null }, select: { id: true, number: true, title: true, supplierId: true, invoiceNumber: true, totalActual: true, receivedAt: true } }) : null,
    activeCenters(),
  ]);
  const today = riyadhToday();
  const billDate = purchase?.receivedAt ?? today;
  const supplierId = purchase?.supplierId ?? sp.supplier ?? "";

  return (
    <div className="space-y-6">
      <PageHeader title="فاتورة مورد جديدة" subtitle="للفواتير الآجلة فقط — المصروف المدفوع فوراً يُسجَّل من صفحة المصروفات"
        crumbs={[{ label: "الحسابات", href: "/accounts/invoices" }, { label: "فواتير الموردين", href: "/accounts/bills" }, { label: "جديدة" }]} />
      {purchase && (
        <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-800">
          فاتورة طلب الشراء <Link prefetch={false} href={`/admin-affairs/procurement/${purchase.id}`} className="link">{purchaseNumber(purchase.number)} — {purchase.title}</Link> بإجمالي {formatSAR(Number(purchase.totalActual ?? 0))}.
          لا يُنشأ لها مصروف منفصل (المشتريات تُحسب من طلبها)، ويُقيَّد الطلب على ذمم الموردين بدل البنك حتى تُسدَّد.
        </p>
      )}
      {suppliers.length === 0 ? (
        <p className="card p-5 text-sm text-amber-800">لا يوجد موردون مسجّلون. أضف المورد من <Link prefetch={false} href="/admin-affairs/procurement?tab=suppliers" className="link">الموردين</Link> أولاً.</p>
      ) : (
        <div className="card p-5">
          <ActionForm action={createBill} submitLabel="تسجيل الفاتورة" resetOnSuccess={false}>
            {purchase && <input type="hidden" name="purchaseId" value={purchase.id} />}
            <FieldGrid>
              <Field label="المورد *">
                <select name="supplierId" required className="input" defaultValue={supplierId}>
                  <option value="" disabled>اختر المورد</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
              <Field label="رقم فاتورة المورد *"><input name="supplierRef" required dir="ltr" defaultValue={purchase?.invoiceNumber ?? ""} className="input" /></Field>
              <Field label="تاريخ الفاتورة *"><DateField name="billDate" defaultValue={dateKey(billDate)} required /></Field>
              <Field label="تاريخ الاستحقاق *"><DateField name="dueDate" defaultValue={dateKey(new Date(billDate.getTime() + 30 * DAY_MS))} required /></Field>
              <Field label="فئة المصروف *">
                <input name="category" list="bill-categories" required className="input" defaultValue={purchase ? "مشتريات" : ""} placeholder="اختر أو اكتب" />
                <datalist id="bill-categories">{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
              </Field>
              <Field label="الوصف *"><input name="description" required className="input" defaultValue={purchase?.title ?? ""} placeholder="مثال: صيانة أجهزة التكييف — ديسمبر" /></Field>
              <Field label="المبلغ شامل الضريبة (ر.س) *"><input name="amount" required inputMode="decimal" dir="ltr" className="input" defaultValue={purchase?.totalActual ? Number(purchase.totalActual).toFixed(2) : ""} /></Field>
              <Field label="منها ضريبة القيمة المضافة (ر.س)"><input name="vatAmount" inputMode="decimal" dir="ltr" className="input" placeholder="من الفاتورة الضريبية" /></Field>
              <Field label="الرقم الضريبي للمورد"><input name="supplierVat" inputMode="numeric" dir="ltr" className="input" placeholder="يُؤخذ من بيانات المورد إن تُرك فارغاً" /></Field>
              <CostCenterField centers={centers} hint={purchase ? "— مركز إدارة مقدّم الطلب —" : "— غير محدد —"} />
              <Field label="ملاحظات"><input name="notes" className="input" /></Field>
              <Field label="صورة الفاتورة (PDF أو صورة)" wide><FilePicker name="file" accept="application/pdf,image/*" label="إرفاق الفاتورة" /></Field>
            </FieldGrid>
          </ActionForm>
        </div>
      )}
    </div>
  );
}
