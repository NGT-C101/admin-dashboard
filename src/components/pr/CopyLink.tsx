"use client";

// رابط مع زر نسخ
import { Check, Copy } from "lucide-react";
import { useState } from "react";

export default function CopyLink({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-xl bg-neutral-50 p-2 ring-1 ring-neutral-200">
      <code className="min-w-0 flex-1 truncate text-xs text-neutral-700" dir="ltr">{url}</code>
      <button
        type="button"
        onClick={async () => { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 2000); }}
        className="btn-secondary !px-2.5 !py-1 text-xs"
        aria-label="نسخ الرابط"
      >
        {done ? <Check size={14} /> : <Copy size={14} />} {done ? "نُسخ" : "نسخ"}
      </button>
    </div>
  );
}

// زر نسخ نص (نص المنشور مثلاً)
export function CopyButton({ text, label = "نسخ النص" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn-secondary !px-2.5 !py-1 text-xs"
      onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000); }}>
      {done ? <Check size={14} /> : <Copy size={14} />} {done ? "نُسخ" : label}
    </button>
  );
}
