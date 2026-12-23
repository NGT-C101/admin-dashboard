// رسوم التطوير البصري (ل): منحنيات بتدرج وتلميح عند المرور، حلقات نسب، خريطة نشاط السنة، خريطة مناطق المملكة
// كلها SVG/HTML من السيرفر بلا مكتبات؛ التلميح بالمرور بـ CSS فقط (وبلمسة على الجوال عبر :focus-within).
import type { CSSProperties } from "react";

const num = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
const short = (v: number) => (Math.abs(v) >= 1_000_000 ? `${num(v / 1_000_000)}M` : Math.abs(v) >= 1000 ? `${num(v / 1000)}K` : num(v));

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
function niceMax(v: number) {
  const raw = Math.max(1, v) / 3;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  return { max: step * Math.ceil(Math.max(1, v) / step), step };
}

export type Series = { name: string; color: string; values: number[] };

// منحنيات متعددة بمحور واحد: تدرج لوني تحت السلسلة الأولى، اسم كل سلسلة عند نهايتها، وخط عمودي + قيم الشهر عند المرور
export function TrendLines({ labels, series, height = 230, format = short, id }: {
  labels: string[]; series: Series[]; height?: number; format?: (v: number) => string; id: string;
}) {
  const W = 640, H = height, L = 46, R = 92, T = 16, B = 28;
  if (labels.length < 2) return <p className="py-8 text-center text-sm text-neutral-500">لا تتوفر بيانات كافية بعد</p>;
  const all = series.flatMap((s) => s.values);
  const lo = Math.min(0, ...all);
  const { max, step } = niceMax(Math.max(...all));
  const min = lo < 0 ? -step * Math.ceil(-lo / step) : 0;
  const x = (i: number) => L + (i * (W - L - R)) / (labels.length - 1);
  const y = (v: number) => T + (1 - (v - min) / (max - min || 1)) * (H - T - B);
  const ticks: number[] = [];
  for (let t = min; t <= max + 1e-9; t += step) ticks.push(t);
  const paths = series.map((s) => s.values.map((v, i) => [x(i), y(v)] as [number, number]));
  // أسماء السلاسل عند نهاياتها: تُباعد رأسياً حتى لا تتداخل
  const ends = series.map((s, k) => ({ k, y: paths[k].at(-1)![1] })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
  const colW = (W - L - R) / (labels.length - 1);
  return (
    <figure className="v-trend">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" direction="ltr" style={{ direction: "ltr" }} role="img" aria-label={series.map((s) => `${s.name}: ${s.values.map((v, i) => `${labels[i]} ${format(v)}`).join("، ")}`).join(" — ")}>
        <defs>
          <linearGradient id={`${id}-g`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={series[0].color} stopOpacity="0.28" />
            <stop offset="1" stopColor={series[0].color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <g className="v-grid">{ticks.map((t) => <line key={t} x1={L} x2={W - R + 8} y1={y(t)} y2={y(t)} className={t === 0 ? "v-zero" : undefined} />)}</g>
        <g className="v-axis" textAnchor="end">{ticks.map((t) => <text key={t} x={L - 8} y={y(t) + 3.5}>{format(t)}</text>)}</g>
        <g className="v-axis" textAnchor="middle">{labels.map((l, i) => <text key={i} x={x(i)} y={H - 8}>{l}</text>)}</g>
        <path d={`${smooth(paths[0])} L${x(labels.length - 1)} ${y(Math.max(0, min))} L${x(0)} ${y(Math.max(0, min))} Z`} fill={`url(#${id}-g)`} className="v-area" />
        {series.map((s, k) => <path key={s.name} d={smooth(paths[k])} fill="none" stroke={s.color} strokeWidth={2} strokeLinecap="round" className="nx-anim-draw" />)}
        {series.map((s, k) => <circle key={s.name} cx={paths[k].at(-1)![0]} cy={paths[k].at(-1)![1]} r={4} fill={s.color} className="v-end" />)}
        {ends.map((e) => <text key={e.k} x={W - R + 12} y={e.y + 4} className="v-endlabel">{series[e.k].name}</text>)}
        {/* أعمدة المرور: خط عمودي ونقاط وبطاقة قيم الشهر */}
        {labels.map((l, i) => {
          const cx = x(i), left = i > labels.length / 2;
          const boxW = 150, boxH = 22 + series.length * 17;
          const bx = left ? cx - boxW - 10 : cx + 10;
          return (
            <g key={i} className="v-col" tabIndex={0} aria-label={`${l}: ${series.map((s) => `${s.name} ${format(s.values[i])}`).join("، ")}`}>
              <rect x={cx - colW / 2} y={T} width={colW} height={H - T - B} className="v-hit" />
              <line x1={cx} x2={cx} y1={T} y2={H - B} className="v-cross" />
              {series.map((s, k) => <circle key={k} cx={cx} cy={paths[k][i][1]} r={5} fill={s.color} className="v-dot" />)}
              <g className="v-tip">
                <rect x={bx} y={T + 4} width={boxW} height={boxH} rx={10} />
                <text x={bx + boxW - 10} y={T + 21} textAnchor="end" className="v-tip-h">{l}</text>
                {series.map((s, k) => (
                  <g key={k}>
                    <rect x={bx + boxW - 18} y={T + 30 + k * 17} width={8} height={8} rx={2} fill={s.color} />
                    <text x={bx + boxW - 24} y={T + 38 + k * 17} textAnchor="end">{s.name}</text>
                    <text x={bx + 10} y={T + 38 + k * 17} textAnchor="start" className="v-tip-v">{format(s.values[i])}</text>
                  </g>
                ))}
              </g>
            </g>
          );
        })}
      </svg>
      <figcaption className="v-legend">
        {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}
      </figcaption>
      {/* عرض الأرقام كجدول (للقراءة الدقيقة وقارئات الشاشة والطباعة) */}
      <details className="v-table">
        <summary>عرض كجدول</summary>
        <div className="overflow-x-auto">
          <table>
            <thead><tr><th scope="col">الفترة</th>{series.map((s) => <th key={s.name} scope="col"><i style={{ background: s.color }} />{s.name}</th>)}</tr></thead>
            <tbody>{labels.map((l, i) => <tr key={i}><th scope="row">{l}</th>{series.map((s) => <td key={s.name}>{format(s.values[i])}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

// حلقة نسبة مئوية بعنوان وشرح (للمؤشرات: التحصيل، الالتزام بالمواعيد، الرضا…)
export function RingStat({ pct, label, sub, color = "#c39646", size = 112 }: { pct: number | null; label: string; sub?: string; color?: string; size?: number }) {
  const r = size / 2 - 9, full = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct ?? 0));
  return (
    <div className="v-ring">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" className="v-ring-track" strokeWidth={9} />
          {pct !== null && p > 0 && (
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={9} strokeLinecap="round" strokeDasharray={full} strokeDashoffset={full * (1 - p / 100)}
              transform={`rotate(-90 ${size / 2} ${size / 2})`} className="nx-anim-ring" style={{ "--nx-full": full } as CSSProperties} />
          )}
        </svg>
        <div className="absolute inset-0 grid place-items-center"><b className="v-ring-val">{pct === null ? "—" : `${Math.round(p)}%`}</b></div>
      </div>
      <div className="text-center">
        <div className="v-ring-label">{label}</div>
        {sub && <div className="v-ring-sub">{sub}</div>}
      </div>
    </div>
  );
}

// خريطة نشاط السنة: مربع لكل يوم يغمق كلما زاد العدد (درجات لون واحد)، والأسابيع أعمدة
const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export function YearHeatmap({ counts, end, unit = "معاملة منجزة", weeks = 53 }: { counts: Record<string, number>; end: Date; unit?: string; weeks?: number }) {
  // ينتهي بالسبت من أسبوع اليوم؛ يبدأ الأسبوع بالأحد
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()));
  const start = new Date(last.getTime() - ((weeks - 1) * 7 + last.getUTCDay()) * 86400000);
  const vals = Object.values(counts);
  const max = Math.max(1, ...vals);
  const level = (v: number) => (v <= 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4)));
  const cols: { key: string; v: number; future: boolean; d: Date }[][] = [];
  const monthAt: { col: number; label: string }[] = [];
  for (let w = 0; w < weeks; w++) {
    const col = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start.getTime() + (w * 7 + i) * 86400000);
      const k = dayKey(d);
      col.push({ key: k, v: counts[k] ?? 0, future: d > last, d });
      if (d.getUTCDate() === 1) monthAt.push({ col: w, label: AR_MONTHS[d.getUTCMonth()] });
    }
    cols.push(col);
  }
  const total = vals.reduce((s, v) => s + v, 0);
  const fmtDay = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return (
    <div className="v-heat">
      <div className="v-heat-scroll" dir="ltr">
        <div className="v-heat-months" style={{ gridTemplateColumns: `repeat(${weeks}, 13px)` }} aria-hidden="true">
          {monthAt.map((m) => <span key={`${m.col}-${m.label}`} style={{ gridColumn: m.col + 1 }}>{m.label}</span>)}
        </div>
        <div className="v-heat-grid" style={{ gridTemplateColumns: `repeat(${weeks}, 13px)` }} role="img" aria-label={`${total} ${unit} خلال السنة`}>
          {cols.map((col, w) => col.map((c, i) => (
            <i key={c.key} style={{ gridColumn: w + 1, gridRow: i + 1 }} data-l={c.future ? undefined : level(c.v)} className={c.future ? "is-future" : undefined}
              title={c.future ? undefined : `${fmtDay.format(c.d)}: ${c.v} ${unit}`} />
          )))}
        </div>
      </div>
      <div className="v-heat-foot">
        <span>{total} {unit} خلال آخر 12 شهراً</span>
        <span className="v-heat-scale" aria-hidden="true">أقل {[0, 1, 2, 3, 4].map((l) => <i key={l} data-l={l} />)} أكثر</span>
      </div>
    </div>
  );
}

// خريطة مناطق المملكة (مربعات بمواقع تقريبية): لون أغمق = عملاء أكثر
export const REGIONS = [
  { key: "jouf", name: "الجوف", r: 1, c: 2 }, { key: "north", name: "الحدود الشمالية", r: 1, c: 3 },
  { key: "tabuk", name: "تبوك", r: 2, c: 1 }, { key: "hail", name: "حائل", r: 2, c: 3 },
  { key: "madinah", name: "المدينة المنورة", r: 3, c: 2 }, { key: "qassim", name: "القصيم", r: 3, c: 3 }, { key: "eastern", name: "الشرقية", r: 3, c: 5 },
  { key: "makkah", name: "مكة المكرمة", r: 4, c: 2 }, { key: "riyadh", name: "الرياض", r: 4, c: 4 },
  { key: "baha", name: "الباحة", r: 5, c: 2 }, { key: "asir", name: "عسير", r: 5, c: 3 }, { key: "najran", name: "نجران", r: 5, c: 4 },
  { key: "jazan", name: "جازان", r: 6, c: 3 },
] as const;
export type RegionKey = (typeof REGIONS)[number]["key"];

export function SaudiTileMap({ counts, unit = "عميل" }: { counts: Partial<Record<RegionKey, number>>; unit?: string }) {
  const max = Math.max(1, ...Object.values(counts).map((v) => v ?? 0));
  const level = (v: number) => (v <= 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4)));
  return (
    <div className="v-map" role="list" aria-label="توزيع العملاء على مناطق المملكة">
      {REGIONS.map((r) => {
        const v = counts[r.key] ?? 0;
        return (
          <div key={r.key} role="listitem" className="v-map-tile" data-l={level(v)} style={{ gridRow: r.r, gridColumn: 6 - r.c }} title={`${r.name}: ${v} ${unit}`}>
            <b>{v}</b>
            <span>{r.name}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- قمع المراحل: كم معاملة وصلت كل مرحلة، وأين تتوقف ---------- */
export function StageFunnel({ steps, total }: { steps: { name: string; reached: number; color?: string }[]; total: number }) {
  if (!total) return <p className="text-sm text-neutral-500" data-empty="1">لا معاملات جديدة في هذه الفترة.</p>;
  return (
    <ol className="v-funnel" aria-label="قمع المراحل">
      {steps.map((s, i) => {
        const pct = Math.round((s.reached / total) * 100);
        const prev = i ? steps[i - 1].reached : total;
        const drop = prev ? Math.round(((prev - s.reached) / prev) * 100) : 0;
        return (
          <li key={s.name} title={`${s.name}: وصلت ${s.reached} من ${total} (${pct}%)${i ? ` — توقّف ${drop}% عند المرحلة السابقة` : ""}`}>
            <span className="v-funnel-name">{s.name}</span>
            <span className="v-funnel-track">
              <span className="v-funnel-bar" style={{ width: `${Math.max(pct, 2)}%` }} />
            </span>
            <span className="v-funnel-val nx-num"><b>{s.reached}</b> <small>{pct}%</small></span>
            {i > 0 && drop > 0 && <span className={`v-funnel-drop ${drop >= 30 ? "is-high" : ""}`}>−{drop}%</span>}
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- المحقق مقابل المستهدف (Bullet): شريط المحقق + علامة المستهدف + علامة الوتيرة المتوقعة اليوم ---------- */
export function BulletBar({ label, actual, target, pace, format = (n: number) => n.toLocaleString("ar-SA") }: {
  label: string; actual: number; target: number; pace: number; format?: (n: number) => string;
}) {
  const max = Math.max(target * 1.15, actual * 1.05, 1);
  const w = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  const state = actual >= target ? "done" : actual >= target * pace * 0.9 ? "track" : "behind";
  const pct = target ? Math.round((actual / target) * 100) : 0;
  return (
    <div className="v-bullet" title={`${label}: ${format(actual)} من ${format(target)} (${pct}%)`}>
      <div className="v-bullet-head">
        <span>{label}</span>
        <span className="nx-num"><b>{format(actual)}</b> <small>/ {format(target)}</small></span>
      </div>
      <div className="v-bullet-track" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, pct)} aria-label={`${label} ${pct}%`}>
        <span className="v-bullet-zone" style={{ width: w(target) }} />
        <span className={`v-bullet-bar is-${state}`} style={{ width: w(actual) }} />
        {pace > 0 && pace < 1 && <span className="v-bullet-pace" style={{ insetInlineStart: w(target * pace) }} />}
        <span className="v-bullet-target" style={{ insetInlineStart: w(target) }} />
      </div>
      <div className="v-bullet-foot">
        <span className={`v-bullet-state is-${state}`}>{state === "done" ? "تحقق" : state === "track" ? "على المسار" : "متأخر عن الوتيرة"}</span>
        <span className="nx-num">{pct}%</span>
      </div>
    </div>
  );
}
