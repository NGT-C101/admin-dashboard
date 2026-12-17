"use client";

// مخطط توقع الإيرادات: أعمدة مكدّسة بالمكونات لـ12 شهراً، يسبقها الفعلي لستة أشهر، مع علامة المستهدف وتلميح عند المرور
import { useState } from "react";
import { PART_COLORS, PART_LABELS, PART_ORDER, type PartKey } from "@/lib/forecast";

export type ChartCol = { m: string; label: string; past: boolean; parts: Record<PartKey, number>; total: number; low?: number; high?: number; target: number | null };

const fmt = (v: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.round(v));
const short = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${Math.round(v / 1e3)}K` : fmt(v));

export default function ForecastChart({ cols }: { cols: ChartCol[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...cols.map((c) => Math.max(c.high ?? c.total, c.target ?? 0)));
  const ticks = [0, 0.5, 1].map((f) => f * max);
  const used = PART_ORDER.filter((k) => cols.some((c) => c.parts[k] > 0));
  const h = cols[hover ?? -1];

  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-600" aria-label="مفتاح المخطط">
        {used.map((k) => (
          <li key={k} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: PART_COLORS[k] }} />{PART_LABELS[k]}</li>
        ))}
        <li className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-neutral-800" />المستهدف</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-px bg-neutral-400" />النطاق (متحفظ – متفائل)</li>
      </ul>
      <div className="relative overflow-hidden" onMouseLeave={() => setHover(null)}>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-56">
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0" style={{ bottom: `${(t / max) * 100}%` }}>
              <span className="absolute start-0 -top-2 w-7 text-[10px] tabular-nums text-neutral-400">{short(t)}</span>
              <span className="absolute end-0 start-8 border-t border-neutral-100" />
            </div>
          ))}
        </div>
        <div className="ms-8 flex h-56 items-end gap-0.5 sm:gap-1.5" role="img" aria-label="الإيراد الفعلي والمتوقع لكل شهر — التفاصيل في الجدول أدناه">
          {cols.map((c, i) => (
            <div key={c.m} className="relative flex h-full min-w-0 flex-1 cursor-default items-end justify-center" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0}>
              {/* النطاق */}
              {c.low !== undefined && c.high !== undefined && c.high > c.low && (
                <span className="absolute w-px bg-neutral-400" style={{ bottom: `${(c.low / max) * 100}%`, height: `${((c.high - c.low) / max) * 100}%` }} />
              )}
              <div className={`flex w-full max-w-7 flex-col-reverse gap-[2px] ${hover === i ? "opacity-100" : hover === null ? "" : "opacity-60"}`} style={{ height: `${(c.total / max) * 100}%` }}>
                {PART_ORDER.filter((k) => c.parts[k] > 0).map((k, j, arr) => (
                  <span key={k} className={`block w-full ${j === arr.length - 1 ? "rounded-t" : ""}`} style={{ background: PART_COLORS[k], height: `${(c.parts[k] / Math.max(c.total, 1)) * 100}%`, minHeight: 2 }} />
                ))}
              </div>
              {c.target ? <span className="absolute -inset-x-0.5 h-0.5 bg-neutral-800" style={{ bottom: `${(c.target / max) * 100}%` }} /> : null}
            </div>
          ))}
        </div>
        <div className="ms-8 mt-1 flex gap-0.5 sm:gap-1.5">
          {cols.map((c, i) => (
            <div key={c.m} className={`min-w-0 flex-1 overflow-hidden text-center text-[9px] leading-tight sm:text-[10px] ${c.past ? "text-neutral-400" : "text-neutral-600"} ${i === cols.findIndex((x) => !x.past) ? "font-bold text-neutral-900" : ""}`}>{c.label}</div>
          ))}
        </div>
        {h && (
          <div className="pointer-events-none absolute top-0 z-10 w-56 rounded-lg bg-white p-3 text-xs shadow-lg ring-1 ring-neutral-200" style={hover! < cols.length / 2 ? { insetInlineStart: `calc(${((hover! + 1) / cols.length) * 100}% + 1rem)` } : { insetInlineEnd: `calc(${((cols.length - hover!) / cols.length) * 100}% + 0.5rem)` }}>
            <div className="mb-1 font-bold text-neutral-900">{h.label} {h.past ? "— فعلي" : ""}</div>
            {PART_ORDER.filter((k) => h.parts[k] > 0).map((k) => (
              <div key={k} className="flex items-center justify-between gap-2 text-neutral-700">
                <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: PART_COLORS[k] }} />{PART_LABELS[k]}</span><span className="tabular-nums">{fmt(h.parts[k])}</span>
              </div>
            ))}
            <div className="mt-1 flex justify-between border-t border-neutral-100 pt-1 font-bold text-neutral-900"><span>{h.past ? "الإجمالي" : "الأساسي"}</span><span className="tabular-nums">{fmt(h.total)}</span></div>
            {h.low !== undefined && <div className="flex justify-between text-neutral-500"><span>النطاق</span><span className="tabular-nums">{fmt(h.low)} – {fmt(h.high!)}</span></div>}
            {h.target ? <div className="flex justify-between text-neutral-500"><span>المستهدف</span><span className="tabular-nums">{fmt(h.target)}</span></div> : null}
          </div>
        )}
      </div>
    </div>
  );
}
