// حقول بند الترخيص/الاشتراك المشتركة بين الإضافة والتعديل
import type { OrgItem } from "@prisma/client";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import { CYCLES, ORG_TYPE_LABELS } from "@/lib/org-items";
import { dateKey } from "@/lib/time";

const dk = (d: Date | null | undefined) => (d ? dateKey(d) : undefined);

export default function OrgItemFields({ i, users }: { i?: OrgItem; users: { id: string; name: string }[] }) {
  return (
    <div className="space-y-4">
      {i && <input type="hidden" name="id" value={i.id} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="النوع">
          <select name="type" defaultValue={i?.type ?? "SUBSCRIPTION"} className="input">
            {Object.entries(ORG_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="الاسم" wide><input name="title" defaultValue={i?.title} required maxLength={120} placeholder="اشتراك البريد الإلكتروني للموظفين" className="input" /></Field>
        <Field label="الجهة المصدرة أو المزوّد"><input name="provider" defaultValue={i?.provider ?? ""} maxLength={100} className="input" /></Field>
        <Field label="رقم الرخصة / الحساب"><input name="reference" defaultValue={i?.reference ?? ""} maxLength={80} dir="ltr" className="input" /></Field>
        <Field label="رابط البوابة (اختياري)"><input name="website" defaultValue={i?.website ?? ""} maxLength={200} dir="ltr" placeholder="https://" className="input" /></Field>
        <Field label="المسؤول عن المتابعة">
          <select name="ownerId" defaultValue={i?.ownerId ?? ""} className="input">
            <option value="">— بلا مسؤول (الشؤون الإدارية) —</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="تاريخ البداية"><DateField name="startDate" defaultValue={dk(i?.startDate)} /></Field>
        <Field label="تاريخ الانتهاء"><DateField name="expiryDate" defaultValue={dk(i?.expiryDate)} /></Field>
        <Field label="دورة التجديد">
          <select name="everyMonths" defaultValue={i ? String(i.everyMonths ?? "") : "12"} className="input">
            <option value="">غير دوري</option>
            {CYCLES.map((c) => <option key={c.months} value={c.months}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="التكلفة لكل دورة (ر.س شامل الضريبة)"><input name="cost" inputMode="decimal" defaultValue={i?.cost != null ? String(i.cost) : ""} className="input" /></Field>
        <Field label="ذكّرني قبل (يوماً)"><input name="remindDays" type="number" min={7} max={180} defaultValue={i?.remindDays ?? 30} className="input" /></Field>
        <Field label="عدد المستخدمين المشترك بهم"><input name="seats" type="number" min={0} defaultValue={i?.seats ?? ""} className="input" /></Field>
        <Field label="المستخدم منها فعلاً"><input name="seatsUsed" type="number" min={0} defaultValue={i?.seatsUsed ?? ""} className="input" /></Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="autoRenew" defaultChecked={i?.autoRenew ?? false} /> يتجدد تلقائياً (خصم من البطاقة)</label>
      </div>
      <Field label="ملاحظات"><textarea name="notes" defaultValue={i?.notes ?? ""} maxLength={1000} rows={2} className="input" /></Field>
      <p className="text-xs text-neutral-500">لا تُحفظ كلمات مرور البوابات هنا.</p>
    </div>
  );
}
