"use client";

// زر الوضع الفاتح / الداكن (يُحفظ على الجهاز)
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { Moon, Sun } from "lucide-react";

export default function ThemeToggle() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  }, []);
  const apply = (t: "dark" | "light") => {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("ngt-theme", t); } catch {}
    setTheme(t);
  };
  // التبديل بدائرة تتسع من مكان الضغط (حيث يدعمها المتصفح، وبلا حركة مع «تقليل الحركة»)
  const set = (t: "dark" | "light", e: React.MouseEvent) => {
    if (t === theme) return;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce";
    if (!doc.startViewTransition || reduce) return apply(t);
    const x = e.clientX || innerWidth / 2, y = e.clientY || 0;
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const vt = doc.startViewTransition(() => flushSync(() => apply(t)));
    vt.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 480, easing: "cubic-bezier(.4,0,.2,1)", pseudoElement: "::view-transition-new(root)" },
      );
    }).catch(() => {});
  };
  return (
    <div role="group" aria-label="الوضع" className="flex items-center gap-0.5 rounded-full border border-white/12 bg-white/5 p-1">
      {([["light", Sun, "الوضع الفاتح"], ["dark", Moon, "الوضع الداكن"]] as const).map(([t, Icon, label]) => (
        <button key={t} type="button" onClick={(e) => set(t, e)} aria-pressed={theme === t} aria-label={label} title={label}
          className={`size-8 rounded-full flex items-center justify-center transition-colors ${theme === t ? "bg-gradient-to-b from-gold-200 to-gold-500 text-navy-950" : "text-navy-200 hover:text-white"}`}>
          <Icon size={15} />
        </button>
      ))}
    </div>
  );
}
