"use client";

// زر الوضع: فاتح / داكن / تلقائي حسب إعداد الجهاز (يُحفظ على الجهاز)
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { Monitor, Moon, Sun } from "lucide-react";

type Mode = "dark" | "light" | "auto";
const sysTheme = () => (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");

export default function ThemeToggle() {
  const [mode, setMode] = useState<Mode>("dark");
  useEffect(() => {
    const d = document.documentElement;
    setMode(d.dataset.themeMode === "auto" ? "auto" : d.dataset.theme === "light" ? "light" : "dark");
  }, []);
  // في الوضع التلقائي: يتبع الجهاز لحظياً لو تغيّر (مثلاً الوضع الليلي التلقائي في الجوال)
  useEffect(() => {
    if (mode !== "auto") return;
    const mq = matchMedia("(prefers-color-scheme: light)");
    const on = () => { document.documentElement.dataset.theme = sysTheme(); };
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [mode]);
  const apply = (m: Mode) => {
    const d = document.documentElement;
    d.dataset.theme = m === "auto" ? sysTheme() : m;
    if (m === "auto") d.dataset.themeMode = "auto"; else delete d.dataset.themeMode;
    try { localStorage.setItem("ngt-theme", m); } catch {}
    setMode(m);
  };
  // التبديل بدائرة تتسع من مكان الضغط (حيث يدعمها المتصفح، وبلا حركة مع «تقليل الحركة»)
  const set = (m: Mode, e: React.MouseEvent) => {
    if (m === mode) return;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce";
    const changes = (m === "auto" ? sysTheme() : m) !== (document.documentElement.dataset.theme === "light" ? "light" : "dark");
    if (!doc.startViewTransition || reduce || !changes) return apply(m);
    const x = e.clientX || innerWidth / 2, y = e.clientY || 0;
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const vt = doc.startViewTransition(() => flushSync(() => apply(m)));
    vt.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 480, easing: "cubic-bezier(.4,0,.2,1)", pseudoElement: "::view-transition-new(root)" },
      );
    }).catch(() => {});
  };
  return (
    <div role="group" aria-label="الوضع" className="flex items-center gap-0.5 rounded-full border border-white/12 bg-white/5 p-1">
      {([["light", Sun, "الوضع الفاتح"], ["dark", Moon, "الوضع الداكن"], ["auto", Monitor, "تلقائي حسب الجهاز"]] as const).map(([m, Icon, label]) => (
        <button key={m} type="button" onClick={(e) => set(m, e)} aria-pressed={mode === m} aria-label={label} title={label}
          className={`size-8 rounded-full flex items-center justify-center transition-colors ${m === "auto" ? "hidden sm:flex" : ""} ${mode === m ? "bg-gradient-to-b from-gold-200 to-gold-500 text-navy-950" : "text-navy-200 hover:text-white"}`}>
          <Icon size={15} />
        </button>
      ))}
    </div>
  );
}
