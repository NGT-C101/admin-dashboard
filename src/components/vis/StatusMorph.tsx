"use client";

// حركة ناعمة عند تغيّر حالة: لما نص شارة المرحلة/الحالة يتغير بعد حفظ (مثلاً «جارية» ← «مكتملة») تومض الشارة وتكبر لحظة
import { useEffect } from "react";

const SEL = ".stage-badge, .ng-badge, .tx-pill, [data-status]";

export default function StatusMorph() {
  useEffect(() => {
    const main = document.querySelector(".app-shell main");
    if (!main) return;
    const seen = new WeakMap<Element, string>();
    const snap = () => main.querySelectorAll(SEL).forEach((el) => seen.set(el, (el.textContent ?? "").trim()));
    snap();
    let tm = 0;
    const mo = new MutationObserver((list) => {
      const hit = new Set<Element>();
      for (const m of list) {
        const n = m.target.nodeType === 1 ? (m.target as Element) : m.target.parentElement;
        const b = n?.closest(SEL);
        if (b) hit.add(b);
      }
      hit.forEach((b) => {
        const now = (b.textContent ?? "").trim();
        const was = seen.get(b);
        if (was !== undefined && was !== now) {
          b.classList.remove("fx-morph"); void (b as HTMLElement).offsetWidth; b.classList.add("fx-morph");
        }
        seen.set(b, now);
      });
      clearTimeout(tm); tm = window.setTimeout(snap, 300);
    });
    mo.observe(main, { subtree: true, characterData: true, childList: true });
    return () => { mo.disconnect(); clearTimeout(tm); };
  }, []);
  return null;
}
