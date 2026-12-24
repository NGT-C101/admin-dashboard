// حقول فورم العميل والشركة (مستخدمة في الإضافة والتعديل)
import { LOST_REASONS } from "@/lib/client-service-labels";
import DateField from "@/components/ui/DateField";
import OcrFill from "@/components/ease/OcrFill";
import type { Client, Company } from "@prisma/client";
import { Field, FieldGrid } from "@/components/ui/Field";
import { CLIENT_SOURCES, CLIENT_STATUS_LABELS, COMPANY_STATUS_LABELS, LEGAL_FORMS, NITAQAT_OPTIONS } from "@/lib/clients";
import { dateInputValue } from "@/lib/format";
import { TIERS, TIER_LABELS } from "@/lib/client-sla";

type Opt = { id: string; name: string };

function SectionTitle({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <div className="sm:col-span-2 lg:col-span-3 border-t border-neutral-100 pt-3 text-sm font-semibold text-neutral-700">
      {children} {hint && <span className="font-normal text-neutral-500">({hint})</span>}
    </div>
  );
}

export function ClientFields({ client, users, clients = [], tagOptions = [] }: { client?: Client; users: Opt[]; clients?: Opt[]; tagOptions?: string[] }) {
  return (
    <FieldGrid>
      {client && <input type="hidden" name="id" value={client.id} />}
      <Field label="الاسم *"><input name="name" required defaultValue={client?.name} className="input" /></Field>
      <Field label="رقم الهوية / الإقامة">
        <input name="nationalId" inputMode="numeric" maxLength={10} dir="ltr" defaultValue={client?.nationalId ?? ""} className="input" />
      </Field>
      <Field label="الجنسية"><input name="nationality" defaultValue={client?.nationality ?? ""} className="input" /></Field>
      <Field label="الجوال">
        <input name="phone" dir="ltr" placeholder="05xxxxxxxx" defaultValue={client?.phone ?? ""} className="input" />
      </Field>
      <Field label="جوال آخر">
        <input name="phone2" dir="ltr" placeholder="05xxxxxxxx" defaultValue={client?.phone2 ?? ""} className="input" />
      </Field>
      <Field label="البريد الإلكتروني">
        <input name="email" type="email" dir="ltr" defaultValue={client?.email ?? ""} className="input" />
      </Field>
      <Field label="المدينة"><input name="city" defaultValue={client?.city ?? ""} className="input" /></Field>

      <SectionTitle>التصنيف والمتابعة</SectionTitle>
      <Field label="الحالة">
        <select name="status" defaultValue={client?.status ?? "ACTIVE"} className="input">
          {Object.entries(CLIENT_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </Field>
      <Field label="مستوى الخدمة (يحدد الموعد المستهدف وسرعة التصعيد)">
        <select name="tier" defaultValue={client?.tier ?? "STANDARD"} className="input">
          {TIERS.map((t) => <option key={t} value={t}>{TIER_LABELS[t]}</option>)}
        </select>
      </Field>
      {client && (
        <Field label="سبب التوقف (مطلوب عند تغيير الحالة إلى «متوقف»)">
          <select name="lostReason" defaultValue={client.lostReason ?? ""} className="input">
            <option value="">—</option>
            {LOST_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </Field>
      )}
      {client && (
        <Field label="تفاصيل سبب التوقف">
          <input name="lostNote" maxLength={300} defaultValue={client.lostNote ?? ""} className="input" />
        </Field>
      )}
      <Field label="الموظف المسؤول عن العميل">
        <select name="accountManagerId" defaultValue={client?.accountManagerId ?? ""} className="input">
          <option value="">غير محدد</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </Field>
      <Field label="مصدر العميل">
        <input name="source" list="client-sources" defaultValue={client?.source ?? ""} className="input" />
        <datalist id="client-sources">{CLIENT_SOURCES.map((s) => <option key={s} value={s} />)}</datalist>
      </Field>
      <Field label="أحاله إلينا (عميل)">
        <select name="referredById" defaultValue={client?.referredById ?? ""} className="input">
          <option value="">—</option>
          {clients.filter((c) => c.id !== client?.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      <Field label="التصنيفات (افصل بينها بفاصلة)" wide>
        <input name="tags" list="client-tags" defaultValue={client?.tags.join("، ") ?? ""} className="input" placeholder="مثال: قطاع مقاولات، عميل حكومي، يحتاج متابعة دفع" />
        <datalist id="client-tags">{tagOptions.map((t) => <option key={t} value={t} />)}</datalist>
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-3">
        <input type="checkbox" name="vip" defaultChecked={client?.vip} className="size-4 accent-brand-600" />
        ⭐ عميل مميز (VIP)
      </label>

      {!client && (
        // عند الإضافة بس: تسجيل أول شركة للعميل مع بياناته
        <>
          <SectionTitle hint="اختياري، ويمكن إضافة شركات أخرى لاحقاً">شركة العميل</SectionTitle>
          <Field label="اسم الشركة"><input name="companyName" className="input" /></Field>
          <Field label="رقم السجل التجاري">
            <input name="companyCr" inputMode="numeric" maxLength={10} dir="ltr" className="input" />
          </Field>
          <SectionTitle hint="اختياري — يُسجَّل جهة الاتصال الرئيسية">المفوّض أو جهة الاتصال</SectionTitle>
          <Field label="الاسم"><input name="repName" className="input" /></Field>
          <Field label="الصفة"><input name="repRole" className="input" placeholder="مفوّض، مدير، محاسب…" /></Field>
          <Field label="الجوال"><input name="repPhone" inputMode="tel" dir="ltr" className="input" /></Field>
          <SectionTitle hint="رحلة العميل الجديد في مسار واحد">بعد الحفظ</SectionTitle>
          <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm sm:col-span-2 lg:col-span-3">
            <legend className="sr-only">الخطوة التالية بعد حفظ العميل</legend>
            <label className="flex items-center gap-2"><input type="radio" name="next" value="profile" defaultChecked className="size-4 accent-brand-600" />فتح ملف العميل وقائمة الاستلام</label>
            <label className="flex items-center gap-2"><input type="radio" name="next" value="tx" className="size-4 accent-brand-600" />فتح أول معاملة للشركة مباشرة</label>
            <label className="flex items-center gap-2"><input type="radio" name="next" value="quote" className="size-4 accent-brand-600" />إعداد عرض سعر</label>
          </fieldset>
        </>
      )}
      <Field label="ملاحظات" wide>
        <textarea name="notes" rows={2} defaultValue={client?.notes ?? ""} className="input" />
      </Field>
    </FieldGrid>
  );
}


export function CompanyFields({ company, clients, clientId }: {
  company?: Company;
  clients?: Opt[];
  clientId?: string;
}) {
  return (
    <FieldGrid>
      {company && <input type="hidden" name="id" value={company.id} />}
      {clients ? (
        <Field label="العميل المالك *">
          <select name="clientId" required defaultValue={company?.clientId ?? clientId ?? ""} className="input">
            <option value="" disabled>اختر العميل</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
      ) : (
        <input type="hidden" name="clientId" value={company?.clientId ?? clientId} />
      )}
      <Field label="اسم الشركة *"><input name="name" required defaultValue={company?.name} className="input" /></Field>
      <Field label="الكيان القانوني">
        <input name="legalForm" list="legal-forms" defaultValue={company?.legalForm ?? ""} className="input" />
        <datalist id="legal-forms">{LEGAL_FORMS.map((f) => <option key={f} value={f} />)}</datalist>
      </Field>
      <Field label="المدينة"><input name="city" defaultValue={company?.city ?? ""} className="input" /></Field>
      <Field label="النشاط"><input name="activity" defaultValue={company?.activity ?? ""} className="input" /></Field>
      <Field label="رأس المال (ريال)">
        <input name="capital" inputMode="decimal" dir="ltr" defaultValue={company?.capital != null ? String(company.capital) : ""} className="input" />
      </Field>
      <Field label="تاريخ التأسيس">
        <DateField name="foundedAt" defaultValue={dateInputValue(company?.foundedAt)} />
      </Field>
      <Field label="حالة المنشأة">
        <select name="status" defaultValue={company?.status ?? "ACTIVE"} className="input">
          {Object.entries(COMPANY_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>

      <SectionTitle>الأرقام الرسمية</SectionTitle>
      <OcrFill kind="cr" numberField="crNumber" dateField="crExpiry" />
      <Field label="رقم السجل التجاري">
        <input name="crNumber" inputMode="numeric" maxLength={10} dir="ltr" defaultValue={company?.crNumber ?? ""} className="input" />
      </Field>
      <Field label="تاريخ انتهاء السجل">
        <DateField name="crExpiry" defaultValue={dateInputValue(company?.crExpiry)} />
      </Field>
      <Field label="الرقم الموحد (700)">
        <input name="unifiedNumber" inputMode="numeric" maxLength={10} dir="ltr" defaultValue={company?.unifiedNumber ?? ""} className="input" />
      </Field>
      <Field label="الرقم الضريبي (15 رقم)">
        <input name="vatNumber" inputMode="numeric" maxLength={15} dir="ltr" defaultValue={company?.vatNumber ?? ""} className="input" />
      </Field>
      <Field label="العنوان الوطني المختصر">
        <input name="nationalAddress" dir="ltr" maxLength={8} placeholder="RRRD2929" defaultValue={company?.nationalAddress ?? ""} className="input uppercase" />
      </Field>
      <Field label="الشارع (للفاتورة الإلكترونية)">
        <input name="streetName" defaultValue={company?.streetName ?? ""} className="input" />
      </Field>
      <Field label="رقم المبنى (4 أرقام)">
        <input name="buildingNumber" inputMode="numeric" maxLength={4} dir="ltr" defaultValue={company?.buildingNumber ?? ""} className="input" />
      </Field>
      <Field label="الحي">
        <input name="district" defaultValue={company?.district ?? ""} className="input" />
      </Field>
      <Field label="الرمز البريدي (5 أرقام)">
        <input name="postalCode" inputMode="numeric" maxLength={5} dir="ltr" defaultValue={company?.postalCode ?? ""} className="input" />
      </Field>
      <Field label="رقم ملف مكتب العمل">
        <input name="molFileNumber" dir="ltr" defaultValue={company?.molFileNumber ?? ""} className="input" />
      </Field>
      <Field label="رقم الاشتراك في التأمينات">
        <input name="gosiNumber" inputMode="numeric" dir="ltr" defaultValue={company?.gosiNumber ?? ""} className="input" />
      </Field>

      <SectionTitle>العمالة والسعودة</SectionTitle>
      <Field label="نطاق المنشأة">
        <select name="nitaqat" defaultValue={company?.nitaqat ?? ""} className="input">
          <option value="">—</option>
          {NITAQAT_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </Field>
      <Field label="عدد الموظفين السعوديين">
        <input name="saudiCount" type="number" min={0} defaultValue={company?.saudiCount ?? ""} className="input" />
      </Field>
      <Field label="عدد الموظفين غير السعوديين">
        <input name="nonSaudiCount" type="number" min={0} defaultValue={company?.nonSaudiCount ?? ""} className="input" />
      </Field>

      <Field label="ملاحظات" wide>
        <textarea name="notes" rows={2} defaultValue={company?.notes ?? ""} className="input" />
      </Field>
    </FieldGrid>
  );
}
