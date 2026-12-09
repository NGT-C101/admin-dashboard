"use client";

// قائمة اختيار متعدد مع بحث (للزملاء والعملاء)
import { useMemo, useState } from "react";

export default function CheckList({ name, items, placeholder = "بحث بالاسم", height = "max-h-56" }: {
  name: string; items: { id: string; name: string; sub?: string | null }[]; placeholder?: string; height?: string;
}) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const norm = (s: string) => s.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").toLowerCase();
  const shown = useMemo(() => (q ? items.filter((i) => norm(`${i.name} ${i.sub ?? ""}`).includes(norm(q))) : items), [q, items]);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className="input flex-1" aria-label={placeholder} />
        <span className="shrink-0 text-xs text-neutral-500">المختار: {picked.size}</span>
      </div>
      <ul className={`${height} overflow-y-auto rounded-xl ring-1 ring-neutral-200 divide-y divide-neutral-100`}>
        {items.map((i) => (
          <li key={i.id} className={shown.includes(i) ? "" : "hidden"}>
            <label className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-neutral-50">
              <input type="checkbox" name={name} value={i.id} className="size-4" checked={picked.has(i.id)}
                onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(i.id); else n.delete(i.id); return n; })} />
              <span>{i.name}</span>{i.sub && <span className="text-xs text-neutral-500">{i.sub}</span>}
            </label>
          </li>
        ))}
        {items.length === 0 && <li className="px-3 py-4 text-center text-sm text-neutral-500">لا توجد عناصر</li>}
      </ul>
    </div>
  );
}
