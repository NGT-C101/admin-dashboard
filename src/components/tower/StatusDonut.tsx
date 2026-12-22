// دائرة توزيع المعاملات حسب الحالة: مقاطع بفاصل 2px، والمفتاح بالأعداد والنسب (الهوية لا تعتمد على اللون وحده)
type Slice = { key: string; label: string; color: string; n: number };

export default function StatusDonut({ slices, total }: { slices: Slice[]; total: number }) {
  const R = 70, W = 22, C = 2 * Math.PI * R;
  let acc = 0;
  const pct = (n: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);
  return (
    <div className="flex flex-wrap items-center justify-center gap-6">
      <ul className="min-w-44 flex-1 space-y-2.5 text-sm">
        {slices.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <span className="size-3 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden="true" />
            <span className="flex-1">{s.label}</span>
            <span className="nx-num text-[var(--nx-muted)]">{s.n} <span className="text-xs">({pct(s.n)}%)</span></span>
          </li>
        ))}
      </ul>
      <svg viewBox="0 0 180 180" className="size-44 shrink-0 -rotate-90" role="img" aria-label={`توزيع ${total} معاملة: ${slices.map((s) => `${s.label} ${s.n}`).join("، ")}`}>
        <circle cx="90" cy="90" r={R} fill="none" stroke="var(--nx-line)" strokeWidth={W} />
        {total > 0 && slices.filter((s) => s.n).map((s) => {
          const len = (s.n / total) * C;
          const gap = slices.filter((x) => x.n).length > 1 ? Math.min(2, len / 2) : 0;
          const el = (
            <circle key={s.key} className="fx-ring" cx="90" cy="90" r={R} fill="none" stroke={s.color} strokeWidth={W}
              strokeDasharray={`${Math.max(0, len - gap)} ${C}`} strokeDashoffset={-acc}>
              <title>{`${s.label}: ${s.n} (${pct(s.n)}%)`}</title>
            </circle>
          );
          acc += len;
          return el;
        })}
        <g className="rotate-90" style={{ transformOrigin: "90px 90px" }}>
          <text x="90" y="88" textAnchor="middle" fontSize="30" fontWeight="700" fill="var(--nx-fg)" className="nx-num">{total}</text>
          <text x="90" y="112" textAnchor="middle" fontSize="13" fill="var(--nx-muted)">معاملة</text>
        </g>
      </svg>
    </div>
  );
}
