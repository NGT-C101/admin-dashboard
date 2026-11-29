"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { uploadEmployeePhoto } from "@/app/(dashboard)/employees/hr-actions";
import type { FormState } from "@/lib/forms";

// رفع صورة الموظف: تُقص مربعاً من المنتصف وتُصغَّر إلى 600×600 في المتصفح قبل الرفع
async function squareJpeg(file: File): Promise<Blob> {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height);
  const size = Math.min(600, side);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  // تركيز أعلى قليلاً من المنتصف (الوجه غالباً في الأعلى)
  const sx = (img.width - side) / 2, sy = Math.max(0, (img.height - side) * 0.3);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.88));
}

export default function PhotoUploader({ employeeId, hasPhoto }: { employeeId: string; hasPhoto: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [state, action] = useActionState<FormState, FormData>(uploadEmployeePhoto, undefined);
  return (
    <div className="space-y-1">
      <input ref={input} type="file" accept="image/*" className="sr-only" aria-label="اختيار صورة الموظف"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setBusy(true);
          try {
            const blob = await squareJpeg(f);
            const fd = new FormData();
            fd.set("id", employeeId);
            fd.set("photo", new File([blob], "photo.jpg", { type: "image/jpeg" }));
            startTransition(() => action(fd));
          } catch {
            alert("تعذرت قراءة الصورة، يرجى اختيار صورة أخرى");
          } finally {
            setBusy(false);
            if (input.current) input.current.value = "";
          }
        }} />
      <button type="button" onClick={() => input.current?.click()} disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-lg bg-white/90 px-2.5 py-1 text-xs font-semibold text-navy-900 shadow hover:bg-white">
        <Camera size={14} /> {busy ? "جارٍ التجهيز…" : hasPhoto ? "تغيير الصورة" : "إضافة صورة"}
      </button>
      {state?.error && <p className="text-xs text-rose-600">{state.error}</p>}
    </div>
  );
}
