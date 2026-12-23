// رسومات NGT الموحدة (كحلي + ذهبي + نجمة ثمانية): صفحة غير موجودة، خطأ، ترحيب، لا شيء هنا
type Kind = "lost" | "error" | "welcome" | "empty";

const Star = ({ x, y, r, fill = "#e9c46a", o = 1 }: { x: number; y: number; r: number; fill?: string; o?: number }) => {
  // نجمة ثمانية: مربعان متداخلان
  return (
    <g transform={`translate(${x} ${y})`} opacity={o}>
      <rect x={-r} y={-r} width={r * 2} height={r * 2} rx={r * 0.18} fill={fill} />
      <rect x={-r} y={-r} width={r * 2} height={r * 2} rx={r * 0.18} fill={fill} transform="rotate(45)" />
    </g>
  );
};

export default function Illustration({ kind, className = "" }: { kind: Kind; className?: string }) {
  return (
    <svg viewBox="0 0 240 160" className={`ill ill-${kind} ${className}`} role="presentation" aria-hidden="true">
      <defs>
        <linearGradient id={`ill-g-${kind}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f6dc95" /><stop offset="1" stopColor="#c39646" /></linearGradient>
        <radialGradient id={`ill-h-${kind}`} cx=".5" cy=".55" r=".5"><stop offset="0" stopColor="#e9c46a" stopOpacity=".28" /><stop offset="1" stopColor="#e9c46a" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="120" cy="84" rx="110" ry="72" fill={`url(#ill-h-${kind})`} />
      {/* أفق الرياض بخط رفيع */}
      <path d="M14 138h40v-14h10v14h18v-30l6-10 6 10v30h14v-22h12v22h18V92l9-26 9 26v46h16v-18h12v18h42" fill="none" stroke="#c39646" strokeOpacity=".35" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M10 140h220" stroke="#c39646" strokeOpacity=".45" strokeWidth="1.6" strokeLinecap="round" />
      <Star x={36} y={34} r={4} o={0.55} />
      <Star x={206} y={26} r={3} o={0.45} />
      <Star x={196} y={70} r={2.2} o={0.4} />

      {kind === "lost" && (
        <g className="ill-float">
          {/* بوصلة */}
          <circle cx="120" cy="78" r="38" fill="#10204a" stroke={`url(#ill-g-${kind})`} strokeWidth="4" />
          <circle cx="120" cy="78" r="29" fill="none" stroke="#e9c46a" strokeOpacity=".3" strokeDasharray="2 5" />
          <path d="M120 52l9 26-9 26-9-26z" fill={`url(#ill-g-${kind})`} />
          <path d="M120 78l9 0-9 26-9-26z" fill="#e9c46a" opacity=".35" />
          <circle cx="120" cy="78" r="4" fill="#10204a" stroke="#f6dc95" strokeWidth="2" />
          <text x="164" y="52" fontSize="26" fontWeight="800" fill="#e9c46a" fontFamily="inherit">؟</text>
        </g>
      )}
      {kind === "error" && (
        <g className="ill-float">
          {/* ترس بسن مكسور */}
          <g transform="translate(120 80)">
            {Array.from({ length: 8 }, (_, i) => i !== 2 && <rect key={i} x="-7" y="-44" width="14" height="16" rx="3" fill="#10204a" stroke="#e0664b" strokeWidth="2.5" transform={`rotate(${i * 45})`} />)}
            <circle r="32" fill="#10204a" stroke="#e0664b" strokeWidth="3.5" />
            <circle r="12" fill="none" stroke="#f3a48f" strokeWidth="3" />
          </g>
          <rect x="150" y="38" width="14" height="16" rx="3" fill="#10204a" stroke="#e0664b" strokeWidth="2.5" transform="rotate(30 157 46)" className="ill-drop" />
          <path d="M100 66l8 8m0-8l-8 8M132 66l8 8m0-8l-8 8" stroke="#f3a48f" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      )}
      {kind === "welcome" && (
        <g className="ill-float">
          {/* باب مفتوح بنور ذهبي */}
          <path d="M92 132V54a28 28 0 0 1 56 0v78z" fill="#10204a" stroke={`url(#ill-g-${kind})`} strokeWidth="4" />
          <path d="M100 132V58a20 20 0 0 1 40 0v74z" fill={`url(#ill-g-${kind})`} opacity=".9" />
          <path d="M100 132l-26 8h92l-26-8" fill="#e9c46a" opacity=".25" />
          <Star x={120} y={62} r={7} fill="#10204a" />
        </g>
      )}
      {kind === "empty" && (
        <g className="ill-float">
          {/* درج فارغ ونجمة صغيرة */}
          <path d="M72 96l14-34h68l14 34v30a6 6 0 0 1-6 6H78a6 6 0 0 1-6-6z" fill="#10204a" stroke={`url(#ill-g-${kind})`} strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M72 96h28l6 10h28l6-10h28" fill="none" stroke="#e9c46a" strokeWidth="3" strokeLinejoin="round" />
          <Star x={120} y={44} r={6} />
        </g>
      )}
    </svg>
  );
}
