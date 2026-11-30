// حقول تحرير نص العقد (العنوان، الديباجة، البنود) — للقوالب ولعقد بعينه
import { Field } from "@/components/ui/Field";
import { type ContractContent, PLACEHOLDERS } from "@/lib/contract-doc";

export default function ContentFields({ content }: { content: ContractContent }) {
  return (
    <div className="space-y-4">
      <Field label="عنوان العقد"><input name="title" required defaultValue={content.title} className="input" /></Field>
      <Field label="الديباجة والأطراف والتمهيد"><textarea name="preamble" rows={10} defaultValue={content.preamble} className="input font-[inherit] leading-7" /></Field>
      <input type="hidden" name="count" value={content.clauses.length} />
      {content.clauses.map((c, i) => (
        <fieldset key={i} className="rounded-xl border border-neutral-200 p-3 space-y-2">
          <legend className="px-1 text-xs text-neutral-500">بند {i + 1}</legend>
          <input name={`ct_${i}`} defaultValue={c.title} aria-label={`عنوان البند ${i + 1}`} className="input font-semibold" />
          <textarea name={`cb_${i}`} rows={Math.min(14, Math.max(3, c.body.split("\n").length + 1))} defaultValue={c.body} aria-label={`نص البند ${i + 1}`} className="input leading-7" />
          <label className="flex items-center gap-2 text-xs text-red-700"><input type="checkbox" name={`cd_${i}`} className="size-4 accent-red-600" /> حذف هذا البند</label>
        </fieldset>
      ))}
      <fieldset className="rounded-xl border border-dashed border-neutral-300 p-3 space-y-2">
        <legend className="px-1 text-xs text-neutral-500">إضافة بند جديد (اختياري)</legend>
        <input name="ct_new" placeholder="مثال: البند الثامن: السرية" aria-label="عنوان البند الجديد" className="input" />
        <textarea name="cb_new" rows={3} aria-label="نص البند الجديد" className="input" />
      </fieldset>
      <details className="rounded-xl bg-neutral-50 p-3 text-xs text-neutral-600">
        <summary className="cursor-pointer font-semibold">طريقة الكتابة والخانات المتاحة</summary>
        <p className="mt-2">سطر يبدأ بـ «- » يظهر كنقطة، و«## » عنوان فرعي، و«! » سطر بارز. الخانات بين قوسين مزدوجين تُملأ تلقائياً:</p>
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">{PLACEHOLDERS.map(([k, l]) => <li key={k}><code dir="rtl" className="rounded bg-white px-1">{`{{${k}}}`}</code> {l}</li>)}</ul>
      </details>
    </div>
  );
}
