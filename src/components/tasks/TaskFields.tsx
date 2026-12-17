// حقول المهمة (إضافة وتعديل)
import type { Task } from "@prisma/client";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import { dateInputValue, txNumber } from "@/lib/format";
import { PRIORITY_LABELS, REPEAT_LABELS, parseChecklist } from "@/lib/tasks";

export default function TaskFields({ task, users, meId, txNum, txRef, canLinkTx }: {
  task?: Task; users: { id: string; name: string }[]; meId: string; txNum?: number | null; txRef?: string; canLinkTx: boolean;
}) {
  return (
    <FieldGrid>
      <Field label="المهمة"><input name="title" required maxLength={160} defaultValue={task?.title} className="input" placeholder="مثال: تجهيز ملف التجديد" /></Field>
      <Field label="المكلّف">
        <select name="assigneeId" defaultValue={task?.assigneeId ?? meId} className="input">
          {users.map((u) => <option key={u.id} value={u.id}>{u.id === meId ? `أنا (${u.name})` : u.name}</option>)}
        </select>
      </Field>
      <Field label="الموعد"><DateField name="dueAt" defaultValue={dateInputValue(task?.dueAt)} /></Field>
      <Field label="الأولوية">
        <select name="priority" defaultValue={task?.priority ?? "NORMAL"} className="input">
          {Object.entries(PRIORITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <Field label="التكرار">
        <select name="repeat" defaultValue={task?.repeat ?? "NONE"} className="input">
          {Object.entries(REPEAT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      {canLinkTx && <Field label="ربط بمعاملة (اختياري)"><input name="txRef" dir="ltr" defaultValue={txNum ? txNumber(txNum) : (txRef ?? "")} className="input" placeholder="NGT2026-00001" /></Field>}
      <Field label="قائمة التحقق (بند في كل سطر)" wide><textarea name="checklist" rows={3} defaultValue={parseChecklist(task?.checklist).map((x) => x.t).join("\n")} className="input" /></Field>
      <Field label="ملاحظات" wide><textarea name="notes" rows={3} maxLength={2000} defaultValue={task?.notes ?? ""} className="input" /></Field>
    </FieldGrid>
  );
}
