// رسومات بطاقات «أقسام المنصة» — ذهبي على رمال لؤلؤية (مرجع التصميم المعتمد من المالك)
// رسم متجهي بالكامل: بدون صور خارجية، ومتطابق بين الخادم والمتصفح

export type ArtKind =
  | "clients" | "requests" | "accounts" | "employees" | "attendance"
  | "admin-affairs" | "pr" | "executive" | "settings" | "support" | "marketing" | "service";

// تدرجات الذهب والرمال المشتركة (المعرّفات مسبوقة باسم الرسم لأن كل رسم يظهر مرة واحدة في الصفحة)
function Defs({ p }: { p: string }) {
  return (
    <defs>
      <linearGradient id={`${p}-sand`} x1="0" y1="0" x2="0" y2="200" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#fdfaf4" />
        <stop offset="1" stopColor="#f1e6d1" />
      </linearGradient>
      <linearGradient id={`${p}-g`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#fbeab4" />
        <stop offset="0.35" stopColor="#e8c674" />
        <stop offset="0.7" stopColor="#c99a42" />
        <stop offset="1" stopColor="#9c6e25" />
      </linearGradient>
      <linearGradient id={`${p}-gv`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f9e5a8" />
        <stop offset="0.5" stopColor="#ddb560" />
        <stop offset="1" stopColor="#b3843a" />
      </linearGradient>
      <linearGradient id={`${p}-gs`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#d4a957" />
        <stop offset="1" stopColor="#8d621f" />
      </linearGradient>
      <linearGradient id={`${p}-gl`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#fff6d8" />
        <stop offset="1" stopColor="#ecd08a" />
      </linearGradient>
      <radialGradient id={`${p}-shadow`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#b48a45" stopOpacity="0.35" />
        <stop offset="1" stopColor="#b48a45" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

// كثبان الرمال في الخلفية — ممتدة خارج حدود الرسم حتى تملأ البطاقة بأي مقاس بدون قص الرسم نفسه
function Dunes({ p }: { p: string }) {
  return (
    <g>
      <rect x="-500" y="-400" width="1320" height="800" fill={`url(#${p}-sand)`} />
      <path d="M-500 112 C -300 96, -120 124, 0 120 C 50 100, 110 112, 160 104 S 260 86, 320 96 C 450 110, 650 90, 820 100 V400 H-500 Z" fill="#f3e8d2" />
      <path d="M-500 112 C -300 96, -120 124, 0 120 C 50 100, 110 112, 160 104 S 260 86, 320 96 C 450 110, 650 90, 820 100" fill="none" stroke="#fffaf0" strokeWidth="1.2" />
      <path d="M-500 146 C -320 136, -140 156, 0 150 C 70 132, 140 150, 210 138 S 290 128, 320 134 C 460 144, 640 128, 820 136 V400 H-500 Z" fill="#ecdfc4" />
      <path d="M-500 146 C -320 136, -140 156, 0 150 C 70 132, 140 150, 210 138 S 290 128, 320 134 C 460 144, 640 128, 820 136" fill="none" stroke="#fffaf0" strokeWidth="1" opacity="0.8" />
      <path d="M-500 172 C -300 164, -120 182, 0 178 C 90 164, 170 180, 250 170 S 310 166, 320 168 C 480 176, 660 162, 820 170 V400 H-500 Z" fill="#e6d6b6" opacity="0.8" />
    </g>
  );
}

// نخلة (جذع منحني وسعف زيتوني)
function Palm({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  const fronds = [
    "M0 0 C -14 -6, -26 -2, -36 8",
    "M0 0 C -12 -14, -26 -16, -34 -12",
    "M0 0 C -4 -16, -14 -26, -24 -30",
    "M0 0 C 6 -16, 16 -24, 26 -26",
    "M0 0 C 14 -10, 28 -10, 36 -4",
    "M0 0 C 14 -2, 26 6, 32 16",
    "M0 0 C -6 4, -14 14, -16 24",
  ];
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 0 C 3 22, 2 44, -3 70" fill="none" stroke="#8a6a3c" strokeWidth="4" strokeLinecap="round" />
      {[10, 20, 30, 40, 50, 60].map((t) => (
        <path key={t} d={`M-2 ${t} l4 -2`} stroke="#6f5430" strokeWidth="1.2" />
      ))}
      {fronds.map((d, i) => (
        <path key={i} d={d} fill="none" stroke={i % 2 ? "#6c7a3a" : "#7f8d45"} strokeWidth="5" strokeLinecap="round" />
      ))}
      <circle cx="0" cy="1" r="3" fill="#a5793a" />
    </g>
  );
}

// العملاء: مبنى زجاجي ذهبي بجانبه نخيل
function Clients({ p }: { p: string }) {
  const cols = [0, 1, 2, 3, 4, 5];
  const rows = Array.from({ length: 11 }, (_, i) => i);
  return (
    <g>
      <ellipse cx="190" cy="168" rx="110" ry="10" fill={`url(#${p}-shadow)`} />
      {/* المبنى الخلفي المنخفض */}
      <path d="M96 96 L140 88 L140 166 L96 166 Z" fill={`url(#${p}-gs)`} opacity="0.85" />
      <path d="M96 96 L140 88 L150 92 L106 100 Z" fill="#f3dc9d" />
      {[104, 116, 128, 140, 152].map((y) => (
        <path key={y} d={`M98 ${y} L138 ${y - 4}`} stroke="#fbe9b6" strokeWidth="0.8" opacity="0.7" />
      ))}
      {/* البرج الرئيسي: الواجهة الأمامية */}
      <path d="M140 44 L214 30 L214 168 L140 168 Z" fill={`url(#${p}-g)`} />
      {/* الواجهة الجانبية */}
      <path d="M214 30 L250 40 L250 166 L214 168 Z" fill={`url(#${p}-gs)`} />
      {/* السطح */}
      <path d="M140 44 L214 30 L250 40 L176 54 Z" fill="#fff1c4" opacity="0.9" />
      {/* شبكة الزجاج */}
      {cols.map((c) => (
        <path key={`c${c}`} d={`M${152 + c * 12} ${42 - c * 2.3} L${152 + c * 12} 168`} stroke="#7a5418" strokeWidth="0.7" opacity="0.45" />
      ))}
      {rows.map((r) => (
        <path key={`r${r}`} d={`M140 ${56 + r * 10.5} L214 ${42 + r * 10.5}`} stroke="#7a5418" strokeWidth="0.7" opacity="0.4" />
      ))}
      {rows.map((r) => (
        <path key={`s${r}`} d={`M214 ${42 + r * 10.5} L250 ${52 + r * 10.2}`} stroke="#fde7a8" strokeWidth="0.6" opacity="0.5" />
      ))}
      {/* انعكاس الضوء على الزجاج */}
      <path d="M146 60 L176 54 L156 168 L146 168 Z" fill="#fffbe9" opacity="0.28" />
      <path d="M186 50 L198 48 L184 168 L176 168 Z" fill="#fffbe9" opacity="0.18" />
      {/* المدخل */}
      <path d="M168 168 L168 152 L190 148 L190 168 Z" fill="#7a5418" opacity="0.55" />
      <Palm x={276} y={98} s={1.05} />
      <Palm x={118} y={128} s={0.62} />
      <Palm x={86} y={134} s={0.5} />
    </g>
  );
}

// المعاملات: مسار ذهبي متعرّج بنقاط مراحل وفقاعة حالة
function Requests({ p, bubble }: { p: string; bubble?: string }) {
  const road = "M30 176 C 80 170, 96 150, 128 148 S 176 160, 196 132 S 214 92, 244 92 S 284 78, 268 52";
  return (
    <g>
      <path d={road} fill="none" stroke="#c9a868" strokeWidth="13" strokeLinecap="round" opacity="0.18" />
      <path d={road} fill="none" stroke={`url(#${p}-g)`} strokeWidth="7" strokeLinecap="round" />
      <path d={road} fill="none" stroke="#fff3c9" strokeWidth="1.4" strokeLinecap="round" opacity="0.9" />
      {/* نقطة البداية */}
      <g transform="translate(58 170)">
        <ellipse cx="0" cy="6" rx="9" ry="3" fill="#0f766e" opacity="0.25" />
        <path d="M0 4 C -8 -6, -9 -12, -9 -15 A 9 9 0 0 1 9 -15 C 9 -12, 8 -6, 0 4 Z" fill="#14b8a6" stroke="#0f766e" strokeWidth="1.2" />
        <circle cx="0" cy="-15" r="3.4" fill="#ecfeff" />
      </g>
      {/* المرحلة الحالية */}
      <g transform="translate(150 150)">
        <ellipse cx="0" cy="6" rx="8" ry="2.6" fill="#5b21b6" opacity="0.25" />
        <path d="M0 4 C -7 -5, -8 -11, -8 -14 A 8 8 0 0 1 8 -14 C 8 -11, 7 -5, 0 4 Z" fill="#7c3aed" stroke="#5b21b6" strokeWidth="1.2" />
        <circle cx="0" cy="-14" r="3" fill="#f5f3ff" />
      </g>
      {bubble && (
        <g transform="translate(150 108)">
          <rect x="-46" y="-15" width="92" height="27" rx="7" fill="#efe9ff" stroke="#c4b5fd" strokeWidth="1" />
          <path d="M-6 12 L0 19 L6 12 Z" fill="#efe9ff" stroke="#c4b5fd" strokeWidth="1" />
          <path d="M-5.5 11.5 L5.5 11.5" stroke="#efe9ff" strokeWidth="2" />
          <text x="0" y="3.5" textAnchor="middle" direction="rtl" fontSize="11.5" fontWeight="700" fill="#4c1d95" fontFamily="var(--font-display)">{bubble}</text>
        </g>
      )}
      {/* النهاية: علامة الإنجاز */}
      <g transform="translate(268 40)">
        <circle r="13" fill="#fffaf0" stroke={`url(#${p}-gv)`} strokeWidth="3" />
        <path d="M-5 0 L-1.5 4 L6 -4.5" fill="none" stroke="#a87a2a" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </g>
  );
}

// الحسابات: أعمدة ذهبية تصاعدية
function Accounts({ p }: { p: string }) {
  const hs = [22, 34, 48, 64, 82, 104];
  return (
    <g>
      <path d="M44 140 L282 140 L292 148 L54 148 Z" fill="#f7efdd" stroke="#e7d6b2" strokeWidth="0.8" />
      <ellipse cx="168" cy="150" rx="128" ry="6" fill={`url(#${p}-shadow)`} />
      {hs.map((h, i) => {
        const x = 62 + i * 36;
        const w = 24;
        const top = 140 - h;
        return (
          <g key={i}>
            <rect x={x} y={top} width={w} height={h} fill={`url(#${p}-gv)`} />
            <path d={`M${x + w} ${top} L${x + w + 7} ${top - 5} L${x + w + 7} ${140 - 5} L${x + w} 140 Z`} fill={`url(#${p}-gs)`} />
            <path d={`M${x} ${top} L${x + 7} ${top - 5} L${x + w + 7} ${top - 5} L${x + w} ${top} Z`} fill={`url(#${p}-gl)`} />
            <rect x={x + 3} y={top + 3} width="3" height={h - 6} fill="#fff8dc" opacity="0.55" />
          </g>
        );
      })}
    </g>
  );
}

// الموظفين: ثلاثة أشخاص ذهبيين على منصة
function Employees({ p }: { p: string }) {
  const person = (cx: number, base: number, s: number, key: string) => (
    <g key={key}>
      <circle cx={cx} cy={base - 62 * s} r={15 * s} fill={`url(#${p}-g)`} />
      <circle cx={cx - 5 * s} cy={base - 67 * s} r={4 * s} fill="#fff6d6" opacity="0.6" />
      <path
        d={`M${cx - 30 * s} ${base} C ${cx - 30 * s} ${base - 30 * s}, ${cx - 18 * s} ${base - 42 * s}, ${cx} ${base - 42 * s} C ${cx + 18 * s} ${base - 42 * s}, ${cx + 30 * s} ${base - 30 * s}, ${cx + 30 * s} ${base} Z`}
        fill={`url(#${p}-gv)`}
      />
      <path d={`M${cx} ${base - 42 * s} L${cx - 5 * s} ${base - 30 * s} L${cx} ${base - 10 * s} L${cx + 5 * s} ${base - 30 * s} Z`} fill="#9c6e25" opacity="0.5" />
    </g>
  );
  return (
    <g>
      <ellipse cx="160" cy="150" rx="104" ry="14" fill="#f7efdd" stroke="#e5d3ad" strokeWidth="1" />
      <ellipse cx="160" cy="147" rx="104" ry="14" fill="#fbf5e8" />
      <ellipse cx="160" cy="150" rx="120" ry="8" fill={`url(#${p}-shadow)`} />
      {person(100, 146, 0.82, "a")}
      {person(220, 146, 0.82, "b")}
      {person(160, 148, 1.05, "c")}
      <path d="M78 64 C 110 40, 210 40, 242 64" fill="none" stroke={`url(#${p}-g)`} strokeWidth="1.4" strokeDasharray="3 5" />
      <circle cx="160" cy="45" r="4" fill={`url(#${p}-gv)`} />
    </g>
  );
}

// الحضور: ساعة ذهبية وتقويم
function Attendance({ p }: { p: string }) {
  const ticks = Array.from({ length: 12 }, (_, i) => i * 30);
  return (
    <g>
      <ellipse cx="170" cy="160" rx="120" ry="8" fill={`url(#${p}-shadow)`} />
      {/* التقويم */}
      <g transform="translate(54 70)">
        <rect width="92" height="84" rx="10" fill="#fffdf7" stroke="#e7d5ae" strokeWidth="1.2" />
        <path d="M0 10 A 10 10 0 0 1 10 0 H82 A 10 10 0 0 1 92 10 V24 H0 Z" fill={`url(#${p}-gv)`} />
        <rect x="20" y="-6" width="5" height="14" rx="2.5" fill="#9c6e25" />
        <rect x="67" y="-6" width="5" height="14" rx="2.5" fill="#9c6e25" />
        {[0, 1, 2, 3].map((r) => [0, 1, 2, 3, 4].map((c) => (
          <rect key={`${r}-${c}`} x={10 + c * 15.5} y={32 + r * 12} width="9" height="7" rx="2" fill={r === 2 && c === 2 ? "#c99a42" : "#efe3c8"} />
        )))}
      </g>
      {/* الساعة */}
      <g transform="translate(212 96)">
        <circle r="56" fill={`url(#${p}-g)`} />
        <circle r="48" fill="#fffaf0" />
        <circle r="48" fill="none" stroke="#f3e2b6" strokeWidth="3" />
        {ticks.map((a) => (
          <rect key={a} x="-1.5" y="-44" width="3" height={a % 90 === 0 ? 9 : 5} rx="1.5" fill="#b48a45" transform={`rotate(${a})`} />
        ))}
        <path d="M0 0 L0 -28" stroke="#7a5418" strokeWidth="4" strokeLinecap="round" />
        <path d="M0 0 L22 12" stroke="#a87a2a" strokeWidth="3" strokeLinecap="round" />
        <circle r="5" fill={`url(#${p}-gv)`} stroke="#7a5418" strokeWidth="1.5" />
      </g>
      <g transform="translate(150 150)">
        <circle r="13" fill="#ecfdf5" stroke="#10b981" strokeWidth="2" />
        <path d="M-5 0 L-1.5 4 L6 -4.5" fill="none" stroke="#047857" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </g>
  );
}

// الشؤون الإدارية: ملفات ومستندات بختم ذهبي
function AdminAffairs({ p }: { p: string }) {
  const folder = (x: number, y: number, fill: string, key: string) => (
    <g key={key} transform={`translate(${x} ${y})`}>
      <path d="M0 8 A 6 6 0 0 1 6 2 H40 L48 10 H124 A 6 6 0 0 1 130 16 V86 A 6 6 0 0 1 124 92 H6 A 6 6 0 0 1 0 86 Z" fill={fill} />
    </g>
  );
  return (
    <g>
      <ellipse cx="164" cy="160" rx="110" ry="8" fill={`url(#${p}-shadow)`} />
      {folder(112, 52, `url(#${p}-gs)`, "back")}
      <rect x="128" y="44" width="96" height="70" rx="4" fill="#fffdf7" stroke="#e5d3ad" strokeWidth="1" transform="rotate(-6 176 80)" />
      {[58, 68, 78, 88].map((y) => (
        <path key={y} d={`M140 ${y} H${y === 88 ? 186 : 210}`} stroke="#dcc79c" strokeWidth="2.4" strokeLinecap="round" transform="rotate(-6 176 80)" />
      ))}
      {folder(94, 68, `url(#${p}-g)`, "front")}
      <path d="M94 84 H224" stroke="#fff3c9" strokeWidth="1" opacity="0.7" />
      <rect x="134" y="104" width="50" height="12" rx="6" fill="#fff6d8" opacity="0.75" />
      {/* الختم */}
      <g transform="translate(236 128)">
        <circle r="22" fill="#fffaf0" stroke={`url(#${p}-gv)`} strokeWidth="3" />
        <circle r="15" fill="none" stroke="#c99a42" strokeWidth="1.2" strokeDasharray="2 3" />
        <path d="M-6 0 L-2 4 L7 -5" fill="none" stroke="#a87a2a" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </g>
  );
}

// العلاقات العامة: مكبّر صوت ذهبي وموجات
function Pr({ p }: { p: string }) {
  return (
    <g>
      <ellipse cx="160" cy="160" rx="100" ry="8" fill={`url(#${p}-shadow)`} />
      <g transform="translate(-6 4)">
        <path d="M112 84 L190 50 L190 146 L112 112 Z" fill={`url(#${p}-g)`} />
        <ellipse cx="190" cy="98" rx="12" ry="48" fill={`url(#${p}-gs)`} />
        <ellipse cx="190" cy="98" rx="7" ry="40" fill="#f6dc95" />
        <rect x="90" y="82" width="26" height="32" rx="6" fill={`url(#${p}-gv)`} />
        <path d="M120 112 L134 146 A 6 6 0 0 0 146 142 L136 116 Z" fill={`url(#${p}-gs)`} />
        <path d="M120 88 L184 60" stroke="#fff6d8" strokeWidth="2.2" opacity="0.7" strokeLinecap="round" />
      </g>
      {[22, 40, 58].map((r, i) => (
        <path key={r} d={`M${206 + r * 0.55} ${102 - r} A ${r} ${r} 0 0 1 ${206 + r * 0.55} ${102 + r}`} fill="none" stroke={`url(#${p}-g)`} strokeWidth={3.4 - i * 0.6} strokeLinecap="round" opacity={1 - i * 0.2} />
      ))}
      {[[86, 52], [268, 46], [262, 156]].map(([x, y]) => (
        <path key={`${x}`} d={`M${x} ${y - 7} L${x + 2} ${y - 2} L${x + 7} ${y} L${x + 2} ${y + 2} L${x} ${y + 7} L${x - 2} ${y + 2} L${x - 7} ${y} L${x - 2} ${y - 2} Z`} fill="#e3bd66" />
      ))}
    </g>
  );
}

// الإدارة التنفيذية: عدّاد أداء ومنحنى صاعد
function Executive({ p }: { p: string }) {
  return (
    <g>
      <ellipse cx="160" cy="160" rx="110" ry="8" fill={`url(#${p}-shadow)`} />
      <g transform="translate(160 150)">
        <path d="M-96 0 A 96 96 0 0 1 96 0" fill="none" stroke="#efe2c6" strokeWidth="18" />
        <path d="M-96 0 A 96 96 0 0 1 68 -68" fill="none" stroke={`url(#${p}-g)`} strokeWidth="18" />
        <path d="M-96 0 A 96 96 0 0 1 68 -68" fill="none" stroke="#fff3c9" strokeWidth="1.2" opacity="0.8" />
        {[-180, -150, -120, -90, -60, -30, 0].map((a) => (
          <rect key={a} x="-1.2" y="-78" width="2.4" height="7" rx="1.2" fill="#c3a46a" transform={`rotate(${a + 90})`} />
        ))}
        <path d="M-4 0 L52 -50 L4 6 Z" fill="#7a5418" />
        <circle r="10" fill={`url(#${p}-gv)`} stroke="#7a5418" strokeWidth="2" />
      </g>
      <path d="M40 120 L70 104 L92 112 L124 86" fill="none" stroke="#10b981" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />
      <path d="M116 84 L126 85 L123 95" fill="none" stroke="#10b981" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />
    </g>
  );
}

// الإعدادات: تروس ذهبية
function gear(teeth: number, rOut: number, rIn: number) {
  const pts: string[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const q = step / 4;
    const pt = (ang: number, r: number) => `${(Math.cos(ang) * r).toFixed(2)} ${(Math.sin(ang) * r).toFixed(2)}`;
    pts.push(pt(a - q * 1.2, rIn), pt(a - q * 0.7, rOut), pt(a + q * 0.7, rOut), pt(a + q * 1.2, rIn));
  }
  return `M${pts.join(" L")} Z`;
}
function Settings({ p }: { p: string }) {
  return (
    <g>
      <ellipse cx="160" cy="160" rx="100" ry="8" fill={`url(#${p}-shadow)`} />
      <g transform="translate(188 92)">
        <path d={gear(12, 58, 48)} fill={`url(#${p}-g)`} />
        <circle r="34" fill="#fffaf0" />
        <circle r="34" fill="none" stroke="#e8cf92" strokeWidth="6" />
        <circle r="14" fill={`url(#${p}-gs)`} />
      </g>
      <g transform="translate(110 132)">
        <path d={gear(9, 34, 27)} fill={`url(#${p}-gs)`} />
        <circle r="18" fill="#fffaf0" />
        <circle r="8" fill={`url(#${p}-gv)`} />
      </g>
    </g>
  );
}

// الدعم الفني: شاشة ذهبية عليها ترس، وسماعة دعم
function Support({ p }: { p: string }) {
  return (
    <g>
      <ellipse cx="160" cy="160" rx="112" ry="8" fill={`url(#${p}-shadow)`} />
      {/* الشاشة */}
      <rect x="92" y="42" width="136" height="90" rx="8" fill={`url(#${p}-g)`} />
      <rect x="100" y="50" width="120" height="72" rx="4" fill="#fffaf0" />
      <path d="M148 132 L172 132 L178 150 L142 150 Z" fill={`url(#${p}-gs)`} />
      <rect x="124" y="150" width="72" height="6" rx="3" fill={`url(#${p}-gv)`} />
      {/* ترس داخل الشاشة */}
      <g transform="translate(160 86)">
        <path d={gear(8, 22, 17)} fill={`url(#${p}-gv)`} />
        <circle r="9" fill="#fffaf0" />
        <circle r="4" fill="#b48a45" />
      </g>
      <path d="M108 62 H130 M108 70 H122" stroke="#e5cf9c" strokeWidth="3" strokeLinecap="round" />
      {/* سماعة الدعم */}
      <g transform="translate(252 104)">
        <path d="M-24 6 A 24 24 0 0 1 24 6" fill="none" stroke={`url(#${p}-g)`} strokeWidth="5" strokeLinecap="round" />
        <rect x="-30" y="2" width="12" height="22" rx="5" fill={`url(#${p}-gv)`} />
        <rect x="18" y="2" width="12" height="22" rx="5" fill={`url(#${p}-gv)`} />
        <path d="M24 24 C 24 36, 12 40, 2 40" fill="none" stroke="#b48a45" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="0" cy="40" r="3.4" fill="#7a5418" />
      </g>
      <g transform="translate(72 118)">
        <circle r="13" fill="#ecfdf5" stroke="#10b981" strokeWidth="2" />
        <path d="M-5 0 L-1.5 4 L6 -4.5" fill="none" stroke="#047857" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </g>
  );
}

// التسويق: هدف ذهبي يصيبه سهم، وأعمدة نمو
function Marketing({ p }: { p: string }) {
  return (
    <g>
      <ellipse cx="160" cy="160" rx="112" ry="8" fill={`url(#${p}-shadow)`} />
      {[30, 44, 60].map((h, i) => (
        <g key={i}>
          <rect x={70 + i * 24} y={150 - h} width="16" height={h} fill={`url(#${p}-gv)`} />
          <path d={`M${86 + i * 24} ${150 - h} l5 -4 v${h} l-5 4 Z`} fill={`url(#${p}-gs)`} />
        </g>
      ))}
      <g transform="translate(204 92)">
        <circle r="54" fill={`url(#${p}-g)`} />
        <circle r="42" fill="#fffaf0" />
        <circle r="30" fill={`url(#${p}-gv)`} />
        <circle r="18" fill="#fffaf0" />
        <circle r="8" fill="#b48a45" />
      </g>
      <path d="M268 36 L208 90" stroke="#7a5418" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M268 36 L282 30 L276 44 Z M268 36 L262 22 L276 30 Z" fill={`url(#${p}-g)`} />
      <path d="M212 86 L204 92 L208 82 Z" fill="#7a5418" />
      <path d="M66 98 L98 82 L120 88 L150 64" fill="none" stroke="#10b981" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M142 62 L152 63 L149 73" fill="none" stroke="#10b981" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

// خدمة العملاء: فقاعتا محادثة ذهبيتان ونجوم تقييم
function Service({ p }: { p: string }) {
  return (
    <g>
      <ellipse cx="160" cy="160" rx="112" ry="8" fill={`url(#${p}-shadow)`} />
      <path d="M86 50 H196 A 14 14 0 0 1 210 64 V108 A 14 14 0 0 1 196 122 H122 L100 142 L104 122 H86 A 14 14 0 0 1 72 108 V64 A 14 14 0 0 1 86 50 Z" fill={`url(#${p}-g)`} />
      <path d="M92 70 H186 M92 86 H170 M92 102 H150" stroke="#fff6d8" strokeWidth="5" strokeLinecap="round" opacity="0.8" />
      <path d="M182 92 H254 A 12 12 0 0 1 266 104 V136 A 12 12 0 0 1 254 148 H246 L250 162 L232 148 H182 A 12 12 0 0 1 170 136 V104 A 12 12 0 0 1 182 92 Z" fill="#fffaf0" stroke={`url(#${p}-gv)`} strokeWidth="2.4" />
      {[192, 214, 236].map((x) => (
        <path key={x} d={`M${x + 8} 110 l2.6 5.4 5.9 0.8 -4.3 4.1 1 5.8 -5.2 -2.8 -5.2 2.8 1 -5.8 -4.3 -4.1 5.9 -0.8 Z`} fill={`url(#${p}-gv)`} />
      ))}
    </g>
  );
}

export default function SectionArt({ kind, bubble }: { kind: ArtKind; bubble?: string }) {
  const p = `art-${kind}`;
  return (
    <svg viewBox={kind === "requests" ? "14 22 292 166" : "0 0 320 200"} preserveAspectRatio="xMidYMax meet" className="ngs-art" overflow="visible" aria-hidden="true">
      <Defs p={p} />
      <Dunes p={p} />
      {kind === "clients" && <Clients p={p} />}
      {kind === "requests" && <Requests p={p} bubble={bubble} />}
      {kind === "accounts" && <Accounts p={p} />}
      {kind === "employees" && <Employees p={p} />}
      {kind === "attendance" && <Attendance p={p} />}
      {kind === "admin-affairs" && <AdminAffairs p={p} />}
      {kind === "pr" && <Pr p={p} />}
      {kind === "executive" && <Executive p={p} />}
      {kind === "settings" && <Settings p={p} />}
      {kind === "support" && <Support p={p} />}
      {kind === "marketing" && <Marketing p={p} />}
      {kind === "service" && <Service p={p} />}
    </svg>
  );
}
