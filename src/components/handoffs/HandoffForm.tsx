"use client";

// نموذج الإسناد: النوع (طلب داخلي / تحويل) ثم الوجهة ثم المطلوب والموعد والمرفقات
import { useState } from "react";
import { createHandoff } from "@/app/(dashboard)/handoffs/actions";
import HandoffPicker from "@/components/handoffs/HandoffPicker";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import FilePicker from "@/components/ui/FilePicker";
import type { DirSection } from "@/lib/handoff-labels";

export default function HandoffForm({ txId, sections, canTransfer, assigneeId }: {
  txId: string; sections: DirSection[]; canTransfer: boolean; assigneeId: string | null;
}) {
  const [kind, setKind] = useState<"REQUEST" | "TRANSFER">("REQUEST");
  return (
    <ActionForm action={createHandoff} submitLabel={kind === "TRANSFER" ? "تحويل المعاملة" : "إرسال الطلب"} className="mt-3 space-y-3">
      <input type="hidden" name="id" value={txId} />
      <div role="radiogroup" aria-label="نوع الإسناد" className="grid grid-cols-2 gap-2 text-sm">
        {([["REQUEST", "طلب داخلي", "مهمة لإدارة أخرى والمعاملة معك"], ["TRANSFER", "تحويل المعاملة", "تنتقل المسؤولية للإدارة"]] as const).map(([k, l, d]) => (
          <label key={k} className={`rounded-lg border p-2 ${kind === k ? "border-gold-500 bg-gold-50" : "border-neutral-200"} ${k === "TRANSFER" && !canTransfer ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
            <input type="radio" name="kind" value={k} checked={kind === k} disabled={k === "TRANSFER" && !canTransfer} onChange={() => setKind(k)} className="me-1" />
            <b>{l}</b><span className="block text-xs text-neutral-500">{d}</span>
          </label>
        ))}
      </div>
      <HandoffPicker key={kind} sections={sections} kind={kind} excludeUserId={kind === "TRANSFER" ? assigneeId : null} />
      <Field label={kind === "REQUEST" ? "المطلوب من الإدارة *" : "ملاحظة للمستلم"}>
        <textarea name="task" rows={3} required={kind === "REQUEST"} className="input"
          placeholder={kind === "REQUEST" ? "مثال: إصدار فاتورة أتعاب التأسيس" : "مثال: العميل ينتظر اتصالاً قبل الخميس"} />
      </Field>
      {kind === "REQUEST" && <Field label="موعد الإنجاز"><DateField name="dueDate" /></Field>}
      <FilePicker name="files" multiple accept="application/pdf,image/*" label="إرفاق مستندات (اختياري)" />
      {kind === "TRANSFER" && <div className="text-xs text-neutral-500">إن اخترت موظفاً تنتقل المعاملة إليه فوراً ويستلمها بتعهد، وإلا تبقى معك حتى يستلمها أحد أعضاء الإدارة.</div>}
    </ActionForm>
  );
}
