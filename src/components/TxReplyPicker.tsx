"use client";

// قائمة «ردود جاهزة» في نموذج التعليق: تملأ النص بالمتغيرات وتجعله تعليقاً خارجياً للعميل
import Link from "next/link";
import { useRef } from "react";
import { countReplyUse } from "@/app/(dashboard)/requests/finance-actions";
import { fillVars } from "@/lib/tx-labels";

export default function TxReplyPicker({ replies, vars }: { replies: { id: string; title: string; body: string }[]; vars: Record<string, string> }) {
  const ref = useRef<HTMLSelectElement>(null);
  const pick = (id: string) => {
    const r = replies.find((x) => x.id === id);
    const form = ref.current?.closest("form");
    if (!r || !form) return;
    const area = form.querySelector<HTMLTextAreaElement>('textarea[name="note"]');
    if (area) { area.value = fillVars(r.body, vars); area.focus(); }
    const ext = form.querySelector<HTMLInputElement>('input[name="external"]');
    if (ext) ext.checked = true;
    if (ref.current) ref.current.value = "";
    countReplyUse(r.id).catch(() => {});
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select ref={ref} defaultValue="" onChange={(e) => pick(e.target.value)} className="input w-auto max-w-full" aria-label="ردود جاهزة">
        <option value="">ردود جاهزة للعميل…</option>
        {replies.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
      </select>
      <Link href="/requests/replies" className="text-xs text-neutral-500 hover:underline">إدارة الردود</Link>
    </div>
  );
}
