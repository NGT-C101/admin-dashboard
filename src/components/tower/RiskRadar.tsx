// رادار التعثر: كل محور = نسبة المعاملات الجارية المتأثرة بسبب من أسباب خطر التأخير
type Axis = { key: string; label: string; n: number; pct: number };

export default function RiskRadar({ axes, open }: { axes: Axis[]; open: number }) {
  const W = 480, H = 360, cx = W / 2, cy = 178, R = 118;
  const n = axes.length;
  const max = Math.max(25, ...axes.map((a) => a.pct)); // تكبير المقياس حين تكون النسب صغيرة
  const scale = max <= 25 ? 25 : max <= 50 ? 50 : 100;
  const pt = (i: number, r: number) => {
    const a = -Math.PI / 2 - (i * 2 * Math.PI) / n;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
  };
  const ring = (f: number) => axes.map((_, i) => pt(i, R * f).join(",")).join(" ");
  const shape = axes.map((a, i) => pt(i, Math.max(3, (R * a.pct) / scale)).join(",")).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto w-full max-w-[480px]" style={{ direction: "ltr" }} role="img"
      aria-label={`رادار التعثر من ${open} معاملة جارية: ${axes.map((a) => `${a.label} ${a.pct}%`).join("، ")}`}>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={ring(f)} fill="none" stroke="var(--nx-line)" strokeWidth={f === 1 ? 1.4 : 1} strokeDasharray={f === 1 ? undefined : "3 4"} />
      ))}
      <text x={cx + 5} y={cy - R * 0.5 - 3} fontSize="10" fill="var(--nx-faint)" className="nx-num">{Math.round(scale / 2)}%</text>
      {axes.map((_, i) => { const [x, y] = pt(i, R); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="var(--nx-line)" />; })}
      <polygon className="fx-pop" points={shape} fill="rgba(231,102,36,.22)" stroke="#e76624" strokeWidth="2" strokeLinejoin="round" />
      {axes.map((a, i) => {
        const [x, y] = pt(i, Math.max(3, (R * a.pct) / scale));
        return <circle key={a.key} className="fx-dot" cx={x} cy={y} r="4.5" fill="#e76624" stroke="var(--nx-card)" strokeWidth="2"><title>{`${a.label}: ${a.n} معاملة (${a.pct}%)`}</title></circle>;
      })}
      {axes.map((a, i) => {
        const [x, y] = pt(i, R + 26);
        const anchor = Math.abs(x - cx) < 8 ? "middle" : x > cx ? "start" : "end";
        return (
          <g key={a.key}>
            <text x={x} y={y - 2} textAnchor={anchor} fontSize="12.5" fontWeight="700" fill="var(--nx-fg)">{a.label}</text>
            <text x={x} y={y + 14} textAnchor={anchor} fontSize="12" fill="var(--nx-muted)" className="nx-num">{a.n} · {a.pct}%</text>
          </g>
        );
      })}
    </svg>
  );
}
