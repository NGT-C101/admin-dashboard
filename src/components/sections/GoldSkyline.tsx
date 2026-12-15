// أفق الرياض بخطوط ذهبية مضيئة ونخيل (رأس صفحة «أقسام المنصة» كما في مرجع التصميم)

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const BASE = 150;

// أبراج عادية بارتفاعات ثابتة
const TOWERS: [number, number, number][] = [
  // [x, العرض, الارتفاع]
  [150, 18, 46], [172, 14, 70], [190, 22, 58], [300, 20, 64], [324, 14, 88], [342, 24, 52],
  [372, 16, 74], [392, 20, 96], [418, 14, 60], [470, 22, 68], [498, 16, 54], [520, 26, 80],
  [552, 16, 46], [574, 20, 62], [600, 14, 40],
];

function Palm({ x, s = 1 }: { x: number; s?: number }) {
  const fronds = [
    "M0 0 C -10 -4, -20 0, -27 8", "M0 0 C -9 -10, -20 -12, -26 -8", "M0 0 C -3 -12, -11 -19, -18 -22",
    "M0 0 C 4 -12, 12 -18, 20 -19", "M0 0 C 10 -8, 21 -7, 27 -2", "M0 0 C 10 -1, 19 5, 24 12",
  ];
  const h = 58 * s;
  return (
    <g transform={`translate(${x} ${BASE - h})`}>
      <path d={`M0 0 C 2 ${h * 0.35}, 1 ${h * 0.7}, -2 ${h}`} fill="none" stroke="url(#gs-line)" strokeWidth={2.4 * s} strokeLinecap="round" />
      <g transform={`scale(${s})`}>
        {fronds.map((d, i) => (
          <path key={i} d={d} fill="none" stroke="url(#gs-line)" strokeWidth="2.6" strokeLinecap="round" />
        ))}
      </g>
    </g>
  );
}

export default function GoldSkyline({ className = "" }: { className?: string }) {
  const r = seeded(7);
  return (
    <svg viewBox="0 0 640 160" preserveAspectRatio="xMinYMax meet" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="gs-line" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbe7ad" />
          <stop offset="0.6" stopColor="#e2b85e" />
          <stop offset="1" stopColor="#b8862f" />
        </linearGradient>
        <linearGradient id="gs-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e9c46a" stopOpacity="0.16" />
          <stop offset="1" stopColor="#e9c46a" stopOpacity="0.03" />
        </linearGradient>
        <linearGradient id="gs-fade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.12" stopColor="#fff" stopOpacity="1" />
          <stop offset="0.8" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id="gs-mask">
          <rect width="640" height="160" fill="url(#gs-fade)" />
        </mask>
        <radialGradient id="gs-glow" cx="0.45" cy="1" r="0.6">
          <stop offset="0" stopColor="#e9c46a" stopOpacity="0.32" />
          <stop offset="1" stopColor="#e9c46a" stopOpacity="0" />
        </radialGradient>
        <filter id="gs-blur" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="1.4" />
        </filter>
      </defs>

      <rect x="0" y="40" width="640" height="120" fill="url(#gs-glow)" />

      <g mask="url(#gs-mask)">
        {/* توهج خلف الخطوط */}
        <g filter="url(#gs-blur)" opacity="0.55">
          <path d="M222 150 C224 100 230 60 236 20 Q252 70 268 20 C274 60 280 100 282 150" fill="none" stroke="#e9c46a" strokeWidth="3" />
          <path d="M434 150 L448 50 L456 50 L470 150" fill="none" stroke="#e9c46a" strokeWidth="3" />
        </g>

        {TOWERS.map(([x, w, h]) => {
          const top = BASE - h;
          const lines: number[] = [];
          for (let y = top + 8; y < BASE - 4; y += 7) if (r() > 0.35) lines.push(y);
          return (
            <g key={x}>
              <rect x={x} y={top} width={w} height={h} fill="url(#gs-fill)" stroke="url(#gs-line)" strokeWidth="1" />
              {lines.map((y) => (
                <path key={y} d={`M${x + 3} ${y} H${x + w - 3}`} stroke="#e9c46a" strokeWidth="0.6" opacity={0.25 + r() * 0.4} />
              ))}
            </g>
          );
        })}

        {/* برج المملكة */}
        <path d="M222 150 C224 100 230 60 236 20 Q252 70 268 20 C274 60 280 100 282 150 Z" fill="url(#gs-fill)" stroke="url(#gs-line)" strokeWidth="1.6" />
        <path d="M240 40 H264" stroke="url(#gs-line)" strokeWidth="1.6" />
        {[232, 242, 252, 262, 272].map((x) => (
          <path key={x} d={`M${x} 150 V${x === 252 ? 66 : x === 242 || x === 262 ? 58 : 80}`} stroke="#e9c46a" strokeWidth="0.6" opacity="0.45" />
        ))}

        {/* برج الفيصلية */}
        <path d="M434 150 L448 50 L456 50 L470 150 Z" fill="url(#gs-fill)" stroke="url(#gs-line)" strokeWidth="1.4" />
        <circle cx="452" cy="42" r="7" fill="url(#gs-fill)" stroke="url(#gs-line)" strokeWidth="1.4" />
        <path d="M452 35 V8" stroke="url(#gs-line)" strokeWidth="1.4" />
        {[70, 90, 110, 130].map((y) => (
          <path key={y} d={`M${452 - (y - 40) * 0.17} ${y} H${452 + (y - 40) * 0.17}`} stroke="#e9c46a" strokeWidth="0.6" opacity="0.5" />
        ))}

        {/* برج بقمة إبرية */}
        <path d="M206 150 V86 L214 74 L222 86" fill="none" stroke="url(#gs-line)" strokeWidth="1" />

        {/* النخيل */}
        <Palm x={22} s={1} />
        <Palm x={58} s={0.86} />
        <Palm x={96} s={1.08} />
        <Palm x={128} s={0.7} />

        {/* خط الأفق */}
        <path d="M0 150 H640" stroke="url(#gs-line)" strokeWidth="1.6" />
        <path d="M0 154 H640" stroke="#e9c46a" strokeWidth="0.6" opacity="0.35" />
      </g>
    </svg>
  );
}
