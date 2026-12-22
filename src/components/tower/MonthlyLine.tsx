// معدل الإنجاز في الموعد شهرياً: خط واحد ومساحة، الزمن من اليمين لليسار، وتلميح لكل شهر وجدول بديل
type Pt = { key: string; label: string; done: number; onTime: number; pct: number | null };

export default function MonthlyLine({ months }: { months: Pt[] }) {
  const W = 380, H = 250, L = 18, Rr = 48, T = 30, B = 34;
  const n = months.length;
  const x = (i: number) => W - Rr - (i * (W - Rr - L)) / Math.max(1, n - 1); // الأحدث على اليسار
  const y = (v: number) => T + ((100 - v) / 100) * (H - T - B);
  const pts = months.map((m, i) => (m.pct == null ? null : { ...m, cx: x(i), cy: y(m.pct) }));
  const segs: string[] = [];
  let cur: string[] = [];
  for (const p of pts) {
    if (p) cur.push(`${p.cx},${p.cy}`);
    else if (cur.length) { segs.push(cur.join(" ")); cur = []; }
  }
  if (cur.length) segs.push(cur.join(" "));
  const valid = pts.filter((p): p is NonNullable<typeof p> => !!p);
  const last = valid[valid.length - 1];
  const area = valid.length > 1 ? `M${valid[0].cx},${H - B} ${valid.map((p) => `L${p.cx},${p.cy}`).join(" ")} L${last.cx},${H - B} Z` : "";

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ direction: "ltr" }} role="img"
        aria-label={`الإنجاز في الموعد: ${months.map((m) => `${m.label} ${m.pct == null ? "لا منجزات" : `${m.pct}%`}`).join("، ")}`}>
        <defs>
          <linearGradient id="ml-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#e9c46a" stopOpacity=".28" />
            <stop offset="100%" stopColor="#e9c46a" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 20, 40, 60, 80, 100].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - Rr} y1={y(v)} y2={y(v)} stroke="var(--nx-line)" strokeDasharray={v ? "3 5" : undefined} />
            <text x={W - Rr + 8} y={y(v) + 4} fontSize="12" fill="var(--nx-faint)" className="nx-num">{v}%</text>
          </g>
        ))}
        {area && <path d={area} className="fx-fade" fill="url(#ml-fill)" />}
        {segs.map((s) => <polyline key={s} points={s} pathLength={1} className="fx-line" fill="none" stroke="#e9c46a" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />)}
        {months.map((m, i) => (
          <text key={m.key} x={x(i)} y={H - 10} textAnchor="middle" fontSize="13" fill="var(--nx-muted)">{m.label}</text>
        ))}
        {valid.map((p) => (
          <g key={p.key}>
            <circle className="fx-dot" cx={p.cx} cy={p.cy} r="5" fill="#e9c46a" stroke="var(--nx-card)" strokeWidth="2" />
            <text x={p.cx} y={p.cy - 11} textAnchor="middle" fontSize="13.5" fontWeight="700" fill="var(--nx-fg)" className="nx-num">{p.pct}%</text>
            <rect x={p.cx - 22} y={T - 10} width="44" height={H - T - B + 10} fill="transparent">
              <title>{`${p.label}: ${p.onTime} من ${p.done} في موعدها (${p.pct}%)`}</title>
            </rect>
          </g>
        ))}
      </svg>
      <details className="mt-1 text-xs">
        <summary className="cursor-pointer text-[var(--nx-muted)]">عرض كجدول</summary>
        <table className="nx-table mt-2">
          <thead><tr><th>الشهر</th><th>المنجزة</th><th>في موعدها</th><th>النسبة</th></tr></thead>
          <tbody>{months.map((m) => <tr key={m.key}><td>{m.label}</td><td className="nx-num">{m.done}</td><td className="nx-num">{m.onTime}</td><td className="nx-num">{m.pct == null ? "—" : `${m.pct}%`}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}
