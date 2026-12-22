"use client";

// الجوال: سحب بطاقة الصف (الجداول المعروضة كبطاقات) يميناً أو يساراً يفتحها — مثل تطبيقات الجوال
import { useEffect } from "react";
import { useRouter } from "next/navigation";

const OPEN_AT = 90; // المسافة اللازمة للفتح (px)

export default function SwipeRows() {
  const router = useRouter();
  useEffect(() => {
    if (!matchMedia("(pointer: coarse)").matches) return;
    let row: HTMLElement | null = null;
    let href = "";
    let x0 = 0, y0 = 0, dx = 0;
    let mode: "?" | "h" | "v" = "?";
    let buzzed = false;

    const reset = (el: HTMLElement) => {
      el.classList.remove("fx-swiping");
      el.style.transform = "";
      el.style.removeProperty("--sw");
    };
    const onStart = (e: TouchEvent) => {
      row = null;
      if (innerWidth >= 1024 || e.touches.length !== 1) return;
      const t = e.target as Element;
      if (t.closest("input, select, textarea, button, label, [contenteditable]")) return;
      // حاوية تتمرر أفقياً فعلاً: نترك السحب لها
      const sc = t.closest<HTMLElement>(".overflow-x-auto, .overflow-auto");
      if (sc && sc.scrollWidth > sc.clientWidth + 2) return;
      const tr = t.closest<HTMLElement>("table.rt tbody tr");
      const a = tr?.querySelector<HTMLAnchorElement>("a[href^='/']");
      if (!tr || !a) return;
      row = tr; href = a.getAttribute("href")!;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; mode = "?"; buzzed = false;
    };
    const onMove = (e: TouchEvent) => {
      if (!row) return;
      const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
      if (mode === "?") {
        if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
        mode = Math.abs(mx) > Math.abs(my) * 1.4 ? "h" : "v";
        if (mode === "v") { row = null; return; }
        row.classList.add("fx-swiping");
      }
      dx = mx;
      const pull = Math.sign(dx) * Math.min(Math.abs(dx) * 0.6, 120);
      row.style.transform = `translateX(${pull}px)`;
      const p = Math.min(1, Math.abs(dx) / OPEN_AT);
      row.style.setProperty("--sw", String(p));
      if (p >= 1 && !buzzed) { buzzed = true; navigator.vibrate?.(8); }
    };
    const onEnd = () => {
      const el = row;
      row = null;
      if (!el || mode !== "h") return;
      if (Math.abs(dx) >= OPEN_AT) {
        el.classList.add("fx-swipe-open");
        router.push(href);
        setTimeout(() => { el.classList.remove("fx-swipe-open"); reset(el); }, 400);
      } else reset(el);
    };
    addEventListener("touchstart", onStart, { passive: true });
    addEventListener("touchmove", onMove, { passive: true });
    addEventListener("touchend", onEnd);
    addEventListener("touchcancel", onEnd);
    return () => {
      removeEventListener("touchstart", onStart);
      removeEventListener("touchmove", onMove);
      removeEventListener("touchend", onEnd);
      removeEventListener("touchcancel", onEnd);
    };
  }, [router]);
  return null;
}
