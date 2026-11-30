import ActionForm from "@/components/ui/ActionForm";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireAdmin } from "@/lib/auth";
import { getCompanyProfile } from "@/lib/company";
import { formatIban } from "@/lib/hr";
import { removeCompanyImage, saveCompany, uploadCompanyImage } from "./actions";

export default async function CompanySettingsPage() {
  await requireAdmin();
  const p = await getCompanyProfile();
  const missing = !p.legalName || !p.vatNumber;

  return (
    <div className="space-y-6">
      <PageHeader title="بيانات المنشأة" crumbs={[{ label: "الإعدادات" }, { label: "بيانات المنشأة" }]} />
      <p className="text-sm text-neutral-600">
        تظهر هذه البيانات في عروض الأسعار والفواتير. يرجى إدخالها كما وردت في شهادة التسجيل في ضريبة القيمة المضافة.
      </p>
      {missing && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800 ring-1 ring-amber-200">
          لم تُستكمل بيانات المنشأة بعد، ولن يظهر الرقم الضريبي في عروض الأسعار حتى يتم إدخاله.
        </p>
      )}
      <div className="card p-5">
        <ActionForm action={saveCompany} submitLabel="حفظ البيانات" resetOnSuccess={false}>
          <h2 className="text-base font-bold">البيانات النظامية</h2>
          <FieldGrid>
            <Field label="الاسم القانوني للمنشأة *"><input name="legalName" required defaultValue={p.legalName} className="input" /></Field>
            <Field label="الرقم الضريبي *"><input name="vatNumber" required inputMode="numeric" dir="ltr" maxLength={15} defaultValue={p.vatNumber} className="input" /></Field>
            <Field label="الرقم الموحد للسجل التجاري *"><input name="crNumber" required inputMode="numeric" dir="ltr" maxLength={10} defaultValue={p.crNumber} className="input" /></Field>
            <Field label="العنوان الوطني *" wide><input name="address" required defaultValue={p.address} placeholder="الرياض، حي ...، الرمز البريدي ..." className="input" /></Field>
          </FieldGrid>
          <h2 className="pt-2 text-base font-bold">التواصل والحساب البنكي</h2>
          <FieldGrid>
            <Field label="رقم الهاتف"><input name="phone" dir="ltr" defaultValue={p.phone} className="input" /></Field>
            <Field label="البريد الإلكتروني"><input name="email" type="email" dir="ltr" defaultValue={p.email} className="input" /></Field>
            <Field label="اسم البنك"><input name="bankName" defaultValue={p.bankName} className="input" /></Field>
            <Field label="رقم الآيبان"><input name="iban" dir="ltr" defaultValue={formatIban(p.iban)} placeholder="SA00 0000 0000 0000 0000 0000" className="input" /></Field>
          </FieldGrid>
          <h2 className="pt-2 text-base font-bold">العقود (بيانات الطرف الأول)</h2>
          <FieldGrid>
            <Field label="اسم المنشأة في العقود"><input name="contractName" defaultValue={p.contractName} placeholder="مثال: NGTC" className="input" /></Field>
            <Field label="مدينة إصدار السجل"><input name="city" defaultValue={p.city} className="input" /></Field>
            <Field label="اسم ممثل المنشأة"><input name="repName" defaultValue={p.repName} className="input" /></Field>
            <Field label="صفته"><input name="repTitle" defaultValue={p.repTitle} placeholder="المدير العام" className="input" /></Field>
          </FieldGrid>
          <h2 className="pt-2 text-base font-bold">عروض الأسعار</h2>
          <FieldGrid>
            <Field label="مدة صلاحية العرض (بالأيام) *"><input name="quoteValidityDays" type="number" min={1} max={90} required defaultValue={p.quoteValidityDays} className="input" /></Field>
            <Field label="الشروط الافتراضية في عرض السعر" wide><textarea name="quoteTerms" rows={3} defaultValue={p.quoteTerms} className="input" /></Field>
          </FieldGrid>
        </ActionForm>
      </div>
      <div className="card p-5 space-y-4">
        <h2 className="text-base font-bold">التوقيع والختم في العقود</h2>
        <p className="text-sm text-neutral-600">يظهران في خانة الطرف الأول بالعقود المعتمدة فقط. يُفضّل صورة PNG بخلفية شفافة (حتى 2 ميجا). لا يراهما إلا من يملك صلاحية التعديل على العملاء.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {(["signature", "stamp"] as const).map((kind) => {
            const has = kind === "stamp" ? p.stampKey : p.signatureKey;
            return (
              <div key={kind} className="rounded-xl border border-neutral-200 p-4 space-y-3">
                <h3 className="font-semibold">{kind === "stamp" ? "ختم المنشأة" : "توقيع ممثل المنشأة"}</h3>
                <div className="flex h-28 items-center justify-center rounded-lg bg-neutral-50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {has ? <img src={`/api/company-image/${kind}?v=${has.slice(0, 8)}`} alt="" className="max-h-24 max-w-full object-contain" /> : <span className="text-sm text-neutral-400">لم تُرفع بعد</span>}
                </div>
                <ActionForm action={uploadCompanyImage} submitLabel={has ? "استبدال الصورة" : "رفع الصورة"}>
                  <input type="hidden" name="kind" value={kind} />
                  <input name="image" type="file" required accept="image/png,image/jpeg,image/webp" aria-label="الصورة" className="input" />
                </ActionForm>
                {has && <form action={removeCompanyImage}><input type="hidden" name="kind" value={kind} /><button className="text-sm text-red-600 hover:underline">حذف الصورة</button></form>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
