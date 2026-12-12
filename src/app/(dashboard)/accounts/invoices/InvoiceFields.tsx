"use client";

// حقول الفاتورة: العميل والشركة (المشتري)، الاستحقاق والتوريد، البنود، الملاحظات
import { useRef, useState } from "react";
import ClientCompanyPicker from "@/components/ClientCompanyPicker";
import LineItemsEditor, { type LineDraft, type Service } from "@/components/LineItemsEditor";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";

type Client = { id: string; name: string; companies: { id: string; name: string }[] };
export type InvoiceDraft = {
  id?: string; clientId?: string | null; companyId?: string | null; dueDate: string; supplyDate?: string | null;
  transactionId?: string | null; quoteId?: string | null; notes?: string | null; items: LineDraft[];
};

export default function InvoiceFields({ clients, services, draft, special = {} }: {
  clients: Client[]; services: Service[]; draft: InvoiceDraft; special?: Record<string, Record<string, number>>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const clientNow = () => box.current?.querySelector<HTMLSelectElement>('select[name="clientId"]')?.value ?? "";
  const [, rerender] = useState(0);
  return (
    <div ref={box} className="space-y-6" onChange={(e) => { if ((e.target as HTMLElement).getAttribute("name") === "clientId") rerender((n) => n + 1); }}>
      {draft.id && <input type="hidden" name="id" value={draft.id} />}
      {draft.transactionId && <input type="hidden" name="transactionId" value={draft.transactionId} />}
      {draft.quoteId && <input type="hidden" name="quoteId" value={draft.quoteId} />}
      <FieldGrid>
        <ClientCompanyPicker clients={clients} clientId={draft.clientId} companyId={draft.companyId} companyRequired />
        <Field label="تاريخ الاستحقاق *">
          <DateField name="dueDate" defaultValue={draft.dueDate} required />
        </Field>
        <Field label="تاريخ التوريد (إن اختلف عن تاريخ الإصدار)">
          <DateField name="supplyDate" defaultValue={draft.supplyDate ?? undefined} />
        </Field>
      </FieldGrid>
      <LineItemsEditor services={services} items={draft.items} special={special} clientId={clientNow} />
      <Field label="ملاحظات تظهر في الفاتورة" wide>
        <textarea name="notes" rows={3} defaultValue={draft.notes ?? ""} className="input" />
      </Field>
      <p className="text-xs text-neutral-500">الرسوم الحكومية لا تدخل في الفاتورة ولا تخضع للضريبة. تُحفظ الفاتورة مسودة أولاً، ثم تُصدر برقم تسلسلي ولا تُعدّل بعد الإصدار.</p>
    </div>
  );
}
