"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { Camera } from "lucide-react";
import type { FormState } from "@/lib/forms";

// رفع صورة مع تجهيزها في المتصفح:
// cover = قص مربع (صور الأشخاص) · contain = تصغير دون قص مع الحفاظ على الشفافية (الشعارات)
async function prepare(file: File, mode: "cover" | "contain"): Promise<File> {
  const img = await createImageBitmap(file);
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  if (mode === "cover") {
    const side = Math.min(img.width, img.height), size = Math.min(600, side);
    c.width = c.height = size;
    const sx = (img.width - side) / 2, sy = Math.max(0, (img.height - side) * 0.3);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.88));
    return new File([blob], "photo.jpg", { type: "image/jpeg" });
  }
  const scale = Math.min(1, 512 / Math.max(img.width, img.height));
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/png"));
  return new File([blob], "logo.png", { type: "image/png" });
}

export default function ImageUploader({ action, id, has, mode = "cover", labels = ["إضافة صورة", "تغيير الصورة"] }: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  id: string; has: boolean; mode?: "cover" | "contain"; labels?: [string, string];
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [state, run] = useActionState<FormState, FormData>(action, undefined);
  return (
    <div className="space-y-1">
      <input ref={input} type="file" accept="image/*" className="sr-only" aria-label={labels[0]}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setBusy(true);
          try {
            const fd = new FormData();
            fd.set("id", id);
            fd.set("photo", await prepare(f, mode));
            startTransition(() => run(fd));
          } catch {
            alert("تعذرت قراءة الصورة، يرجى اختيار صورة أخرى");
          } finally {
            setBusy(false);
            if (input.current) input.current.value = "";
          }
        }} />
      <button type="button" onClick={() => input.current?.click()} disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-lg bg-white/90 px-2.5 py-1 text-xs font-semibold text-navy-900 shadow hover:bg-white">
        <Camera size={14} /> {busy ? "جارٍ التجهيز…" : has ? labels[1] : labels[0]}
      </button>
      {state?.error && <p className="text-xs text-rose-300">{state.error}</p>}
    </div>
  );
}
