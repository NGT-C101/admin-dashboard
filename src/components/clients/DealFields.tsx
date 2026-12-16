// حقول الصفقة (إنشاء وتعديل)
import type { Deal } from "@prisma/client";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import { CLIENT_SOURCES } from "@/lib/clients";
import { dayInput } from "@/lib/pr";

type Opt = { id: string; name: string };
export type DealOptions = { clients?: Opt[]; services: Opt[]; users: Opt[]; campaigns?: Opt[]; events?: Opt[] };

export default function DealFields({ deal, opts, preset, me }: {
  deal?: Deal; opts: DealOptions; me: string;
  preset?: { clientId?: string; title?: string; serviceId?: string; source?: string; notes?: string; campaignId?: string; eventId?: string; newClientName?: string; newClientPhone?: string };
}) {
  return (
    <div className="space-y-4">
      {!deal && opts.clients && (
        <div className="grid gap-4 rounded-xl border border-neutral-200 p-3 sm:grid-cols-3">
          <Field label="العميل">
            <select name="clientId" defaultValue={preset?.clientId ?? ""} className="input">
              <option value="">— عميل محتمل جديد —</option>
              {opts.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="أو اسم العميل المحتمل الجديد"><input name="newClientName" defaultValue={preset?.newClientName} className="input" placeholder="يُسجَّل في دليل العملاء كعميل محتمل" /></Field>
          <Field label="جواله"><input name="newClientPhone" dir="ltr" defaultValue={preset?.newClientPhone} className="input" /></Field>
        </div>
      )}
      <FieldGrid>
        <Field label="عنوان الصفقة" wide><input name="title" required defaultValue={deal?.title ?? preset?.title} className="input" placeholder="مثال: تجديد إقامات 12 عاملاً لشركة…" /></Field>
        <Field label="الخدمة">
          <select name="serviceTypeId" defaultValue={deal?.serviceTypeId ?? preset?.serviceId ?? ""} className="input">
            <option value="">—</option>
            {opts.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="القيمة المتوقعة (ر.س)"><input name="value" inputMode="decimal" dir="ltr" defaultValue={deal?.value?.toString() ?? ""} className="input" /></Field>
        <Field label="الإغلاق المتوقع"><DateField name="expectedClose" defaultValue={dayInput(deal?.expectedClose)} /></Field>
        <Field label="المسؤول">
          <select name="ownerId" defaultValue={deal?.ownerId ?? me} className="input">
            {opts.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
        <Field label="المصدر">
          <select name="source" defaultValue={deal?.source ?? preset?.source ?? ""} className="input">
            <option value="">—</option>
            {[...new Set([...(preset?.source ? [preset.source] : []), ...(deal?.source ? [deal.source] : []), ...CLIENT_SOURCES, "عميل حالي", "فرصة تلقائية"])].map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
        {!!opts.campaigns?.length && (
          <Field label="من حملة">
            <select name="campaignId" defaultValue={deal?.campaignId ?? preset?.campaignId ?? ""} className="input">
              <option value="">—</option>
              {opts.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        )}
        {!!opts.events?.length && (
          <Field label="من فعالية">
            <select name="eventId" defaultValue={deal?.eventId ?? preset?.eventId ?? ""} className="input">
              <option value="">—</option>
              {opts.events.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="الخطوة التالية"><input name="nextStep" defaultValue={deal?.nextStep ?? ""} className="input" placeholder="مثال: الاتصال لتأكيد الاحتياج" /></Field>
        <Field label="موعد الخطوة التالية"><DateField name="nextStepAt" defaultValue={dayInput(deal?.nextStepAt)} /></Field>
        <Field label="ملاحظات" wide><textarea name="notes" rows={3} defaultValue={deal?.notes ?? preset?.notes ?? ""} className="input" /></Field>
      </FieldGrid>
    </div>
  );
}
