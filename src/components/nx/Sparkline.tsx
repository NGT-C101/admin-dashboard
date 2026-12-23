// خط اتجاه صغير تحت الرقم: يوضح حركة القيمة خلال الفترة المختارة (زخرفي — الرقم نفسه مكتوب فوقه)
export default function Sparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2 || values.every((v) => v === 0)) return null;
  const max = Math.max(...values), min = Math.min(0, ...values);
  const span = max - min || 1;
  const W = 120, H = 30, P = 3;
  const pts = values.map((v, i) => [P + (i / (values.length - 1)) * (W - 2 * P), H - P - ((v - min) / span) * (H - 2 * P)] as const);
  // منحنى ناعم بين النقاط
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], cx = (x0 + x1) / 2;
    d += ` C${cx.toFixed(1)},${y0.toFixed(1)} ${cx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  const up = values[values.length - 1] >= values[0];
  return (
    <svg className="nx-spark" data-up={up} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <path className="nx-spark-area" d={`${d} L${last[0].toFixed(1)},${H} L${pts[0][0].toFixed(1)},${H} Z`} />
      <path className="nx-spark-line" d={d} pathLength={1} />
      <circle className="nx-spark-dot" cx={last[0]} cy={last[1]} r={2.6} />
    </svg>
  );
}

/** توزيع قيم على فترات متساوية بين بداية الفترة ونهايتها */
export function bucket(items: { at: Date; v?: number }[], start: Date, end: Date, n = 12) {
  const out = Array(n).fill(0) as number[];
  const len = end.getTime() - start.getTime();
  for (const it of items) {
    const i = Math.floor(((it.at.getTime() - start.getTime()) / len) * n);
    if (i >= 0 && i < n) out[i] += it.v ?? 1;
  }
  return out;
}
