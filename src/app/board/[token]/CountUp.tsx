"use client";

// رقم يعدّ حتى قيمته عند ظهور الشريحة أو تغيّر القيمة
import { useEffect, useRef, useState } from "react";

export default function CountUp({ value, suffix = "", ms = 1200 }: { value: number; suffix?: string; ms?: number }) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now(), a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      setV(Math.round(a + (value - a) * e));
      if (p < 1) raf = requestAnimationFrame(step); else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <span className="tabular-nums">{v}{suffix}</span>;
}
