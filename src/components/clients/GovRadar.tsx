// الرادار الحكومي: خماسي بمحاور الامتثال، الشكل الذهبي = نسبة كل محور، والنقطة ملوّنة بأسوأ بند فيه
import { LEVEL_COLORS, type Level } from "@/lib/company-health";

type Axis = { key: string; label: string; score: number | null; level: Level };

export default function GovRadar({ axes }: { axes: Axis[] }) {
  const W = 460, H = 330, cx = W / 2, cy = 165, R = 112;
  const n = axes.length;
  const pt = (i: number, r: number) => {
    const a = -Math.PI / 2 - (i * 2 * Math.PI) / n; // يبدأ من الأعلى ويدور عكس عقارب الساعة (اتجاه القراءة العربية)
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
  };
  const ring = (f: number) => axes.map((_, i) => pt(i, R * f).join(",")).join(" ");
  const shape = axes.map((a, i) => pt(i, (R * Math.max(4, a.score ?? 0)) / 100).join(",")).join(" ");
  const summary = axes.map((a) => `${a.label}: ${a.score == null ? "غير مسجّل" : `${a.score}%`}`).join("، ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto w-full max-w-[460px]" style={{ direction: "ltr" }} role="img" aria-label={`الرادار الحكومي — ${summary}`}>
      <defs>
        <radialGradient id="radar-bg" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#c9a45c" stopOpacity=".10" />
          <stop offset="100%" stopColor="#c9a45c" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx={cx} cy={cy} r={R + 18} fill="url(#radar-bg)" />
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={ring(f)} fill={f === 1 ? "rgba(255,255,255,.025)" : "none"} stroke="rgba(201,164,92,.22)" strokeWidth={f === 1 ? 1.4 : 1} strokeDasharray={f === 1 ? undefined : "3 4"} />
      ))}
      {axes.map((_, i) => { const [x, y] = pt(i, R); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="rgba(201,164,92,.18)" />; })}
      <polygon className="fx-pop" points={shape} fill="rgba(201,164,92,.28)" stroke="#e7cf95" strokeWidth="2" strokeLinejoin="round" />
      {axes.map((a, i) => {
        const [x, y] = pt(i, (R * Math.max(4, a.score ?? 0)) / 100);
        return (
          <g key={a.key}>
            <circle cx={x} cy={y} r="9" fill={LEVEL_COLORS[a.level]} opacity=".22" />
            <circle cx={x} cy={y} r="5" fill={LEVEL_COLORS[a.level]} stroke="#0f1c2b" strokeWidth="1.5" />
          </g>
        );
      })}
      {axes.map((a, i) => {
        const [x, y] = pt(i, R + 30);
        const anchor = Math.abs(x - cx) < 8 ? "middle" : x > cx ? "start" : "end";
        return (
          <g key={a.key} fontFamily="inherit">
            <text x={x} y={y - 3} textAnchor={anchor} fontSize="14" fontWeight="700" fill="#e6edf3">{a.label}</text>
            <text x={x} y={y + 15} textAnchor={anchor} fontSize="13.5" fontWeight="700" fill={LEVEL_COLORS[a.level]} className="nx-num">{a.score == null ? "—" : `${a.score}%`}</text>
          </g>
        );
      })}
    </svg>
  );
}
