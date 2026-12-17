// قاعدة المعرفة: نموذج المقال وعرض المحتوى المنسّق
import type { KbArticle, KbCategory } from "@prisma/client";
import { Info } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import { Field, FieldGrid } from "@/components/ui/Field";
import { createArticle, updateArticle } from "@/app/(dashboard)/kb/actions";
import { REVIEW_LABELS, REVIEW_OPTIONS, parseBody, type Block } from "@/lib/kb";

export function ArticleForm({ a, categories, departments, editor }: { a?: KbArticle; categories: Pick<KbCategory, "id" | "name">[]; departments: string[]; editor: boolean }) {
  const published = a?.status === "PUBLISHED" || a?.status === "ARCHIVED";
  return (
    <ActionForm action={a ? updateArticle : createArticle} submitLabel={a ? "حفظ" : "حفظ المقال"} resetOnSuccess={false}>
      {a && <input type="hidden" name="id" value={a.id} />}
      <FieldGrid>
        <Field label="العنوان *" wide><input name="title" required maxLength={160} defaultValue={a?.title} className="input" placeholder="مثال: خطوات تجديد إقامة عامل" /></Field>
        <Field label="ملخص في سطر" wide><input name="summary" maxLength={300} defaultValue={a?.summary ?? ""} className="input" placeholder="يظهر في القائمة ونتائج البحث" /></Field>
        <Field label="التصنيف">
          <select name="categoryId" defaultValue={a?.categoryId ?? ""} className="input">
            <option value="">بلا تصنيف</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="الوسوم (افصل بفاصلة)"><input name="tags" maxLength={400} defaultValue={a?.tags.join("، ")} className="input" placeholder="إقامات، مقيم، جوازات" /></Field>
        <Field label="المحتوى *" wide>
          <textarea name="body" required rows={16} maxLength={30000} defaultValue={a?.body} className="input font-[inherit] leading-7" />
          <span className="mt-1 block text-xs text-neutral-500">
            التنسيق: «## » عنوان، «### » عنوان فرعي، «- » نقطة، «1. » خطوة مرقمة، {"«> »"} تنبيه مهم، وسطر فارغ لفقرة جديدة. الروابط تُفعَّل تلقائياً.
          </span>
        </Field>
        <Field label="المراجعة الدورية">
          <select name="reviewEvery" defaultValue={String(a?.reviewEvery ?? 0)} className="input">
            {REVIEW_OPTIONS.map((m) => <option key={m} value={m}>{REVIEW_LABELS[m]}</option>)}
          </select>
        </Field>
        {published && <Field label="ملاحظة التعديل (تُحفظ مع النسخة السابقة)"><input name="note" maxLength={200} className="input" placeholder="مثال: تحديث الرسوم" /></Field>}
      </FieldGrid>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm text-neutral-600">يظهر لـ</legend>
        <p className="text-xs text-neutral-500">بدون اختيار = كل الموظفين. أو اختر إدارة أو أكثر:</p>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {departments.map((d) => (
            <label key={d} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="departments" value={d} defaultChecked={a?.departments.includes(d)} className="size-4 accent-brand-600" /> {d}
            </label>
          ))}
          {departments.length === 0 && <span className="text-xs text-neutral-400">لا توجد إدارات مسجلة في ملفات الموظفين.</span>}
        </div>
      </fieldset>

      {!published && (
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm text-neutral-600">بعد الحفظ</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name="intent" value="draft" defaultChecked={a?.status !== "IN_REVIEW"} className="size-4 accent-brand-600" /> مسودة (لا يراها غيري)</label>
            <label className="flex items-center gap-2"><input type="radio" name="intent" value="submit" defaultChecked={a?.status === "IN_REVIEW"} className="size-4 accent-brand-600" /> إرسال للمراجعة والنشر</label>
            {editor && <label className="flex items-center gap-2"><input type="radio" name="intent" value="publish" className="size-4 accent-brand-600" /> نشر الآن</label>}
          </div>
        </fieldset>
      )}
    </ActionForm>
  );
}

// النص مع تفعيل الروابط
function Inline({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return <>{parts.map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="link break-all" dir="ltr">{p}</a> : p))}</>;
}

export function ArticleBody({ body, blocks = parseBody(body) }: { body: string; blocks?: Block[] }) {
  return (
    <div className="space-y-4 text-[15px] leading-8 text-neutral-800">
      {blocks.map((b, i) => {
        switch (b.t) {
          case "h2": return <h2 key={i} id={`s${i}`} className="scroll-mt-24 pt-2 font-display text-lg font-bold text-navy-900"><Inline text={b.text} /></h2>;
          case "h3": return <h3 key={i} className="font-display text-base font-bold text-navy-800"><Inline text={b.text} /></h3>;
          case "note": return (
            <div key={i} className="flex gap-3 rounded-xl bg-amber-50 p-4 text-amber-900 ring-1 ring-amber-200">
              <Info size={18} className="mt-1.5 shrink-0" aria-hidden="true" />
              <p className="whitespace-pre-line"><Inline text={b.text} /></p>
            </div>
          );
          case "ul": return <ul key={i} className="list-disc space-y-1 ps-6">{b.items.map((t, j) => <li key={j}><Inline text={t} /></li>)}</ul>;
          case "ol": return <ol key={i} className="list-decimal space-y-1 ps-6">{b.items.map((t, j) => <li key={j}><Inline text={t} /></li>)}</ol>;
          default: return <p key={i} className="whitespace-pre-line"><Inline text={b.text} /></p>;
        }
      })}
    </div>
  );
}
