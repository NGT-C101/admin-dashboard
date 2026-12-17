"use client";

// خانة في جدول الورديات: اختيار الوردية يُحفظ فوراً
import { useState, useTransition } from "react";
import { setCell } from "@/app/(dashboard)/attendance/shift-actions";

type Opt = { id: string; code: string; name: string; cls: string };

export default function ShiftCell({ employeeId, day, value, options, restCls, label }: {
  employeeId: string; day: string; value: string; options: Opt[]; restCls: string; label: string;
}) {
  const [v, setV] = useState(value);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const cur = options.find((o) => o.id === v);
  const cls = v === "REST" ? restCls : cur ? cur.cls : "bg-transparent text-neutral-400 ring-neutral-200";
  return (
    <div className="relative">
      <select
        aria-label={label}
        value={v}
        disabled={pending}
        onChange={(ev) => {
          const prev = v, next = ev.target.value;
          setV(next); setErr(null);
          start(async () => {
            const r = await setCell(employeeId, day, next);
            if (r.error) { setV(prev); setErr(r.error); }
          });
        }}
        className={`w-full cursor-pointer appearance-none rounded-lg px-1 py-1.5 text-center text-xs font-semibold ring-1 transition ${cls} ${pending ? "opacity-60" : ""}`}
        title={err ?? (cur ? cur.name : v === "REST" ? "راحة" : "الدوام العام")}
      >
        <option value="">—</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}
        <option value="REST">راحة</option>
      </select>
      {err && <span role="alert" className="absolute inset-x-0 top-full z-10 mt-0.5 rounded bg-rose-600 px-1 text-[10px] text-white">{err}</span>}
    </div>
  );
}
