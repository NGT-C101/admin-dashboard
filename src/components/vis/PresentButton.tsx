"use client";

// «وضع العرض»: يملأ الشاشة ويخفي القائمة والشريط العلوي — للاجتماعات. Esc للخروج.
import { useEffect, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";

export default function PresentButton() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const d = document.documentElement;
    if (on) d.dataset.present = "1"; else delete d.dataset.present;
    const onFs = () => { if (!document.fullscreenElement) setOn(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOn(false); };
    document.addEventListener("fullscreenchange", onFs);
    document.addEventListener("keydown", onKey);
    return () => { delete d.dataset.present; document.removeEventListener("fullscreenchange", onFs); document.removeEventListener("keydown", onKey); };
  }, [on]);
  const toggle = async () => {
    const next = !on;
    setOn(next);
    try {
      if (next && !document.fullscreenElement) await document.documentElement.requestFullscreen?.();
      if (!next && document.fullscreenElement) await document.exitFullscreen();
    } catch { /* المتصفح رفض ملء الشاشة: يكفي إخفاء الإطار */ }
  };
  return (
    <button type="button" onClick={toggle} className="btn-secondary present-btn print:hidden" aria-pressed={on}>
      {on ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />} {on ? "إنهاء العرض" : "وضع العرض"}
    </button>
  );
}
