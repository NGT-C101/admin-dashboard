"use client";

// محرر مسار الخدمة: خطوات بعنوان ووصف ومدة، مع الترتيب والحذف، يُرسل كـ JSON في حقل path
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useState } from "react";
import type { PathItem } from "@/lib/tx-path";

export default function PathEditor({ initial, disabled, service }: { initial: PathItem[]; disabled: boolean; service: string }) {
  const [rows, setRows] = useState<PathItem[]>(initial);
  const set = (i: number, p: Partial<PathItem>) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const move = (i: number, d: -1 | 1) => setRows((r) => { const n = [...r]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
  const total = rows.reduce((a, x) => a + (x.days ?? 0), 0);
  return (
    <div className="space-y-2">
      <input type="hidden" name="path" value={JSON.stringify(rows.filter((x) => x.t.trim()))} />
      {rows.length === 0 && <p className="text-xs text-neutral-500">لا توجد خطوات بعد.</p>}
      <ol className="space-y-2">
        {rows.map((x, i) => (
          <li key={i} className="flex gap-2 rounded-xl border border-neutral-200 p-2">
            <span className="nx-num mt-2 grid size-6 shrink-0 place-items-center rounded-full bg-[var(--id-gold)]/20 text-xs font-bold">{i + 1}</span>
            <div className="grid min-w-0 flex-1 gap-1.5 sm:grid-cols-[minmax(0,1fr)_5.5rem]">
              <input value={x.t} onChange={(e) => set(i, { t: e.target.value })} maxLength={200} disabled={disabled} placeholder="عنوان الخطوة" className="input !py-1.5 text-sm" aria-label={`عنوان الخطوة ${i + 1} لخدمة ${service}`} />
              <input value={x.days ?? ""} onChange={(e) => set(i, { days: e.target.value ? Math.max(1, Math.min(365, Number(e.target.value) || 1)) : undefined })} type="number" min={1} max={365} disabled={disabled} placeholder="أيام" className="input !py-1.5 text-sm" aria-label={`مدة الخطوة ${i + 1} بالأيام`} />
              <input value={x.d ?? ""} onChange={(e) => set(i, { d: e.target.value })} maxLength={300} disabled={disabled} placeholder="الوصف (اختياري)" className="input !py-1.5 text-xs sm:col-span-2" aria-label={`وصف الخطوة ${i + 1}`} />
            </div>
            {!disabled && (
              <div className="flex shrink-0 flex-col gap-1">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded p-0.5 text-neutral-500 disabled:opacity-30" aria-label={`نقل الخطوة ${i + 1} لأعلى`}><ArrowUp size={14} /></button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} className="rounded p-0.5 text-neutral-500 disabled:opacity-30" aria-label={`نقل الخطوة ${i + 1} لأسفل`}><ArrowDown size={14} /></button>
                <button type="button" onClick={() => setRows((r) => r.filter((_, k) => k !== i))} className="rounded p-0.5 text-neutral-400 hover:text-rose-600" aria-label={`حذف الخطوة ${i + 1}`}><X size={14} /></button>
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        {!disabled && rows.length < 30 && (
          <button type="button" onClick={() => setRows((r) => [...r, { t: "" }])} className="btn-secondary !px-2.5 !py-1 !text-xs"><Plus size={13} /> خطوة</button>
        )}
        {total > 0 && <span className="text-xs text-neutral-500">مجموع مدد الخطوات: <span className="nx-num">{total}</span> يوماً</span>}
      </div>
    </div>
  );
}
