"use client";

// الأرقام الكبيرة في المؤشرات تعدّ من الصفر إلى قيمتها عند فتح الصفحة (مرة لكل صفحة)
// الخادم يرسم القيمة النهائية؛ هذا تحسين بصري فقط، ويتوقف مع «تقليل الحركة»
import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";
import { formatLike, splitNumber } from "@/lib/countup";

const SELECTOR = ".app-shell main :is(.stat-value, .nx-big, [data-countup])";
const DURATION = 750;

export default function CountUpAll() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce") return;
    const jobs: { node: Text; final: string; last: string; p: NonNullable<ReturnType<typeof splitNumber>> }[] = [];
    document.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => {
      // عنصر نصّي بسيط فقط (بلا عناصر داخلية)
      if (el.childElementCount || el.childNodes.length !== 1 || el.dataset.counted) return;
      const node = el.firstChild as Text;
      const p = splitNumber(node.data);
      if (!p) return;
      el.dataset.counted = "1";
      const last = formatLike(0, p);
      jobs.push({ node, final: node.data, last, p });
      node.data = last;
    });
    if (!jobs.length) return;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION);
      const k = 1 - Math.pow(1 - t, 3);
      for (const j of jobs) {
        if (j.node.data !== j.last) continue; // تغيّر النص من React أثناء العدّ: نتركه
        j.last = t < 1 ? formatLike(j.p.value * k, j.p) : j.final;
        j.node.data = j.last;
      }
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      for (const j of jobs) if (j.node.data === j.last) j.node.data = j.final;
    };
  }, [pathname]);
  return null;
}
