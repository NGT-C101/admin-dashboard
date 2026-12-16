// نموذج التغطية الإعلامية
import type { PrMention } from "@prisma/client";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import FilePicker from "@/components/ui/FilePicker";
import { saveMention } from "@/app/(dashboard)/pr/media-actions";
import { MENTION_KIND_LABELS, SENTIMENT_LABELS, dayInput, enumKeys } from "@/lib/pr";

export default function MentionForm({ m, orgs, clients = [] }: { m?: PrMention; orgs: { id: string; name: string }[]; clients?: { id: string; name: string }[] }) {
  return (
    <ActionForm action={saveMention} submitLabel={m ? "حفظ التعديلات" : "إضافة التغطية"} resetOnSuccess={!m}>
      {m && <input type="hidden" name="id" value={m.id} />}
      <FieldGrid>
        <Field label="العنوان" wide><input name="title" required defaultValue={m?.title} className="input" placeholder="عنوان الخبر أو المقال أو المقابلة" /></Field>
        <Field label="الوسيلة الإعلامية"><input name="outlet" required defaultValue={m?.outlet} className="input" placeholder="مثال: صحيفة الرياض" /></Field>
        <Field label="تاريخ النشر"><DateField name="date" required defaultValue={dayInput(m?.date)} /></Field>
        <Field label="النوع">
          <select name="kind" defaultValue={m?.kind ?? "NEWS"} className="input">
            {enumKeys(MENTION_KIND_LABELS).map((k) => <option key={k} value={k}>{MENTION_KIND_LABELS[k]}</option>)}
          </select>
        </Field>
        <Field label="طابع التغطية">
          <select name="sentiment" defaultValue={m?.sentiment ?? "POSITIVE"} className="input">
            {enumKeys(SENTIMENT_LABELS).map((k) => <option key={k} value={k}>{SENTIMENT_LABELS[k]}</option>)}
          </select>
        </Field>
        <Field label="الوصول التقريبي"><input name="reach" inputMode="numeric" defaultValue={m?.reach ?? ""} className="input" placeholder="عدد المشاهدات أو القراء" /></Field>
        <Field label="جهة مرتبطة (اختياري)">
          <select name="orgId" defaultValue={m?.orgId ?? ""} className="input">
            <option value="">—</option>
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </Field>
        {clients.length > 0 && (
          <Field label="عميل مذكور في التغطية (اختياري)">
            <select name="clientId" defaultValue={m?.clientId ?? ""} className="input">
              <option value="">—</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="الرابط" wide><input name="url" dir="ltr" defaultValue={m?.url ?? ""} className="input" placeholder="https://…" /></Field>
        <Field label="ملاحظات" wide><textarea name="notes" rows={2} defaultValue={m?.notes ?? ""} className="input" placeholder="ملخص التغطية، أو الإجراء المطلوب إن كانت سلبية" /></Field>
      </FieldGrid>
      <FilePicker name="files" multiple accept="application/pdf,image/*" label="إرفاق صورة أو نسخة PDF" />
    </ActionForm>
  );
}
