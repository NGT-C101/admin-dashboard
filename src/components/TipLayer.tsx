"use client";

// تلميح أنيق (كحلي وذهبي) بدل التلميح الأبيض الافتراضي للمتصفح، لكل عنصر عليه title داخل المنصة
// يُنقل نص title مؤقتاً أثناء المرور (حتى لا يظهر التلميحان معاً) ثم يُعاد كما كان — قارئ الشاشة لا يتأثر
import { useEffect, useRef, useState } from "react";

type Tip = { text: string; x: number; y: number; below: boolean };

export default function TipLayer() {
  const [tip, setTip] = useState<Tip | null>(null);
  const cur = useRef<{ el: HTMLElement; title: string } | null>(null);
  const timer = useRef(0);

  useEffect(() => {
    const restore = () => {
      clearTimeout(timer.current);
      if (cur.current) { cur.current.el.setAttribute("title", cur.current.title); cur.current = null; }
      setTip(null);
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = (e.target as Element | null)?.closest?.<HTMLElement>(".app-shell [title]");
      if (!el || el === cur.current?.el) return;
      if (el.closest("svg")) return; // عناصر الرسوم لها تلميحاتها
      restore();
      const title = el.getAttribute("title") ?? "";
      if (!title.trim()) return;
      cur.current = { el, title };
      el.removeAttribute("title");
      timer.current = window.setTimeout(() => {
        if (!el.isConnected) return;
        const r = el.getBoundingClientRect();
        const below = r.top < 70;
        setTip({ text: title, x: Math.min(Math.max(r.left + r.width / 2, 90), innerWidth - 90), y: below ? r.bottom + 8 : r.top - 8, below });
      }, 350);
    };
    const out = (e: PointerEvent) => {
      if (!cur.current) return;
      const to = e.relatedTarget as Node | null;
      if (to && cur.current.el.contains(to)) return;
      restore();
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    addEventListener("scroll", restore, { passive: true, capture: true });
    document.addEventListener("pointerdown", restore);
    return () => {
      restore();
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      removeEventListener("scroll", restore, { capture: true });
      document.removeEventListener("pointerdown", restore);
    };
  }, []);

  if (!tip) return null;
  return (
    <div role="tooltip" className={`ng-tip ${tip.below ? "is-below" : ""}`} style={{ left: tip.x, top: tip.y }}>
      {tip.text}
    </div>
  );
}
