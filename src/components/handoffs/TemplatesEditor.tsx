"use client";

// طلبات داخلية تُنشأ تلقائياً مع كل معاملة للخدمة: القسم ← الإدارة + المطلوب + المهلة
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { HandoffTemplate } from "@/lib/handoff-labels";

type Sec = { id: string; name: string; units: { id: string; name: string }[] };

export default function TemplatesEditor({ initial, sections, disabled, service }: { initial: HandoffTemplate[]; sections: Sec[]; disabled: boolean; service: string }) {
  const [rows, setRows] = useState(() => initial.map((t) => ({ ...t, key: Math.random() })));
  const set = (key: number, patch: Partial<HandoffTemplate>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const value = JSON.stringify(rows.filter((r) => r.sectionId && r.task.trim()).map((r) => ({ sectionId: r.sectionId, unitId: r.unitId ?? null, task: r.task, days: r.days ?? null })));
  return (
    <div className="space-y-2">
      <input type="hidden" name="handoffTemplates" value={value} />
      {rows.length === 0 && <div className="text-xs text-neutral-500">لا طلبات تلقائية. مثال: «الحسابات: إصدار فاتورة المقدّم» مع كل معاملة {service}.</div>}
      {rows.map((r, i) => {
        const sec = sections.find((s) => s.id === r.sectionId);
        return (
          <div key={r.key} className="grid gap-2 rounded-lg bg-neutral-50 p-2 sm:grid-cols-[10rem_10rem_minmax(0,1fr)_5rem_2.5rem] sm:items-center">
            <select value={r.sectionId} disabled={disabled} onChange={(e) => set(r.key, { sectionId: e.target.value, unitId: null })} className="input" aria-label={`قسم الطلب ${i + 1}`}>
              <option value="">القسم</option>
              {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select value={r.unitId ?? ""} disabled={disabled || !sec?.units.length} onChange={(e) => set(r.key, { unitId: e.target.value || null })} className="input" aria-label={`إدارة الطلب ${i + 1}`}>
              <option value="">القسم كله</option>
              {sec?.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <input value={r.task} disabled={disabled} maxLength={500} onChange={(e) => set(r.key, { task: e.target.value })} placeholder="المطلوب" className="input" aria-label={`المطلوب في الطلب ${i + 1}`} />
            <input value={r.days ?? ""} disabled={disabled} type="number" min={1} max={60} onChange={(e) => set(r.key, { days: e.target.value ? Number(e.target.value) : null })} placeholder="أيام" className="input" aria-label={`مهلة الطلب ${i + 1} بأيام العمل`} />
            {!disabled && <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={`حذف الطلب ${i + 1}`} className="rounded-lg p-2 text-rose-700 hover:bg-rose-50"><Trash2 size={16} /></button>}
          </div>
        );
      })}
      {!disabled && <button type="button" onClick={() => setRows((rs) => [...rs, { key: Math.random(), sectionId: "", unitId: null, task: "", days: null }])} className="btn-secondary !px-3 !py-1.5 !text-xs"><Plus size={14} /> طلب تلقائي</button>}
    </div>
  );
}
