"use client";

// اختيار عدة موظفين: بحث بالاسم + تحديد إدارة كاملة بضغطة
import { useEffect, useMemo, useRef, useState } from "react";

type Emp = { id: string; fullName: string; orgDepartment: string | null };
const norm = (s: string) => s.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").toLowerCase();

export default function EmployeeMultiPicker({ employees, name = "employeeIds" }: { employees: Emp[]; name?: string }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const wrap = useRef<HTMLDivElement>(null);
  // بعد الحفظ الناجح يُفرَّغ الفورم ← نلغي التحديد
  useEffect(() => {
    const form = wrap.current?.closest("form");
    if (!form) return;
    const onReset = () => { setPicked(new Set()); setQ(""); };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, []);
  const groups = useMemo(() => {
    const m = new Map<string, Emp[]>();
    for (const e of employees) {
      if (q && !norm(e.fullName).includes(norm(q))) continue;
      const k = e.orgDepartment || "بدون إدارة";
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    return [...m.entries()];
  }, [employees, q]);
  const toggle = (ids: string[], on: boolean) => setPicked((p) => {
    const n = new Set(p);
    for (const id of ids) { if (on) n.add(id); else n.delete(id); }
    return n;
  });

  if (!employees.length) return <p className="text-sm text-neutral-500">لا يوجد موظفون متاحون للتسجيل</p>;
  return (
    <div ref={wrap} className="space-y-2">
      {[...picked].map((id) => <input key={id} type="hidden" name={name} value={id} />)}
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث باسم الموظف" className="input max-w-xs" aria-label="بحث عن موظف" />
        <span className="text-sm text-neutral-600" aria-live="polite">المختارون: <b>{picked.size}</b></span>
        {picked.size > 0 && <button type="button" onClick={() => setPicked(new Set())} className="text-xs text-rose-600 hover:underline">إلغاء التحديد</button>}
      </div>
      <div className="max-h-72 overflow-y-auto rounded-xl border border-neutral-200 divide-y divide-neutral-100">
        {groups.length === 0 && <p className="p-3 text-sm text-neutral-500">لا توجد نتائج</p>}
        {groups.map(([dept, list]) => {
          const all = list.every((e) => picked.has(e.id));
          return (
            <div key={dept} className="p-2">
              <label className="flex items-center gap-2 px-1 py-1 text-xs font-semibold text-neutral-500">
                <input type="checkbox" checked={all} onChange={(e) => toggle(list.map((x) => x.id), e.target.checked)} className="size-4 accent-brand-600" />
                {dept} ({list.length})
              </label>
              <div className="grid gap-x-3 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((e) => (
                  <label key={e.id} className="flex items-center gap-2 rounded-lg px-1 py-1.5 text-sm hover:bg-neutral-50">
                    <input type="checkbox" checked={picked.has(e.id)} onChange={(ev) => toggle([e.id], ev.target.checked)} className="size-4 accent-brand-600" />
                    {e.fullName}
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
