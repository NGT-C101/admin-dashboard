// نماذج الجهات والشراكات: الجهة، المسؤول، الاتفاقية، التواصل
import type { PrAgreement, PrContact, PrOrg } from "@prisma/client";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import FilePicker from "@/components/ui/FilePicker";
import { addActivity, saveAgreement, saveContact, saveOrg } from "@/app/(dashboard)/pr/partner-actions";
import {
  ACTIVITY_KIND_LABELS, AGREEMENT_KIND_LABELS, ORG_KIND_LABELS, RELATION_LABELS, dayInput, enumKeys, riyadhInput,
} from "@/lib/pr";

type Opt = { id: string; name: string };

export function OrgForm({ org, users, entities }: { org?: PrOrg; users: Opt[]; entities: Opt[] }) {
  return (
    <ActionForm action={saveOrg} submitLabel={org ? "حفظ التعديلات" : "إضافة الجهة"} resetOnSuccess={!org}>
      {org && <input type="hidden" name="id" value={org.id} />}
      <FieldGrid>
        <Field label="اسم الجهة"><input name="name" required defaultValue={org?.name} className="input" /></Field>
        <Field label="نوع الجهة">
          <select name="kind" defaultValue={org?.kind ?? "GOVERNMENT"} className="input">
            {enumKeys(ORG_KIND_LABELS).map((k) => <option key={k} value={k}>{ORG_KIND_LABELS[k]}</option>)}
          </select>
        </Field>
        <Field label="مستوى العلاقة">
          <select name="relation" defaultValue={org?.relation ?? "ACTIVE"} className="input">
            {enumKeys(RELATION_LABELS).map((k) => <option key={k} value={k}>{RELATION_LABELS[k]}</option>)}
          </select>
        </Field>
        <Field label="مسؤول العلاقة لدينا">
          <select name="ownerId" defaultValue={org?.ownerId ?? ""} className="input">
            <option value="">{org ? "— بدون —" : "أنا"}</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
        <Field label="الجهة الحكومية في كتالوج الخدمات (اختياري)">
          <select name="govEntityId" defaultValue={org?.govEntityId ?? ""} className="input">
            <option value="">— لا يوجد ربط —</option>
            {entities.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </Field>
        <Field label="المدينة"><input name="city" defaultValue={org?.city ?? ""} className="input" /></Field>
        <Field label="الهاتف"><input name="phone" dir="ltr" defaultValue={org?.phone ?? ""} className="input" /></Field>
        <Field label="البريد الإلكتروني"><input name="email" dir="ltr" defaultValue={org?.email ?? ""} className="input" /></Field>
        <Field label="الموقع الإلكتروني"><input name="website" dir="ltr" defaultValue={org?.website ?? ""} className="input" placeholder="example.gov.sa" /></Field>
        <Field label="العنوان" wide><input name="address" defaultValue={org?.address ?? ""} className="input" /></Field>
        <Field label="ملاحظات" wide><textarea name="notes" rows={3} defaultValue={org?.notes ?? ""} className="input" /></Field>
      </FieldGrid>
      {org && (
        <label className="flex items-center gap-2 text-sm">
          <input type="hidden" name="active" value="off" />
          <input type="checkbox" name="active" value="on" defaultChecked={org.active} className="size-4" /> الجهة نشطة (تظهر في القوائم)
        </label>
      )}
    </ActionForm>
  );
}

export function ContactForm({ orgId, c }: { orgId: string; c?: PrContact }) {
  return (
    <ActionForm action={saveContact} submitLabel={c ? "حفظ" : "إضافة المسؤول"} resetOnSuccess={!c}>
      <input type="hidden" name="orgId" value={orgId} />
      {c && <input type="hidden" name="id" value={c.id} />}
      <FieldGrid>
        <Field label="الاسم"><input name="name" required defaultValue={c?.name} className="input" /></Field>
        <Field label="المنصب"><input name="title" defaultValue={c?.title ?? ""} className="input" /></Field>
        <Field label="الجوال"><input name="phone" dir="ltr" defaultValue={c?.phone ?? ""} className="input" /></Field>
        <Field label="البريد الإلكتروني"><input name="email" dir="ltr" defaultValue={c?.email ?? ""} className="input" /></Field>
        <Field label="ملاحظات" wide><input name="notes" defaultValue={c?.notes ?? ""} className="input" /></Field>
      </FieldGrid>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="primary" defaultChecked={c?.primary} className="size-4" /> جهة الاتصال الرئيسية</label>
    </ActionForm>
  );
}

export function AgreementForm({ orgId, a }: { orgId: string; a?: PrAgreement }) {
  return (
    <ActionForm action={saveAgreement} submitLabel={a ? "حفظ الاتفاقية" : "إضافة الاتفاقية"} resetOnSuccess={!a}>
      <input type="hidden" name="orgId" value={orgId} />
      {a && <input type="hidden" name="id" value={a.id} />}
      <FieldGrid>
        <Field label="عنوان الاتفاقية"><input name="title" required defaultValue={a?.title} className="input" /></Field>
        <Field label="النوع">
          <select name="kind" defaultValue={a?.kind ?? "MOU"} className="input">
            {enumKeys(AGREEMENT_KIND_LABELS).map((k) => <option key={k} value={k}>{AGREEMENT_KIND_LABELS[k]}</option>)}
          </select>
        </Field>
        <Field label="القيمة (ريال، اختياري)"><input name="value" inputMode="decimal" defaultValue={a?.value?.toString() ?? ""} className="input" /></Field>
        <Field label="تاريخ البداية"><DateField name="startDate" required defaultValue={dayInput(a?.startDate)} /></Field>
        <Field label="تاريخ الانتهاء (اتركه فارغاً إن كانت مفتوحة)"><DateField name="endDate" defaultValue={dayInput(a?.endDate)} /></Field>
        <Field label="التذكير قبل الانتهاء بـ (يوم)"><input name="noticeDays" inputMode="numeric" defaultValue={a?.noticeDays ?? 30} className="input" /></Field>
        <Field label="المزايا والالتزامات" wide><textarea name="benefits" rows={3} defaultValue={a?.benefits ?? ""} className="input" /></Field>
      </FieldGrid>
      <FilePicker name="files" multiple accept="application/pdf,image/*" label="إرفاق نسخة الاتفاقية" />
    </ActionForm>
  );
}

export function ActivityForm({ orgId, contacts }: { orgId: string; contacts: { id: string; name: string }[] }) {
  return (
    <ActionForm action={addActivity} submitLabel="تسجيل التواصل">
      <input type="hidden" name="orgId" value={orgId} />
      <FieldGrid>
        <Field label="نوع التواصل">
          <select name="kind" defaultValue="MEETING" className="input">
            {enumKeys(ACTIVITY_KIND_LABELS).map((k) => <option key={k} value={k}>{ACTIVITY_KIND_LABELS[k]}</option>)}
          </select>
        </Field>
        <Field label="التاريخ والوقت"><DateField name="date" required withTime defaultValue={riyadhInput(new Date())} /></Field>
        <Field label="مع">
          <select name="contactId" defaultValue="" className="input">
            <option value="">—</option>
            {contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="الملخص" wide><textarea name="summary" required rows={3} className="input" /></Field>
        <Field label="الإجراء التالي (اختياري)" wide><input name="nextAction" className="input" placeholder="مثال: إرسال مسودة مذكرة التفاهم" /></Field>
        <Field label="موعد الإجراء التالي"><DateField name="nextDate" /></Field>
      </FieldGrid>
    </ActionForm>
  );
}
