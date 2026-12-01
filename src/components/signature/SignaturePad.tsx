"use client";

// لوحة رسم التوقيع بالإصبع أو الماوس أو القلم — تحفظ صورة PNG شفافة
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { Eraser, PenLine } from "lucide-react";
import { saveMySignature } from "@/app/(dashboard)/me/signature-actions";

export default function SignaturePad({ hasSignature }: { hasSignature: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [empty, setEmpty] = useState(true);
  const [state, action, pending] = useActionState(saveMySignature, undefined);
  // تبقى اللوحة مفتوحة بعد الحفظ حتى تظهر رسالة النجاح
  const [open, setOpen] = useState(!hasSignature);

  // دقة عالية على الشاشات الحادة
  useEffect(() => {
    if (!open) return;
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    c.width = r.width * dpr; c.height = r.height * dpr;
    const ctx = c.getContext("2d")!;
    ctx.scale(dpr, dpr);
    ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#0b1733";
  }, [open]);
  useEffect(() => { if (state?.success && canvas.current) clear(); }, [state]);

  const pos = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const down = (e: React.PointerEvent) => { e.preventDefault(); canvas.current!.setPointerCapture(e.pointerId); drawing.current = true; last.current = pos(e); };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current || !last.current) return;
    const ctx = canvas.current!.getContext("2d")!;
    const p = pos(e);
    ctx.lineWidth = e.pointerType === "pen" ? 1.8 + (e.pressure || 0.5) * 2.8 : 3.2;
    ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y);
    const mx = (last.current.x + p.x) / 2, my = (last.current.y + p.y) / 2;
    ctx.quadraticCurveTo(last.current.x, last.current.y, mx, my); ctx.lineTo(p.x, p.y); ctx.stroke();
    last.current = p; setEmpty(false);
  };
  const up = () => { drawing.current = false; last.current = null; };
  function clear() {
    const c = canvas.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setEmpty(true);
  }
  // قصّ الفراغ حول التوقيع حتى يظهر بحجم واضح في الأختام والنماذج
  const trimmed = () => {
    const c = canvas.current!;
    const { width: w, height: h } = c;
    const px = c.getContext("2d")!.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return c.toDataURL("image/png");
    const pad = Math.round(Math.max(w, h) * 0.02);
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
    const out = document.createElement("canvas");
    out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    out.getContext("2d")!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out.toDataURL("image/png");
  };
  const save = () => {
    const fd = new FormData();
    fd.set("image", trimmed());
    startTransition(() => action(fd));
  };

  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="btn-secondary"><PenLine size={15} /> رسم توقيع جديد</button>;
  }
  return (
    <div className="space-y-3">
      <div className="relative">
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} onPointerCancel={up}
          className="h-44 w-full touch-none cursor-crosshair rounded-2xl border-2 border-dashed border-neutral-300 bg-white"
          role="img" aria-label="لوحة رسم التوقيع" />
        {empty && <span className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-neutral-400"><span className="flex items-center gap-1.5"><PenLine size={16} /> ارسم توقيعك هنا بالإصبع أو الماوس</span></span>}
        <span className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-neutral-300" aria-hidden="true" />
      </div>
      <div aria-live="polite">
        {state?.error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-600">{state.error}</p>}
        {state?.success && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm font-medium text-emerald-800">{state.success}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={save} disabled={empty || pending} className="btn-success">{pending ? "جارٍ الحفظ…" : hasSignature ? "حفظ التوقيع الجديد" : "حفظ توقيعي"}</button>
        <button type="button" onClick={clear} disabled={empty} className="btn-secondary"><Eraser size={15} /> مسح</button>
      </div>
    </div>
  );
}
