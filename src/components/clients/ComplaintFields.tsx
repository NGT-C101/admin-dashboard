// حقول تسجيل شكوى جديدة
import ClientCompanyPicker from "@/components/ClientCompanyPicker";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import { COMPLAINT_CHANNELS, COMPLAINT_SEVERITY_LABELS } from "@/lib/client-service-labels";

type C = { id: string; name: string; companies: { id: string; name: string }[] };
export default function ComplaintFields({ clients, users, clientId, companyId, transactionId }: {
  clients: C[]; users: { id: string; name: string }[]; clientId?: string; companyId?: string; transactionId?: string;
}) {
  return (
    <FieldGrid>
      {transactionId && <input type="hidden" name="transactionId" value={transactionId} />}
      <ClientCompanyPicker clients={clients} clientId={clientId} companyId={companyId} />
      <Field label="موضوع الشكوى *"><input name="subject" required maxLength={200} placeholder="مثال: تأخر إنجاز تجديد السجل" className="input" /></Field>
      <Field label="الأهمية">
        <select name="severity" defaultValue="MEDIUM" className="input">
          {Object.entries(COMPLAINT_SEVERITY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Field>
      <Field label="وردت عبر">
        <select name="channel" defaultValue="" className="input">
          <option value="">—</option>
          {COMPLAINT_CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </Field>
      <Field label="المسؤول عن المعالجة">
        <select name="assigneeId" defaultValue="" className="input">
          <option value="">مدير حساب العميل (تلقائياً)</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </Field>
      <Field label="موعد الحل (افتراضياً: يوم للعالية، 3 للمتوسطة، 7 للمنخفضة)"><DateField name="dueAt" /></Field>
      <Field label="التفاصيل" wide><textarea name="details" rows={3} maxLength={3000} className="input" /></Field>
    </FieldGrid>
  );
}
