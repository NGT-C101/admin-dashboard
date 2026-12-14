"use client";

// زر «نسخ البيانات»: ينسخ نصاً جاهزاً للإرسال
import { Check, Copy } from "lucide-react";
import { useState } from "react";

export default function CopyText({ text, label = "نسخ البيانات", className }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={className ?? "inline-flex items-center gap-1.5 rounded-full border border-[#c9a45c]/50 px-3 py-1 text-xs text-[#f3dfa6] hover:bg-[#c9a45c]/10"}
      onClick={async () => { await navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000); }}>
      {done ? <Check size={className ? 18 : 14} /> : <Copy size={className ? 18 : 14} />} {done ? "تم النسخ" : label}
    </button>
  );
}
