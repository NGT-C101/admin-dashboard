"use client";

// مربع رسم التوقيع (بالإصبع أو الفأرة) — يكتب صورة PNG في حقل مخفي عند الرسم
import { useEffect, useRef, useState } from "react";

export default function SignaturePad({ name, label, clearLabel, hint }: { name: string; label: string; clearLabel: string; hint: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [value, setValue] = useState("");
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const strokes = useRef(0);

  useEffect(() => {
    const c = canvas.current!;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    c.width = c.clientWidth * ratio;
    c.height = c.clientHeight * ratio;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#0d1a3d";
  }, []);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true; last.current = pos(e);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return;
    const p = pos(e), ctx = e.currentTarget.getContext("2d")!;
    ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last.current = p; strokes.current++;
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false; last.current = null;
    if (strokes.current > 8) setValue(canvas.current!.toDataURL("image/png")); // نقطة عابرة لا تُعدّ توقيعاً
  };
  const clear = () => {
    const c = canvas.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    strokes.current = 0; setValue("");
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-sm">
        <span className="font-semibold text-neutral-800">{label}</span>
        <button type="button" onClick={clear} className="text-xs font-semibold text-[#0d1a3d] underline">{clearLabel}</button>
      </div>
      <canvas ref={canvas} role="img" aria-label={label}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}
        className="h-40 w-full touch-none rounded-xl border-2 border-dashed border-neutral-300 bg-white" />
      <p className="text-[11px] text-neutral-500">{hint}</p>
      <input type="hidden" name={name} value={value} />
    </div>
  );
}
