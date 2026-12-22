"use client";

// الأرقام الكبيرة في المؤشرات:
// - تعدّ من الصفر إلى قيمتها عند فتح الصفحة (مرة لكل صفحة)
// - وإذا تغيّرت قيمتها بعد حفظ أو تحديث، تومض أخضر (زادت) أو أحمر (نقصت)
// الخادم يرسم القيمة النهائية؛ هذا تحسين بصري فقط، ويتوقف مع «تقليل الحركة»
import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";
import { formatLike, splitNumber } from "@/lib/countup";

const SELECTOR = ".app-shell main :is(.stat-value, .nx-big, [data-countup])";
const DURATION = 750;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce";

function flash(el: HTMLElement, up: boolean) {
  el.classList.remove("fx-up", "fx-down");
  void el.offsetWidth;
  el.classList.add(up ? "fx-up" : "fx-down");
}

export default function CountUpAll() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    if (reduced()) return;
    const values = new WeakMap<HTMLElement, number>();
    const jobs: { node: Text; final: string; last: string; p: NonNullable<ReturnType<typeof splitNumber>> }[] = [];
    document.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => {
      // عنصر نصّي بسيط فقط (بلا عناصر داخلية)
      if (el.childElementCount || el.childNodes.length !== 1) return;
      const node = el.firstChild as Text;
      const p = splitNumber(node.data);
      if (!p) return;
      values.set(el, p.value);
      if (el.dataset.counted) return;
      el.dataset.counted = "1";
      const last = formatLike(0, p);
      jobs.push({ node, final: node.data, last, p });
      node.data = last;
    });

    let raf = 0;
    let counting = jobs.length > 0;
    if (counting) {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / DURATION);
        const k = 1 - Math.pow(1 - t, 3);
        for (const j of jobs) {
          if (j.node.data !== j.last) continue; // تغيّر النص من React أثناء العدّ: نتركه
          j.last = t < 1 ? formatLike(j.p.value * k, j.p) : j.final;
          j.node.data = j.last;
        }
        if (t < 1) raf = requestAnimationFrame(tick); else counting = false;
      };
      raf = requestAnimationFrame(tick);
    }

    // تغيّر القيمة بعد التحديث
    const main = document.querySelector(".app-shell main");
    const obs = new MutationObserver((muts) => {
      if (counting) return;
      const seen = new Set<HTMLElement>();
      for (const m of muts) {
        const host = (m.target.nodeType === 1 ? (m.target as Element) : m.target.parentElement)?.closest<HTMLElement>(SELECTOR.replace(".app-shell main ", ""));
        if (host) seen.add(host);
      }
      seen.forEach((el) => {
        const p = splitNumber(el.textContent ?? "");
        if (!p) return;
        const before = values.get(el);
        values.set(el, p.value);
        if (before !== undefined && before !== p.value) flash(el, p.value > before);
      });
    });
    if (main) obs.observe(main, { subtree: true, characterData: true, childList: true });

    return () => {
      obs.disconnect();
      cancelAnimationFrame(raf);
      for (const j of jobs) if (j.node.data === j.last) j.node.data = j.final;
    };
  }, [pathname]);
  return null;
}
