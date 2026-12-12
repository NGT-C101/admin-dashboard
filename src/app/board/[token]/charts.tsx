// رسوم شاشة المكتب (SVG خالص). الشاشة تُعرض على تلفزيون بلا مؤشر فأرة، لذا لا توجد تلميحات تمرير:
// كل قيمة مهمة مكتوبة مباشرة على الرسم، والهوية لا تعتمد على اللون وحده (وسيلة إيضاح + أسماء مباشرة).
// الألوان: الفئات الثلاث الأولى من اللوحة المعتمدة (أزرق، برتقالي، أخضر مائي) مُتحقق منها على سطح البطاقات الداكن.

export const C = { blue: "#338ced", orange: "#e76624", aqua: "#00a888", other: "#7d8a99", gold: "#f0d08a", track: "rgba(255,255,255,.10)", grid: "rgba(255,255,255,.08)", ink: "rgba(255,255,255,.62)", surface: "#15293d" };

/** حلقة تقدّم لقيمة واحدة (هدف الشهر، الإنجاز في الموعد، التحصيل) */
export function Ring({ value, max = 100, color = C.gold, size = 220, stroke = 18, children, label }: { value: number; max?: number; color?: string; size?: number; stroke?: number; children?: React.ReactNode; label: string }) {
  const r = (size - stroke) / 2, len = 2 * Math.PI * r;
  const p = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90" role="img" aria-label={label}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={C.track} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${len * p} ${len}`} style={{ transition: "stroke-dasharray 1.2s ease-out" }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/** منحنى آخر 14 يوماً: الجديدة مقابل المنجزة (محور واحد) */
export function Trend({ data }: { data: { day: string; created: number; done: number }[] }) {
  const W = 900, H = 300, L = 36, R = 70, T = 16, B = 34;
  const max = Math.max(4, ...data.map((d) => Math.max(d.created, d.done)));
  const top = Math.ceil(max / 4) * 4;
  const x = (i: number) => L + (i * (W - L - R)) / (data.length - 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const path = (k: "created" | "done") => data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join(" ");
  const area = `${path("done")} L${x(data.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const last = data[data.length - 1];
  const ends = [{ k: "created" as const, c: C.blue, name: "جديدة" }, { k: "done" as const, c: C.aqua, name: "منجزة" }];
  // إبعاد التسميتين عند التقارب
  let yc = y(last.created), yd = y(last.done);
  if (Math.abs(yc - yd) < 26) { const m = (yc + yd) / 2; yc = m + (last.created >= last.done ? -13 : 13); yd = m + (last.created >= last.done ? 13 : -13); }
  const ly = { created: yc, done: yd };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="img" aria-label="المعاملات الجديدة والمنجزة يومياً خلال آخر 14 يوماً" style={{ direction: "ltr" }}>
      <defs><linearGradient id="g-done" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={C.aqua} stopOpacity=".35" /><stop offset="1" stopColor={C.aqua} stopOpacity="0" /></linearGradient></defs>
      {[0, 0.5, 1].map((f) => (
        <g key={f}><line x1={L} x2={W - R} y1={y(top * f)} y2={y(top * f)} stroke={C.grid} /><text x={L - 8} y={y(top * f) + 5} textAnchor="end" fontSize="15" fill={C.ink}>{Math.round(top * f)}</text></g>
      ))}
      <path d={area} fill="url(#g-done)" />
      {ends.map((e) => <path key={e.k} d={path(e.k)} fill="none" stroke={e.c} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />)}
      {ends.map((e) => <circle key={e.k} cx={x(data.length - 1)} cy={y(last[e.k])} r="6" fill={e.c} stroke={C.surface} strokeWidth="2" />)}
      {ends.map((e) => <text key={e.k} x={x(data.length - 1) + 12} y={ly[e.k] + 6} fontSize="17" fontWeight="700" fill="#fff">{last[e.k]} {e.name}</text>)}
      {data.map((d, i) => (i % 2 === 0 && i < data.length - 1 ? <text key={d.day} x={x(i)} y={H - 8} textAnchor="middle" fontSize="15" fill={C.ink}>{Number(d.day.slice(8))}/{Number(d.day.slice(5, 7))}</text> : null))}
    </svg>
  );
}

/** دائري لأكثر الخدمات طلباً: أعلى 3 + «أخرى» (حد الفئات المتحقق منه) */
export function Donut({ items }: { items: { name: string; count: number }[] }) {
  const total = items.reduce((s, x) => s + x.count, 0);
  const top = items.slice(0, 3);
  const rest = items.slice(3).reduce((s, x) => s + x.count, 0);
  const segs = [...top.map((x, i) => ({ ...x, c: [C.blue, C.orange, C.aqua][i] })), ...(rest ? [{ name: "أخرى", count: rest, c: C.other }] : [])];
  const S = 240, r = 92, sw = 34, len = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="flex items-center gap-8">
      <div className="relative shrink-0" style={{ width: S, height: S }}>
        <svg viewBox={`0 0 ${S} ${S}`} className="h-full w-full -rotate-90" role="img" aria-label="توزيع المعاملات الجديدة هذا الشهر على الخدمات">
          <circle cx={S / 2} cy={S / 2} r={r} fill="none" stroke={C.track} strokeWidth={sw} />
          {total > 0 && segs.map((s) => {
            const l = (s.count / total) * len;
            const el = <circle key={s.name} cx={S / 2} cy={S / 2} r={r} fill="none" stroke={s.c} strokeWidth={sw} strokeDasharray={`${Math.max(0, l - 3)} ${len}`} strokeDashoffset={-acc} />;
            acc += l; return el;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-5xl font-bold">{total}</span><span className="text-base text-white/60">معاملة جديدة</span></div>
      </div>
      <ul className="min-w-0 max-w-xl flex-1 space-y-4">
        {total === 0 && <li className="text-xl text-white/50">لا معاملات جديدة هذا الشهر بعد.</li>}
        {segs.map((s) => (
          <li key={s.name} className="flex items-center gap-3 text-xl">
            <span className="h-4 w-4 shrink-0 rounded" style={{ background: s.c }} />
            <span className="min-w-0 flex-1 truncate">{s.name}</span>
            <b className="tabular-nums">{s.count}</b><span className="w-14 text-left text-base tabular-nums text-white/60">{Math.round((s.count / total) * 100)}٪</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** أشرطة أفقية بلون واحد مع القيمة مكتوبة */
export function Bars({ items, unit = "", color = C.blue }: { items: { name: string; value: number; note?: string }[]; unit?: string; color?: string }) {
  const max = Math.max(1, ...items.map((x) => x.value));
  return (
    <div className="space-y-3">
      {items.map((x) => (
        <div key={x.name}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-lg"><span className="truncate">{x.name}</span><span className="shrink-0"><b className="tabular-nums">{x.value}</b>{unit && <span className="text-white/60"> {unit}</span>}{x.note && <span className="text-sm text-white/50"> · {x.note}</span>}</span></div>
          <div className="h-3 rounded-full" style={{ background: C.track }}><div className="h-3 rounded-full" style={{ width: `${Math.max(x.value ? 2 : 0, (x.value / max) * 100)}%`, background: color, transition: "width 1.2s ease-out" }} /></div>
        </div>
      ))}
    </div>
  );
}

const DAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
/** خريطة النشاط: الأيام × الساعات، تدرّج لون واحد (داكن = أقل، فاتح = أكثر) */
export function Heatmap({ heat, from, to }: { heat: number[][]; from: number; to: number }) {
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const max = Math.max(1, ...heat.flatMap((r) => r.slice(from, to + 1)));
  const shade = (v: number) => {
    if (!v) return "rgba(255,255,255,.04)";
    const t = 0.18 + 0.82 * (v / max); // أزرق واحد بدرجات متصاعدة
    return `rgba(51,140,237,${t.toFixed(2)})`;
  };
  return (
    <div>
      <div className="grid gap-1" style={{ gridTemplateColumns: `5.5rem repeat(${hours.length}, minmax(0,1fr))` }}>
        <span />
        {hours.map((h) => <span key={h} className="text-center text-sm tabular-nums text-white/50">{h % 2 === 0 ? h : ""}</span>)}
        {DAYS.map((d, i) => (
          <div key={d} className="contents">
            <span className="text-base text-white/70">{d}</span>
            {hours.map((h) => <span key={h} className="h-7 rounded" style={{ background: shade(heat[i][h]) }} />)}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-end gap-2 text-sm text-white/55">أقل
        {[0.18, 0.4, 0.6, 0.8, 1].map((t) => <span key={t} className="h-3 w-6 rounded" style={{ background: `rgba(51,140,237,${t})` }} />)}أكثر</div>
    </div>
  );
}
