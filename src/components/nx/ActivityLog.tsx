"use client";

// سجل النشاط: بحث فوري + فلاتر حسب النوع (للملفات في التصميم الجديد)
import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";

export type ActivityItem = { id: string; kind: string; title: string; sub?: string; date: string; dateText: string; href?: string; tone?: "ok" | "bad" | "gold" | "muted" };
const norm = (s: string) => s.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").toLowerCase();
const TONE: Record<string, string> = { ok: "var(--nx-ok)", bad: "var(--nx-bad)", gold: "var(--nx-gold)", muted: "var(--nx-faint)" };

export default function ActivityLog({ items, kinds, placeholder, empty = "لا يوجد نشاط مسجّل", limit = 40, wide }: { items: ActivityItem[]; kinds: string[]; placeholder: string; empty?: string; limit?: number; wide?: boolean }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<string | null>(null);
  const list = useMemo(() => items.filter((i) => (!kind || i.kind === kind) && (!q || norm(`${i.title} ${i.sub ?? ""} ${i.kind}`).includes(norm(q)))), [items, q, kind]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="nx-search">
          <Search size={15} className="text-[var(--nx-faint)]" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label="بحث في السجل" />
        </label>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => setKind(null)} className={`nx-chip ${kind === null ? "gold" : ""}`} aria-pressed={kind === null}>الكل</button>
          {kinds.map((k) => (
            <button key={k} type="button" onClick={() => setKind(kind === k ? null : k)} className={`nx-chip ${kind === k ? "gold" : ""}`} aria-pressed={kind === k}>
              {k} <span className="size-1.5 rounded-full bg-[var(--nx-coral)]" aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
      {list.length === 0 ? <p className="py-6 text-center text-sm text-[var(--nx-faint)]">{items.length ? "لا توجد نتائج" : empty}</p> : (
        <ul className={`grid grid-cols-1 gap-2 ${wide ? "" : "sm:grid-cols-2"}`}>
          {list.slice(0, limit).map((i) => {
            const body = (
              <>
                <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: TONE[i.tone ?? "muted"] }} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-[var(--nx-fg)]">{i.title}</span>
                  <span className="block truncate text-[11.5px] text-[var(--nx-faint)]">{i.kind}{i.sub ? ` · ${i.sub}` : ""}</span>
                </span>
                <span className="shrink-0 text-[11px] text-[var(--nx-faint)] nx-num">{i.dateText}</span>
              </>
            );
            const cls = "flex items-start gap-2.5 rounded-2xl border border-[var(--nx-line)] bg-[var(--nx-card-2)] px-3 py-2.5";
            return <li key={i.id} className="min-w-0">{i.href ? <Link href={i.href} className={`${cls} hover:border-[var(--nx-gold)]`}>{body}</Link> : <div className={cls}>{body}</div>}</li>;
          })}
        </ul>
      )}
    </div>
  );
}
