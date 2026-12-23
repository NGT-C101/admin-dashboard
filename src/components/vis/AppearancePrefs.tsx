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

type Fs = "md" | "lg" | "xl";
type Density = "comfy" | "compact";
const FS: { key: Fs; label: string; size: number }[] = [{ key: "md", label: "عادي", size: 14 }, { key: "lg", label: "كبير", size: 16 }, { key: "xl", label: "أكبر", size: 18 }];

export default function AppearancePrefs() {
  const [fs, setFs] = useState<Fs>("md");
  const [density, setDensity] = useState<Density>("comfy");
  const [palette, setPalette] = useState<Palette>("classic");
  const [mode, setMode] = useState<Mode>("dark");
  const [sound, setSound] = useState(false);
  useEffect(() => {
    const d = document.documentElement;
    setPalette((d.dataset.palette as Palette) || "classic");
    setMode(d.dataset.themeMode === "auto" ? "auto" : d.dataset.theme === "light" ? "light" : "dark");
    try { setSound(localStorage.getItem(SOUND_KEY) === "on"); } catch {}
    setFs((d.dataset.fs as Fs) || "md");
    setDensity(d.dataset.density === "compact" ? "compact" : "comfy");
  }, []);
  const pickFs = (v: Fs) => {
    const d = document.documentElement;
    if (v === "md") delete d.dataset.fs; else d.dataset.fs = v;
    try { localStorage.setItem("ngt-fs", v); } catch {}
    setFs(v);
  };
  const pickDensity = (v: Density) => {
    const d = document.documentElement;
    if (v === "comfy") delete d.dataset.density; else d.dataset.density = v;
    try { localStorage.setItem("ngt-density", v); } catch {}
    setDensity(v);
  };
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
      <div>
        <p className="mb-2 text-sm font-semibold">حجم الخط</p>
        <div role="group" aria-label="حجم الخط" className="flex flex-wrap gap-2">
          {FS.map((f) => (
            <button key={f.key} type="button" aria-pressed={fs === f.key} onClick={() => pickFs(f.key)}
              className={fs === f.key ? "btn-primary !py-2" : "btn-secondary !py-2"}><span style={{ fontSize: f.size, lineHeight: 1 }} aria-hidden="true">أ</span> {f.label}</button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm font-semibold">كثافة الجداول</p>
        <div role="group" aria-label="كثافة الجداول" className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={density === "comfy"} onClick={() => pickDensity("comfy")} className={density === "comfy" ? "btn-primary !py-2" : "btn-secondary !py-2"}>مريح</button>
          <button type="button" aria-pressed={density === "compact"} onClick={() => pickDensity("compact")} className={density === "compact" ? "btn-primary !py-2" : "btn-secondary !py-2"}>مضغوط — صفوف أكثر في الشاشة</button>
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
