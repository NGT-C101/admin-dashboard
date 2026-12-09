// نماذج الحملات وتقويم المحتوى
import type { PrCampaign, PrContent, PrPlatform } from "@prisma/client";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import FilePicker from "@/components/ui/FilePicker";
import { closeCampaign, moveContent, saveCampaign, saveContent, saveMetrics } from "@/app/(dashboard)/pr/campaign-actions";
import { CONTENT_TYPE_LABELS, PLATFORM_COLORS, PLATFORM_LABELS, dayInput, enumKeys, riyadhInput } from "@/lib/pr";

type Opt = { id: string; name: string };

// اختيار المنصات: أزرار اختيار متعدد
export function PlatformPicker({ value = [], label = "المنصات" }: { value?: PrPlatform[]; label?: string }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm text-neutral-600">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {enumKeys(PLATFORM_LABELS).map((p) => (
          <label key={p} className="cursor-pointer">
            <input type="checkbox" name="platforms" value={p} defaultChecked={value.includes(p)} className="peer sr-only" />
            <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ring-1 ring-neutral-200 transition peer-checked:bg-gold-500/15 peer-checked:font-semibold peer-checked:ring-2 peer-checked:ring-gold-500 peer-focus-visible:outline peer-focus-visible:outline-2">
              <span className="size-2 rounded-full" style={{ background: PLATFORM_COLORS[p] }} aria-hidden="true" />
              {PLATFORM_LABELS[p]}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function CampaignForm({ c, users }: { c?: PrCampaign; users: Opt[] }) {
  return (
    <ActionForm action={saveCampaign} submitLabel={c ? "حفظ التعديلات" : "إضافة الحملة"} resetOnSuccess={!c}>
      {c && <input type="hidden" name="id" value={c.id} />}
      <FieldGrid>
        <Field label="اسم الحملة"><input name="name" required defaultValue={c?.name} className="input" placeholder="مثال: حملة اليوم الوطني 96" /></Field>
        <Field label="البداية"><DateField name="startDate" required defaultValue={dayInput(c?.startDate)} /></Field>
        <Field label="النهاية"><DateField name="endDate" defaultValue={dayInput(c?.endDate)} /></Field>
        <Field label="الميزانية (ريال)"><input name="budget" inputMode="decimal" defaultValue={c?.budget?.toString() ?? ""} className="input" /></Field>
        <Field label="المسؤول">
          <select name="ownerId" defaultValue={c?.ownerId ?? ""} className="input">
            <option value="">{c ? "—" : "أنا"}</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
        <Field label="الجمهور المستهدف"><input name="audience" defaultValue={c?.audience ?? ""} className="input" placeholder="مثال: أصحاب المنشآت الصغيرة في الرياض" /></Field>
        <Field label="الهدف" wide><textarea name="goal" rows={2} defaultValue={c?.goal ?? ""} className="input" placeholder="مثال: زيادة طلبات خدمة تأسيس الشركات 20٪" /></Field>
      </FieldGrid>
      <PlatformPicker value={c?.channels} label="القنوات" />
      <FilePicker name="files" multiple accept="application/pdf,image/*" label="إرفاق ملفات (خطة الحملة، الهوية…)" />
    </ActionForm>
  );
}

export function CampaignResultForm({ c }: { c: PrCampaign }) {
  return (
    <ActionForm action={closeCampaign} submitLabel={c.status === "DONE" ? "حفظ النتائج" : "تسجيل النتائج وإغلاق الحملة"} resetOnSuccess={false}>
      <input type="hidden" name="id" value={c.id} />
      <FieldGrid>
        <Field label="النتائج والدروس المستفادة" wide><textarea name="results" required rows={4} defaultValue={c.results ?? ""} className="input" /></Field>
        <Field label="المصروف الفعلي (ريال)"><input name="spent" inputMode="decimal" defaultValue={c.spent?.toString() ?? ""} className="input" /></Field>
        <Field label="الوصول (عدد من شاهدوا)"><input name="reach" inputMode="numeric" defaultValue={c.reach ?? ""} className="input" /></Field>
        <Field label="عملاء محتملون"><input name="leads" inputMode="numeric" defaultValue={c.leads ?? ""} className="input" /></Field>
      </FieldGrid>
      <FilePicker name="files" multiple accept="application/pdf,image/*" label="إرفاق تقرير الحملة" />
    </ActionForm>
  );
}

export function ContentForm({ c, users, campaigns, defaults, stay, limited }: {
  c?: PrContent; users: Opt[]; campaigns: Opt[];
  defaults?: { campaignId?: string; occasion?: string; date?: string; platforms?: PrPlatform[] };
  stay?: boolean; // البقاء في الصفحة بعد الإضافة (من صفحة الحملة)
  limited?: boolean; // المسند إليه من خارج القسم: لا يغيّر الإسناد ولا الحملة
}) {
  return (
    <ActionForm action={saveContent} submitLabel={c ? "حفظ المادة" : "إضافة المادة"} resetOnSuccess={!c}>
      {c && <input type="hidden" name="id" value={c.id} />}
      {stay && <input type="hidden" name="stay" value="1" />}
      <FieldGrid>
        <Field label="العنوان"><input name="title" required defaultValue={c?.title ?? (defaults?.occasion ? `تهنئة ${defaults.occasion}` : undefined)} className="input" /></Field>
        <Field label="النوع">
          <select name="type" defaultValue={c?.type ?? "POST"} className="input">
            {enumKeys(CONTENT_TYPE_LABELS).map((k) => <option key={k} value={k}>{CONTENT_TYPE_LABELS[k]}</option>)}
          </select>
        </Field>
        <Field label="موعد النشر"><DateField name="publishAt" withTime defaultTime="10:00" defaultValue={riyadhInput(c?.publishAt) ?? defaults?.date} /></Field>
        {limited ? (
          <>
            <input type="hidden" name="campaignId" value={c?.campaignId ?? ""} />
            <input type="hidden" name="assigneeId" value={c?.assigneeId ?? ""} />
          </>
        ) : (
          <>
            <Field label="الحملة (اختياري)">
              <select name="campaignId" defaultValue={c?.campaignId ?? defaults?.campaignId ?? ""} className="input">
                <option value="">—</option>
                {campaigns.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </Field>
            <Field label="المسؤول عن الإعداد">
              <select name="assigneeId" defaultValue={c?.assigneeId ?? ""} className="input">
                <option value="">—</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </Field>
          </>
        )}
        <Field label="المناسبة (اختياري)"><input name="occasion" defaultValue={c?.occasion ?? defaults?.occasion ?? ""} className="input" placeholder="مثال: اليوم الوطني" /></Field>
        <Field label="النص المقترح" wide><textarea name="body" rows={5} defaultValue={c?.body ?? ""} className="input" placeholder="اكتب نص المنشور أو الفكرة بالتفصيل" /></Field>
      </FieldGrid>
      <PlatformPicker value={c?.platforms ?? defaults?.platforms} />
      <FilePicker name="files" multiple accept="application/pdf,image/*" label="إرفاق التصميم أو المسودة" />
    </ActionForm>
  );
}

// زر انتقال بسيط (إرسال للاعتماد، بدء الإعداد، إلغاء…)
export function MoveButton({ id, to, label, confirm }: { id: string; to: string; label: string; confirm?: string }) {
  return (
    <ActionForm action={moveContent} submitLabel={label} confirm={confirm} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="to" value={to} />
    </ActionForm>
  );
}

export function ReviewForm({ id }: { id: string }) {
  return (
    <ActionForm action={moveContent} submitLabel="حفظ القرار" className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <Field label="القرار">
        <select name="decision" defaultValue="APPROVED" className="input">
          <option value="APPROVED">اعتماد للنشر</option>
          <option value="REJECTED">إعادة للتعديل</option>
        </select>
      </Field>
      <Field label="ملاحظات (إلزامية عند الإعادة)"><textarea name="note" rows={2} className="input" /></Field>
    </ActionForm>
  );
}

export function PublishForm({ id }: { id: string }) {
  return (
    <ActionForm action={moveContent} submitLabel="تسجيل النشر" className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="to" value="PUBLISHED" />
      <Field label="رابط المنشور (اختياري)"><input name="url" dir="ltr" className="input" placeholder="https://…" /></Field>
    </ActionForm>
  );
}

export function MetricsForm({ c }: { c: PrContent }) {
  return (
    <ActionForm action={saveMetrics} submitLabel="حفظ أرقام التفاعل" resetOnSuccess={false}>
      <input type="hidden" name="id" value={c.id} />
      <FieldGrid>
        <Field label="رابط المنشور" wide><input name="url" dir="ltr" defaultValue={c.url ?? ""} className="input" /></Field>
        <Field label="المشاهدات"><input name="views" inputMode="numeric" defaultValue={c.views ?? ""} className="input" /></Field>
        <Field label="الإعجابات"><input name="likes" inputMode="numeric" defaultValue={c.likes ?? ""} className="input" /></Field>
        <Field label="المشاركات"><input name="shares" inputMode="numeric" defaultValue={c.shares ?? ""} className="input" /></Field>
        <Field label="التعليقات"><input name="comments" inputMode="numeric" defaultValue={c.comments ?? ""} className="input" /></Field>
      </FieldGrid>
    </ActionForm>
  );
}
