"use client";

// حقول عرض السعر: العميل، الصلاحية، البنود بحساب مباشر للإجمالي والضريبة
import { useRef, useState } from "react";
import LineItemsEditor, { type Service } from "@/components/LineItemsEditor";
import ClientCompanyPicker from "@/components/ClientCompanyPicker";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import { PAYMENT_TERMS } from "@/lib/quotes";

type Client = { id: string; name: string; companies: { id: string; name: string }[] };
export type QuoteDraft = {
  id?: string; clientId?: string | null; companyId?: string | null; title?: string; validUntil: string;
  paymentTerms?: string | null; notes?: string | null; govFees?: string | null;
  items: { description: string; quantity: string; unitPrice: string; serviceTypeId: string | null }[];
};

export default function QuoteFields({ clients, services, draft, special = {}, costs }: {
  clients: Client[]; services: Service[]; draft: QuoteDraft;
  special?: Record<string, Record<string, number>>; // الأسعار الخاصة: عميل ← خدمة ← سعر
  costs?: Record<string, { avg: number; n: number }>; // متوسط تكلفة تنفيذ الخدمة
}) {
  const box = useRef<HTMLDivElement>(null);
  const clientNow = () => box.current?.querySelector<HTMLSelectElement>('select[name="clientId"]')?.value ?? "";
  const [, rerender] = useState(0);

  return (
    <div ref={box} className="space-y-6" onChange={(e) => { if ((e.target as HTMLElement).getAttribute("name") === "clientId") rerender((n) => n + 1); }}>
      {draft.id && <input type="hidden" name="id" value={draft.id} />}
      <FieldGrid>
        <ClientCompanyPicker clients={clients} clientId={draft.clientId} companyId={draft.companyId} />
        <Field label="عنوان العرض *">
          <input name="title" required defaultValue={draft.title} placeholder="مثال: تأسيس شركة واستخراج التراخيص" className="input" />
        </Field>
        <Field label="صالح حتى *">
          <DateField name="validUntil" defaultValue={draft.validUntil} required />
        </Field>
        <Field label="طريقة الدفع">
          <input name="paymentTerms" list="payment-terms" defaultValue={draft.paymentTerms ?? ""} placeholder="اختر أو اكتب" className="input" />
          <datalist id="payment-terms">{PAYMENT_TERMS.map((t) => <option key={t} value={t} />)}</datalist>
        </Field>
        <Field label="الرسوم الحكومية المتوقعة (خارج العرض، بالريال)">
          <input name="govFees" inputMode="decimal" dir="ltr" defaultValue={draft.govFees ?? ""} className="input" />
        </Field>
      </FieldGrid>

      <LineItemsEditor services={services} items={draft.items} special={special} clientId={clientNow} costs={costs} />

      <Field label="ملاحظات وشروط تظهر للعميل" wide>
        <textarea name="notes" rows={3} defaultValue={draft.notes ?? ""} className="input" />
      </Field>
    </div>
  );
}
