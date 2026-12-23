// رسوم التصميم الجديد (SVG من السيرفر بلا مكتبات) — حركة هادئة عند الظهور
import type { CSSProperties } from "react";

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });

// مسار منحنٍ ناعم يمر بالنقاط (Catmull-Rom ← Bezier)
function smooth(pts: [number, number][]) {
  if (pts.length < 2) return pts.length ? `M${pts[0][0]} ${pts[0][1]}` : "";
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)}, ${c2[0].toFixed(1)} ${c2[1].toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

// خط صغير بلا محاور
export function Spark({ values, color = "var(--nx-coral)", width = 120, height = 46, label }: { values: number[]; color?: string; width?: number; height?: number; label?: string }) {
  if (values.length < 2 || values.every((v) => v === 0)) return <div style={{ width, height }} aria-hidden="true" />;
  const max = Math.max(...values), min = Math.min(...values), span = max - min || 1;
  const pts = values.map((v, i) => [3 + (i * (width - 6)) / (values.length - 1), height - 4 - ((v - min) / span) * (height - 8)] as [number, number]);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} className="shrink-0">
      <path d={smooth(pts)} fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" className="nx-anim-draw" />
      <circle cx={pts.at(-1)![0]} cy={pts.at(-1)![1]} r={3} fill={color} />
    </svg>
  );
}

// حلقة نسبة مئوية
export function Ring({ pct, color = "var(--nx-coral)", size = 110, children }: { pct: number | null; color?: string; size?: number; children: React.ReactNode }) {
  const r = size / 2 - 9, full = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct ?? 0));
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--nx-teal-soft)" strokeWidth={9} />
        {pct !== null && p > 0 && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={9} strokeLinecap="round" strokeDasharray={full} strokeDashoffset={full * (1 - p / 100)}
            transform={`rotate(-90 ${size / 2} ${size / 2})`} className="nx-anim-ring" style={{ "--nx-full": full } as CSSProperties} />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center text-[11px] leading-tight text-[var(--nx-muted)]">{children}</div>
    </div>
  );
}

// عداد نصف دائري من 100
export function Gauge({ value, size = 200 }: { value: number | null; size?: number }) {
  const r = 82, len = Math.PI * r;
  const v = Math.max(0, Math.min(100, value ?? 0));
  return (
    <svg width={size} height={size * 0.58} viewBox="0 0 200 116" role="img" aria-label={value === null ? "لا تتوفر بيانات كافية" : `${Math.round(v)} من 100`}>
      <defs><linearGradient id="nx-gauge" x1="0" x2="1"><stop offset="0" stopColor="#2e6b66" /><stop offset="1" stopColor="#dd7357" /></linearGradient></defs>
      <path d="M18 104 A 82 82 0 0 1 182 104" fill="none" stroke="var(--nx-teal-soft)" strokeWidth={16} strokeLinecap="round" />
      {value !== null && v > 0 && (
        <path d="M18 104 A 82 82 0 0 1 182 104" fill="none" stroke="url(#nx-gauge)" strokeWidth={16} strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - v / 100)}
          className="nx-anim-ring" style={{ "--nx-full": len } as CSSProperties} />
      )}
      <text x={100} y={96} textAnchor="middle" direction="ltr" style={{ unicodeBidi: "bidi-override" }} fontSize={26} fontFamily="IBM Plex Sans Arabic, sans-serif" fill="var(--nx-fg)">{value === null ? "—" : `${Math.round(v)} / 100`}</text>
    </svg>
  );
}

// أعمدة رأسية بقيمها وتسمياتها (مثل: آخر 7 أيام، تقييمات الفترات، الجهات)
export function Bars({ items, height = 104, max: maxIn, showValues = true }: {
  items: { label: string; value: number; color?: string; display?: string }[]; height?: number; max?: number; showValues?: boolean;
}) {
  const max = maxIn ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="flex items-end gap-1.5 sm:gap-2.5" role="img" aria-label={items.map((i) => `${i.label}: ${i.display ?? fmt(i.value)}`).join("، ")}>
      {items.map((i, k) => (
        <div key={k} className="grid min-w-0 flex-1 gap-1.5 text-center text-[11px] text-[var(--nx-faint)]" style={{ gridTemplateRows: `auto ${height}px auto` }}>
          <span className="nx-num truncate text-[10.5px] text-[var(--nx-muted)]">{showValues ? i.display ?? fmt(i.value) : ""}</span>
          <span className="block self-end rounded-t-[10px] rounded-b-md nx-anim-grow"
            style={{ height: `${Math.max(i.value > 0 ? 4 : 2, (i.value / max) * 100)}%`, background: i.color ?? "linear-gradient(180deg, var(--nx-coral), color-mix(in srgb, var(--nx-coral) 45%, var(--nx-teal-2)))", animationDelay: `${k * 60}ms` }} />
          <span className="truncate">{i.label}</span>
        </div>
      ))}
    </div>
  );
}

// دوائر متداخلة (قمع): من الأكبر للأصغر
export function Funnel({ steps, size = 240 }: { steps: { label: string; value: number }[]; size?: number }) {
  const max = Math.max(1, steps[0]?.value ?? 1);
  const colors = ["var(--nx-teal)", "color-mix(in srgb, var(--nx-coral) 55%, var(--nx-teal))", "color-mix(in srgb, var(--nx-coral) 80%, var(--nx-teal))", "#e98f74"];
  const minD = 74;
  return (
    <div className="relative mx-auto" style={{ height: size, width: "100%", maxWidth: size }} role="img" aria-label={steps.map((s) => `${s.label} ${s.value}`).join("، ")}>
      {steps.map((s, i) => {
        const d = i === 0 ? size : Math.max(minD, Math.min(size - 50 * i, size * Math.sqrt(s.value / max)));
        return (
          <div key={s.label} className="absolute bottom-0 left-1/2 -translate-x-1/2 rounded-full flex justify-center text-white"
            style={{ width: d, height: d, maxWidth: "100%", background: colors[i] ?? colors[3], paddingTop: d <= minD + 4 ? 16 : 12 }}>
            <span className="text-center font-semibold leading-tight" style={{ fontFamily: "var(--font-display)", fontSize: d <= minD + 4 ? 13 : 15 }}>
              {fmt(s.value)}<small className="block text-[10.5px] font-medium opacity-85" style={{ fontFamily: "inherit" }}>{s.label}</small>
            </span>
          </div>
        );
      })}
    </div>
  );
}

// نقاط (مستهلك / متبقٍ)
export function Dots({ total, used, cols = 7 }: { total: number; used: number; cols?: number }) {
  const n = Math.min(Math.max(total, 0), 42);
  return (
    <div className="mt-2.5 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} className="aspect-square rounded-full" style={{ background: i < used ? "var(--nx-line)" : "var(--nx-coral)" }} />
      ))}
    </div>
  );
}

// منحنى بمحاور + نقطة متوقعة اختيارية (خط ذهبي متقطع)
export function LineChart({ points, forecast, height = 150, unit = "", id = "lc" }: { points: { label: string; value: number }[]; forecast?: { label: string; value: number }; height?: number; unit?: string; id?: string }) {
  const W = 300, H = height, L = 40, R = 10, T = 14, B = 24;
  const all = [...points, ...(forecast ? [forecast] : [])];
  if (all.length < 2) return <p className="py-8 text-center text-sm text-[var(--nx-faint)]">لا تتوفر بيانات كافية بعد</p>;
  const rawMax = Math.max(1, ...all.map((p) => p.value));
  const step = niceStep(rawMax / 3);
  const max = step * Math.ceil(rawMax / step);
  const x = (i: number) => L + (i * (W - L - R)) / (all.length - 1);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const pts = points.map((p, i) => [x(i), y(p.value)] as [number, number]);
  const ticks = [0, 1, 2, 3].map((k) => (max / 3) * k);
  const short = (v: number) => (v >= 1000 ? `${fmt(v / 1000)}K` : fmt(v));
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={all.map((p) => `${p.label}: ${fmt(p.value)}${unit}`).join("، ")}>
      <g stroke="var(--nx-line)">{ticks.map((t) => <line key={t} x1={L} x2={W - R} y1={y(t)} y2={y(t)} />)}</g>
      <g fill="var(--nx-faint)" fontSize={9.5} textAnchor="end">{ticks.map((t) => <text key={t} x={L - 6} y={y(t) + 3}>{short(t)}</text>)}</g>
      <defs><linearGradient id={`${id}-area`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--nx-coral)" stopOpacity="0.32" /><stop offset="1" stopColor="var(--nx-coral)" stopOpacity="0" /></linearGradient></defs>
      <path d={`${smooth(pts)} L${pts.at(-1)![0]} ${y(0)} L${pts[0][0]} ${y(0)} Z`} fill={`url(#${id}-area)`} className="v-area" />
      <path d={smooth(pts)} fill="none" stroke="var(--nx-coral)" strokeWidth={2.4} strokeLinecap="round" className="nx-anim-draw" />
      {forecast && <path d={`M${pts.at(-1)![0]} ${pts.at(-1)![1]} L${x(all.length - 1)} ${y(forecast.value)}`} fill="none" stroke="var(--nx-gold)" strokeWidth={2} strokeDasharray="5 5" />}
      <g fill="var(--nx-card-2)" strokeWidth={2.2}>
        {pts.map(([px, py], i) => <circle key={i} cx={px} cy={py} r={i === pts.length - 1 ? 4.5 : 3.2} stroke="var(--nx-coral)" />)}
        {forecast && <circle cx={x(all.length - 1)} cy={y(forecast.value)} r={4.5} stroke="var(--nx-gold)" />}
      </g>
      <g fill="var(--nx-faint)" fontSize={9.5} textAnchor="middle">{all.map((p, i) => <text key={i} x={x(i)} y={H - 6}>{p.label}</text>)}</g>
      {/* عند المرور: خط عمودي وقيمة النقطة */}
      {all.map((p, i) => {
        const cx = x(i), cy = y(p.value), colW = (W - L - R) / Math.max(1, all.length - 1);
        const txt = `${p.label}: ${fmt(p.value)}${unit}${forecast && i === all.length - 1 ? " (متوقع)" : ""}`;
        const bw = Math.max(64, txt.length * 5.4 + 16), bx = Math.min(W - R - bw, Math.max(L, cx - bw / 2));
        return (
          <g key={`h${i}`} className="v-col" tabIndex={0} aria-label={txt}>
            <rect x={cx - colW / 2} y={T} width={colW} height={H - T - B} className="v-hit" />
            <line x1={cx} x2={cx} y1={T} y2={H - B} className="v-cross" />
            <g className="v-tip"><rect x={bx} y={Math.max(0, cy - 30)} width={bw} height={20} rx={7} /><text x={bx + bw / 2} y={Math.max(0, cy - 30) + 13.5} textAnchor="middle" className="v-tip-v" fontSize={10}>{txt}</text></g>
          </g>
        );
      })}
    </svg>
  );
}
function niceStep(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1))));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

// شريط أفقي (توزيع)
export function HBar({ pct }: { pct: number }) {
  return (
    <span className="block h-2 overflow-hidden rounded-full bg-[var(--nx-line)]">
      <span className="block h-full rounded-full nx-anim-growx" style={{ width: `${Math.max(2, Math.min(100, pct))}%`, background: "linear-gradient(90deg, var(--nx-teal-2), var(--nx-coral))" }} />
    </span>
  );
}

// شريحة تغيّر (▲ / ▼) مقارنة بالفترة السابقة
export function Delta({ now, prev, suffix = "", invert = false, pctMode = true }: { now: number; prev: number; suffix?: string; invert?: boolean; pctMode?: boolean }) {
  if (prev === 0 && now === 0) return <span className="nx-chip">دون تغيير</span>;
  const diff = pctMode ? (prev ? Math.round(((now - prev) / prev) * 100) : 100) : Math.round((now - prev) * 10) / 10;
  const good = invert ? diff <= 0 : diff >= 0;
  return <span className={`nx-chip ${diff === 0 ? "" : good ? "up" : "down"}`}>{diff > 0 ? "▲" : diff < 0 ? "▼" : "•"} {Math.abs(diff)}{pctMode ? "%" : ""}{suffix}</span>;
}
