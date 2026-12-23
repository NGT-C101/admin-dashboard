"use client";

import { useEffect, useState } from "react";
import { Minimize2 } from "lucide-react";

// إشارات الواجهة: (1) وضع التركيز بزر F  (2) عدد الإشعارات غير المقروءة في عنوان التبويب وعلى أيقونته
export default function ShellSignals() {
  const [focus, setFocus] = useState(false);

  useEffect(() => {
    const on = sessionStorage.getItem("ngt-focus") === "1";
    setFocus(on);
    const toggle = () => setFocus((f) => { sessionStorage.setItem("ngt-focus", f ? "0" : "1"); return !f; });
    window.addEventListener("ngt:focus", toggle);
    return () => window.removeEventListener("ngt:focus", toggle);
  }, []);
  useEffect(() => {
    if (focus) document.documentElement.dataset.focus = "1"; else delete document.documentElement.dataset.focus;
  }, [focus]);

  // العدد يُقرأ من زر الجرس (نفس مصدر الإشعارات) ويُحدَّث عند تغيّره
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const orig = link?.href;
    let last = -1;
    let img: HTMLImageElement | null = null;
    const setTitle = (n: number) => {
      const base = document.title.replace(/^\(\d+\+?\)\s*/, "");
      const want = n > 0 ? `(${n > 99 ? "99+" : n}) ${base}` : base;
      if (document.title !== want) document.title = want; // لا نعيد الكتابة إن لم يتغير (تجنّب حلقة المراقبة)
    };
    const draw = (n: number) => {
      setTitle(n);
      if (n === last) return;
      last = n;
      if (!link || !orig) return;
      if (n === 0) { link.href = orig; return; }
      const paint = () => {
        const c = document.createElement("canvas"); c.width = c.height = 64;
        const g = c.getContext("2d"); if (!g || !img) return;
        g.drawImage(img, 0, 0, 64, 64);
        g.beginPath(); g.arc(48, 16, 15, 0, Math.PI * 2); g.fillStyle = "#e0673f"; g.fill();
        g.lineWidth = 3; g.strokeStyle = "#ffffff"; g.stroke();
        try { link.href = c.toDataURL("image/png"); } catch { /* */ }
      };
      if (img) paint(); else { img = new Image(); img.onload = paint; img.src = orig; }
    };
    const read = () => {
      const b = document.querySelector('button[aria-label^="الإشعارات"]');
      const m = b?.getAttribute("aria-label")?.match(/(\d+)/);
      draw(m ? Number(m[1]) : 0);
    };
    read();
    const mo = new MutationObserver(read);
    const b = document.querySelector('button[aria-label^="الإشعارات"]');
    if (b) mo.observe(b, { attributes: true, attributeFilter: ["aria-label"] });
    // عنوان الصفحة يتغير عند التنقل: نعيد إضافة العدد
    const tmo = new MutationObserver(() => setTitle(Math.max(0, last)));
    const t = document.querySelector("title");
    if (t) tmo.observe(t, { childList: true });
    return () => { mo.disconnect(); tmo.disconnect(); };
  }, []);

  if (!focus) return null;
  return (
    <button type="button" className="focus-pill print:hidden" onClick={() => window.dispatchEvent(new Event("ngt:focus"))}>
      <Minimize2 size={14} aria-hidden="true" /> وضع التركيز — اضغط <kbd className="kb-key !text-[10px]">F</kbd> للخروج
    </button>
  );
}
