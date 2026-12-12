"use client";

// احتفال على الشاشة: قصاصات ملونة + رسالة عند إنجاز معاملة جديدة، أو بلوغ هدف الشهر، أو عيد ميلاد اليوم
import { useEffect, useRef, useState } from "react";

const COLORS = ["#f0d08a", "#338ced", "#00a888", "#e76624", "#ffffff", "#e24d8b"];

function burst(canvas: HTMLCanvasElement, big: boolean) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = (canvas.width = window.innerWidth), H = (canvas.height = window.innerHeight);
  const parts = Array.from({ length: big ? 320 : 160 }, () => ({
    x: W / 2 + (Math.random() - 0.5) * W * 0.6, y: H + 10, vx: (Math.random() - 0.5) * 14, vy: -(12 + Math.random() * (big ? 16 : 11)),
    r: 5 + Math.random() * 7, c: COLORS[Math.floor(Math.random() * COLORS.length)], a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 0.3,
  }));
  const end = performance.now() + (big ? 6000 : 4000);
  const tick = (t: number) => {
    ctx.clearRect(0, 0, W, H);
    for (const p of parts) {
      p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore();
    }
    if (t < end) requestAnimationFrame(tick); else ctx.clearRect(0, 0, W, H);
  };
  requestAnimationFrame(tick);
}

export default function Celebrate({ day, month, doneToday, doneMonth, target, birthdays }: { day: string; month: string; doneToday: number; doneMonth: number; target: number; birthdays: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    const show = (m: string, big: boolean) => {
      setMsg(m); if (ref.current) burst(ref.current, big);
      setTimeout(() => setMsg(null), big ? 9000 : 6000);
    };
    try {
      const prev = JSON.parse(localStorage.getItem("board-done") ?? "null") as { day: string; n: number } | null;
      localStorage.setItem("board-done", JSON.stringify({ day, n: doneToday }));
      const goalKey = `board-goal-${month}`;
      const bdKey = `board-bd-${day}`;
      if (target > 0 && doneMonth >= target && !localStorage.getItem(goalKey)) {
        localStorage.setItem(goalKey, "1");
        show(`🏆 حققنا هدف الشهر: ${doneMonth} معاملة منجزة!`, true);
      } else if (prev && prev.day === day && doneToday > prev.n) {
        const k = doneToday - prev.n;
        show(k > 1 ? `🎉 أُنجزت ${k} معاملات جديدة — أحسنتم!` : "🎉 أُنجزت معاملة جديدة — أحسنتم!", false);
      } else if (birthdays && !localStorage.getItem(bdKey)) {
        localStorage.setItem(bdKey, "1");
        show(`🎂 كل عام وأنت بخير يا ${birthdays.split("|").join(" و")}!`, false);
      }
    } catch { /* التخزين المحلي غير متاح */ }
  }, [day, month, doneToday, doneMonth, target, birthdays]);
  return (
    <>
      <canvas ref={ref} className="pointer-events-none fixed inset-0 z-50" />
      {msg && (
        <div className="fixed inset-x-0 top-1/3 z-50 flex justify-center" style={{ animation: "board-pop .6s cubic-bezier(.2,1.4,.4,1) both" }}>
          <div className="rounded-3xl bg-gradient-to-l from-gold-300 to-amber-200 px-14 py-8 text-center text-5xl font-bold text-[#0b1f33] shadow-2xl">{msg}</div>
        </div>
      )}
    </>
  );
}
