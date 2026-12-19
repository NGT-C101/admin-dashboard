"use client";
// بوابة العميل: اختيار الخدمة مع عرض المستندات المطلوبة عادةً لها فور الاختيار
import { useState } from "react";
import { FileCheck2 } from "lucide-react";

type Svc = { id: string; name: string; docs: string[] };

export default function ServicePicker({ groups, label, otherLabel, hint, defaultValue, className }: {
  groups: [string, Svc[]][]; label: string; otherLabel: string; hint: string; defaultValue: string; className: string;
}) {
  const [id, setId] = useState(defaultValue);
  const docs = groups.flatMap(([, l]) => l).find((s) => s.id === id)?.docs ?? [];
  return (
    <div className="space-y-2">
      <label className="block space-y-1 text-sm"><span>{label}</span>
        <select name="serviceTypeId" value={id} onChange={(e) => setId(e.target.value)} className={className}>
          <option value="">{otherLabel}</option>
          {groups.map(([g, list]) => <optgroup key={g} label={g}>{list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}
        </select>
      </label>
      {docs.length > 0 && (
        <div className="rounded-xl bg-sky-50 p-3 text-xs text-sky-900 ring-1 ring-sky-200" aria-live="polite">
          <p className="flex items-center gap-1.5 font-semibold"><FileCheck2 size={14} aria-hidden="true" /> {hint}</p>
          <ul className="mt-1 list-inside list-disc space-y-0.5">{docs.map((d) => <li key={d}>{d}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
