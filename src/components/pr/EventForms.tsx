// نماذج الفعاليات
import type { PrEvent } from "@prisma/client";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import FilePicker from "@/components/ui/FilePicker";
import { addGuest, addTask, completeEvent, saveEvent } from "@/app/(dashboard)/pr/event-actions";
import { EVENT_KIND_LABELS, enumKeys, riyadhInput } from "@/lib/pr";
import CheckList from "./CheckList";

type Opt = { id: string; name: string };

export function EventForm({ e, users, orgs }: { e?: PrEvent; users: Opt[]; orgs: Opt[] }) {
  return (
    <ActionForm action={saveEvent} submitLabel={e ? "حفظ التعديلات" : "إضافة الفعالية"} resetOnSuccess={!e}>
      {e && <input type="hidden" name="id" value={e.id} />}
      <FieldGrid>
        <Field label="اسم الفعالية"><input name="title" required defaultValue={e?.title} className="input" /></Field>
        <Field label="النوع">
          <select name="kind" defaultValue={e?.kind ?? "ATTENDED"} className="input">
            {enumKeys(EVENT_KIND_LABELS).map((k) => <option key={k} value={k}>{EVENT_KIND_LABELS[k]}</option>)}
          </select>
        </Field>
        <Field label="الجهة المنظمة أو الشريكة">
          <select name="orgId" defaultValue={e?.orgId ?? ""} className="input">
            <option value="">—</option>
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </Field>
        <Field label="البداية"><DateField name="startAt" required withTime defaultTime="09:00" defaultValue={riyadhInput(e?.startAt)} /></Field>
        <Field label="النهاية (اختياري)"><DateField name="endAt" withTime defaultTime="17:00" defaultValue={riyadhInput(e?.endAt)} /></Field>
        <Field label="المكان"><input name="location" defaultValue={e?.location ?? ""} className="input" placeholder="مثال: فندق … — الرياض" /></Field>
        <Field label="الميزانية المخططة (ريال)"><input name="budget" inputMode="decimal" defaultValue={e?.budget?.toString() ?? ""} className="input" /></Field>
        <Field label="المسؤول عن الفعالية">
          <select name="ownerId" defaultValue={e?.ownerId ?? ""} className="input">
            <option value="">{e ? "—" : "أنا"}</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
        <Field label="الأهداف" wide><textarea name="objectives" rows={3} defaultValue={e?.objectives ?? ""} className="input" placeholder="مثال: التعريف بخدمات الشركة، بناء علاقات مع الجهات، الحصول على عملاء جدد" /></Field>
      </FieldGrid>
      {!e && (
        <div className="space-y-1">
          <span className="text-sm text-neutral-600">فريق العمل (اختياري)</span>
          <CheckList name="team" items={users} placeholder="ابحث عن زميل" height="max-h-40" />
        </div>
      )}
      <FilePicker name="files" multiple accept="application/pdf,image/*" label="إرفاق ملفات (دعوة، برنامج…)" />
    </ActionForm>
  );
}

export function TaskForm({ eventId, users }: { eventId: string; users: Opt[] }) {
  return (
    <ActionForm action={addTask} submitLabel="إضافة المهمة" className="space-y-3">
      <input type="hidden" name="eventId" value={eventId} />
      <Field label="المهمة"><input name="title" required className="input" placeholder="مثال: حجز القاعة، طباعة المطويات، تجهيز العرض" /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="المسؤول">
          <select name="assigneeId" defaultValue="" className="input">
            <option value="">—</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
        <Field label="الموعد"><DateField name="dueDate" /></Field>
      </div>
    </ActionForm>
  );
}

export function GuestForm({ eventId }: { eventId: string }) {
  return (
    <ActionForm action={addGuest} submitLabel="إضافة الضيف">
      <input type="hidden" name="eventId" value={eventId} />
      <FieldGrid>
        <Field label="الاسم"><input name="name" required className="input" /></Field>
        <Field label="الجهة"><input name="organization" className="input" /></Field>
        <Field label="المنصب"><input name="title" className="input" /></Field>
        <Field label="الجوال"><input name="phone" dir="ltr" className="input" /></Field>
        <Field label="ملاحظة" wide><input name="note" className="input" /></Field>
      </FieldGrid>
    </ActionForm>
  );
}

export function ResultForm({ e }: { e: PrEvent }) {
  return (
    <ActionForm action={completeEvent} submitLabel={e.status === "DONE" ? "حفظ النتائج" : "تسجيل النتائج وإغلاق الفعالية"} resetOnSuccess={false}>
      <input type="hidden" name="eventId" value={e.id} />
      <FieldGrid>
        <Field label="النتائج والدروس المستفادة" wide><textarea name="outcome" required rows={4} defaultValue={e.outcome ?? ""} className="input" /></Field>
        <Field label="التكلفة الفعلية (ريال)"><input name="actualCost" inputMode="decimal" defaultValue={e.actualCost?.toString() ?? ""} className="input" /></Field>
        <Field label="عملاء محتملون من الفعالية"><input name="leads" inputMode="numeric" defaultValue={e.leads ?? ""} className="input" /></Field>
        <Field label="تقييم الفعالية (داخلياً)">
          <select name="rating" defaultValue={e.rating ?? ""} className="input">
            <option value="">—</option>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} من 5</option>)}
          </select>
        </Field>
      </FieldGrid>
      <FilePicker name="files" multiple accept="application/pdf,image/*" label="إرفاق صور أو تقرير" />
    </ActionForm>
  );
}
