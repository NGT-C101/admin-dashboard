"use client";

// زر الوضع الفاتح / الداكن (يُحفظ على الجهاز)
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export default function ThemeToggle() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  }, []);
  const set = (t: "dark" | "light") => {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("ngt-theme", t); } catch {}
    setTheme(t);
  };
  return (
    <div role="group" aria-label="الوضع" className="flex items-center gap-0.5 rounded-full border border-white/12 bg-white/5 p-1">
      {([["light", Sun, "الوضع الفاتح"], ["dark", Moon, "الوضع الداكن"]] as const).map(([t, Icon, label]) => (
        <button key={t} type="button" onClick={() => set(t)} aria-pressed={theme === t} aria-label={label} title={label}
          className={`size-8 rounded-full flex items-center justify-center transition-colors ${theme === t ? "bg-gradient-to-b from-gold-200 to-gold-500 text-navy-950" : "text-navy-200 hover:text-white"}`}>
          <Icon size={15} />
        </button>
      ))}
    </div>
  );
}
