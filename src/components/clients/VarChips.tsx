"use client";

// أزرار إدراج متغيرات القالب في موضع المؤشر داخل حقل نص الرسالة
import { TEMPLATE_VARS } from "@/lib/client-service-labels";

export default function VarChips({ target = "body" }: { target?: string }) {
  function insert(e: React.MouseEvent<HTMLButtonElement>, key: string) {
    const ta = e.currentTarget.closest("form")?.querySelector<HTMLTextAreaElement>(`textarea[name="${target}"]`);
    if (!ta) return;
    const v = `{{${key}}}`, s = ta.selectionStart ?? ta.value.length, en = ta.selectionEnd ?? s;
    ta.value = ta.value.slice(0, s) + v + ta.value.slice(en);
    ta.focus();
    ta.setSelectionRange(s + v.length, s + v.length);
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {TEMPLATE_VARS.map((x) => (
        <button key={x.key} type="button" title={x.hint} onClick={(e) => insert(e, x.key)}
          className="rounded-full border border-neutral-200 px-2 py-0.5 text-xs text-neutral-600 hover:bg-neutral-100">
          {`{{${x.key}}}`}
        </button>
      ))}
    </div>
  );
}
