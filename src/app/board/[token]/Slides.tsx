"use client";

// الشرائح المتبدّلة: تظهر شريحة واحدة بانتقال ناعم، مع شريط تقدّم ونقاط بأسماء الشرائح
import { Children, useEffect, useState, type ReactNode } from "react";

export default function Slides({ titles, seconds, children }: { titles: string[]; seconds: number; children: ReactNode }) {
  const slides = Children.toArray(children);
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % slides.length), seconds * 1000);
    return () => clearInterval(t);
  }, [seconds, slides.length]);
  const cur = i % slides.length;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-4 flex items-center gap-3">
        {titles.map((t, k) => (
          <button key={t} type="button" onClick={() => setI(k)} className={`rounded-full px-4 py-1.5 text-base transition ${k === cur ? "bg-gold-300 font-semibold text-[#0b1f33]" : "bg-white/[0.06] text-white/60"}`}>{t}</button>
        ))}
        <div className="ms-auto h-1.5 w-48 overflow-hidden rounded-full bg-white/10">
          <div key={cur} className="h-full rounded-full bg-gold-300" style={{ animation: `board-progress ${seconds}s linear forwards` }} />
        </div>
      </div>
      <div key={cur} className="min-h-0 flex-1" style={{ animation: "board-in .7s ease-out both" }}>{slides[cur]}</div>
    </div>
  );
}
