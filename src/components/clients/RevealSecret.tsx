"use client";

// زر «إظهار» لقيمة محفوظة: تُجلب من الخادم عند الطلب فقط، وتختفي بعد 30 ثانية، ولا تُحفظ في الصفحة
import { useEffect, useState, useTransition } from "react";
import { Copy, Eye, EyeOff, Loader2 } from "lucide-react";
import { revealCredential } from "@/app/(dashboard)/clients/vault-actions";

const HIDE_AFTER = 30;

export default function RevealSecret({ id, field, label }: { id: string; field: "username" | "secret" | "phone"; label: string }) {
  const [value, setValue] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!value) return;
    if (left <= 0) { setValue(null); setCopied(false); return; }
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [value, left]);

  function show() {
    setError("");
    start(async () => {
      const r = await revealCredential(id, field);
      if (r.error) { setError(r.error); return; }
      setValue(r.value ?? ""); setLeft(HIDE_AFTER);
    });
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <span className="text-[11px] text-[#9fb0bd]">{label}:</span>
      {value != null ? (
        <>
          <code dir="ltr" className="select-all rounded-md bg-black/30 px-2 py-0.5 font-mono text-sm text-[var(--id-gold-hi)]">{value}</code>
          <button type="button" onClick={() => navigator.clipboard?.writeText(value).then(() => setCopied(true))} className="rounded-md p-1 text-[#c8d3dc] hover:bg-white/10" aria-label={`نسخ ${label}`}><Copy size={14} /></button>
          <button type="button" onClick={() => setValue(null)} className="rounded-md p-1 text-[#c8d3dc] hover:bg-white/10" aria-label={`إخفاء ${label}`}><EyeOff size={14} /></button>
          <span className="text-[10px] text-[#9fb0bd]" aria-live="polite">{copied ? "نُسخ · " : ""}يختفي بعد {left} ث</span>
        </>
      ) : (
        <>
          <span className="font-mono text-sm tracking-widest text-[#7d8f9c]" aria-hidden="true">••••••••</span>
          <button type="button" disabled={pending} onClick={show} className="inline-flex items-center gap-1 rounded-md border border-[var(--id-gold)]/40 px-2 py-0.5 text-[11px] text-[var(--id-gold-hi)] hover:bg-[var(--id-gold)]/10">
            {pending ? <Loader2 size={12} className="animate-spin" /> : <Eye size={12} />} إظهار
          </button>
        </>
      )}
      {error && <span className="text-[11px] text-rose-300">{error}</span>}
    </div>
  );
}
