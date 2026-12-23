"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { inlineUpdateTx } from "@/app/(dashboard)/requests/actions";

// نقرتين على عنوان المعاملة في الجدول = تعديل مباشر (Enter للحفظ، Esc للإلغاء)
export default function InlineTitle({ id, value, children }: { id: string; value: string; children: React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const ref = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const save = () => {
    const v = ref.current?.value ?? "";
    if (v.trim() === value) { setEditing(false); return; }
    start(async () => {
      const r = await inlineUpdateTx(id, "title", v);
      if (r.ok) { setEditing(false); setErr(""); router.refresh(); } else setErr(r.error ?? "تعذّر الحفظ");
    });
  };
  if (!editing) return (
    <span className="ie-cell" onDoubleClick={(e) => { e.preventDefault(); setEditing(true); setTimeout(() => ref.current?.select(), 0); }} title="نقرتان للتعديل السريع">
      {children}
    </span>
  );
  return (
    <span className="ie-edit">
      <input ref={ref} defaultValue={value} disabled={pending} aria-label="عنوان المعاملة" className="input !py-1 !min-h-0 text-sm"
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } else if (e.key === "Escape") { setEditing(false); setErr(""); } }}
        onBlur={() => { if (!pending) save(); }} autoFocus />
      {err ? <span className="text-xs text-red-600">{err}</span> : <span className="text-[11px] text-neutral-500">{pending ? "جارٍ الحفظ…" : "Enter للحفظ · Esc للإلغاء"}</span>}
    </span>
  );
}
