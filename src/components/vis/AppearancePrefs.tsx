"use client";

// «المظهر»: ثيم الألوان، الوضع (فاتح/داكن/تلقائي)، والأصوات — كلها محفوظة على هذا الجهاز
import { useEffect, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { SOUND_KEY, playSound } from "@/lib/sound";

type Palette = "classic" | "sand" | "contrast";
type Mode = "dark" | "light" | "auto";

const PALETTES: { key: Palette; label: string; hint: string; sw: [string, string, string] }[] = [
  { key: "classic", label: "كحلي كلاسيك", hint: "الهوية الأساسية للمنصة", sw: ["#0c1734", "#e9c46a", "#eceef7"] },
  { key: "sand", label: "رملي", hint: "ألوان دافئة مريحة للعين", sw: ["#2f2416", "#c39646", "#f6efe2"] },
  { key: "contrast", label: "تباين عالٍ", hint: "نص أوضح لضعاف النظر", sw: ["#000000", "#ffbf00", "#ffffff"] },
];
const MODES: { key: Mode; label: string }[] = [
  { key: "dark", label: "داكن" }, { key: "light", label: "فاتح" }, { key: "auto", label: "تلقائي حسب الجهاز" },
];

export default function AppearancePrefs() {
  const [palette, setPalette] = useState<Palette>("classic");
  const [mode, setMode] = useState<Mode>("dark");
  const [sound, setSound] = useState(false);
  useEffect(() => {
    const d = document.documentElement;
    setPalette((d.dataset.palette as Palette) || "classic");
    setMode(d.dataset.themeMode === "auto" ? "auto" : d.dataset.theme === "light" ? "light" : "dark");
    try { setSound(localStorage.getItem(SOUND_KEY) === "on"); } catch {}
  }, []);
  const pickPalette = (p: Palette) => {
    const d = document.documentElement;
    if (p === "classic") delete d.dataset.palette; else d.dataset.palette = p;
    try { localStorage.setItem("ngt-palette", p); } catch {}
    setPalette(p);
  };
  const pickMode = (m: Mode) => {
    const d = document.documentElement;
    d.dataset.theme = m === "auto" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : m;
    if (m === "auto") d.dataset.themeMode = "auto"; else delete d.dataset.themeMode;
    try { localStorage.setItem("ngt-theme", m); } catch {}
    setMode(m);
  };
  const toggleSound = () => {
    const next = !sound;
    try { localStorage.setItem(SOUND_KEY, next ? "on" : "off"); } catch {}
    setSound(next);
    if (next) playSound("done", true);
  };
  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-sm font-semibold">ثيم الألوان</p>
        <div className="ap-grid">
          {PALETTES.map((p) => (
            <button key={p.key} type="button" className="ap-opt" aria-pressed={palette === p.key} onClick={() => pickPalette(p.key)}>
              <span className="ap-sw" aria-hidden="true">{p.sw.map((c) => <i key={c} style={{ background: c }} />)}</span>
              {p.label}
              <small>{p.hint}</small>
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm font-semibold">الوضع</p>
        <div role="group" aria-label="الوضع" className="flex flex-wrap gap-2">
          {MODES.map((m) => (
            <button key={m.key} type="button" aria-pressed={mode === m.key} onClick={() => pickMode(m.key)}
              className={mode === m.key ? "btn-primary !py-2" : "btn-secondary !py-2"}>{m.label}</button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">أصوات خفيفة</p>
          <p className="text-xs text-neutral-500">نغمة قصيرة عند الإنجاز ووصول إشعار جديد — مقفولة افتراضياً.</p>
        </div>
        <button type="button" role="switch" aria-checked={sound} onClick={toggleSound} className={sound ? "btn-primary !py-2" : "btn-secondary !py-2"}>
          {sound ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />} {sound ? "مفعّلة" : "مقفولة"}
        </button>
      </div>
    </div>
  );
}
