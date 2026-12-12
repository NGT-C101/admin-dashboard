import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { getInvoiceSettings } from "@/lib/invoice-data";
import { invoiceNumber, validVat } from "@/lib/invoices";
import { saveInvoiceSettingsAction } from "../../invoice-actions";

export default async function InvoiceSettingsPage() {
  await requireSection("accounts", "MANAGE");
  const [s, p, issued] = await Promise.all([getInvoiceSettings(), getCompanyProfile(), db.invoice.count({ where: { kind: "INVOICE", status: "ISSUED" } })]);
  const missing = [!p.legalName && "الاسم القانوني", !validVat(p.vatNumber) && "رقم ضريبي صحيح", !p.address && "العنوان", !p.iban && "الحساب البنكي (IBAN)"].filter(Boolean);
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="إعدادات الفواتير" crumbs={[{ label: "الفواتير", href: "/accounts/invoices" }, { label: "الإعدادات" }]} />
      <div className={`rounded-xl p-4 text-sm ${missing.length ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-800"}`}>
        {missing.length
          ? <>بيانات البائع ناقصة: {missing.join("، ")}. أكملها من <Link href="/settings/company" className="link font-semibold">الإعدادات ← بيانات المنشأة</Link> قبل إصدار أول فاتورة.</>
          : <>بيانات البائع مكتملة: {p.legalName} — الرقم الضريبي <span dir="ltr">{p.vatNumber}</span>.</>}
      </div>
      <div className="card p-5">
        <ActionForm action={saveInvoiceSettingsAction} submitLabel="حفظ الإعدادات" resetOnSuccess={false}>
          <FieldGrid>
            <Field label="رقم أول فاتورة في المنصة">
              <input name="startNumber" type="number" min={1} defaultValue={s.startNumber} disabled={issued > 0} className="input" dir="ltr" />
              {issued > 0 && <input type="hidden" name="startNumber" value={s.startNumber} />}
              <span className="mt-1 block text-xs text-neutral-500">
                {issued > 0 ? "ثابت بعد إصدار أول فاتورة." : `لإكمال تسلسل نظامكم السابق: إن كانت آخر فاتورة في دفترة رقم 250 فاكتب 251 (ستظهر ${invoiceNumber("INVOICE", 251)}).`}
              </span>
            </Field>
            <Field label="مدة السداد الافتراضية (أيام)"><input name="dueDays" type="number" min={0} max={365} defaultValue={s.dueDays} className="input" dir="ltr" /></Field>
            <Field label="ملاحظات افتراضية في الفاتورة" wide><textarea name="notes" rows={3} defaultValue={s.notes} className="input" /></Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" name="overdueAlerts" defaultChecked={s.overdueAlerts} className="size-4" />
              تنبيه فريق الحسابات يومياً بالفواتير التي تأخر سدادها والمعاملات المنجزة التي لم تُفوتر
            </label>
            <label className="flex items-start gap-2 text-sm sm:col-span-2">
              <input type="checkbox" name="contractDrafts" defaultChecked={s.contractDrafts} className="mt-0.5 size-4" />
              <span>إنشاء مسودة فاتورة تلقائياً أول كل شهر لكل باقة شهرية سارية، وفي شهر بداية العقد كل سنة للعقود السنوية (بقيمة العقد قبل الضريبة) — تُراجع وتُصدر يدوياً</span>
            </label>
          </FieldGrid>
        </ActionForm>
      </div>
      <div className="card flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
        <div>
          <b>الربط مع منصة «فاتورة» (المرحلة الثانية)</b>
          <p className="text-neutral-600">ربط جهاز الفوترة بالهيئة واعتماد كل فاتورة وإشعار دائن عند الإصدار.</p>
        </div>
        <Link href="/accounts/invoices/zatca" className="btn-secondary">إعدادات الربط</Link>
      </div>
    </div>
  );
}
