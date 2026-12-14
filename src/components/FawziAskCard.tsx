"use client";

// بطاقة «اسأل فوزي» عامة لطلب واحد يعيد نصاً (ملخص العميل، قراءة التقرير الأسبوعي، …): زر ← نص ← نسخ وتقييم
import { useState, useTransition } from "react";
import { Bot, Copy, Loader2, RotateCcw, ThumbsDown, ThumbsUp } from "lucide-react";
import { rateFawzi } from "@/app/(dashboard)/fawzi-actions";
import type { FawziReply } from "@/lib/fawzi-run";
import { FAWZI_NAME } from "@/lib/fawzi-labels";

export default function FawziAskCard({ title, label, busyText, hint, run }: {
  title: string; // عنوان البطاقة
  label: string; // نص الزر
  busyText: string; // أثناء الانتظار
  hint?: string;
  run: () => Promise<FawziReply>;
}) {
  const [pending, start] = useTransition();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [logId, setLogId] = useState<string | null>(null);
  const [rating, setRating] = useState(0);
  const [copied, setCopied] = useState(false);

  function ask() {
    setError(""); setCopied(false); setRating(0);
    start(async () => {
      const r = await run();
      if (r.left != null) setLeft(r.left);
      if (r.error) { setError(r.error); return; }
      setText(r.text ?? ""); setLogId(r.logId ?? null);
    });
  }
  function rate(v: number) {
    const next = rating === v ? 0 : v;
    setRating(next);
    if (logId) void rateFawzi(logId, next);
  }
  const btn = "btn-secondary !py-1.5 !text-xs";

  return (
    <div className="card p-5">
      <h2 className="flex items-center gap-2 font-semibold"><Bot size={16} /> {FAWZI_NAME}: {title}</h2>
      {hint && !text && <p className="mt-1 text-xs text-neutral-500">{hint}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={pending} onClick={ask} className={text ? btn : `${btn} justify-center`}>
          {pending ? <Loader2 size={13} className="animate-spin" /> : text ? <RotateCcw size={13} /> : <Bot size={13} />} {text ? "حدّث" : label}
        </button>
        {left != null && <span className="text-[11px] text-neutral-400">المتبقي لك اليوم: {left}</span>}
      </div>
      {pending && <p className="mt-3 text-xs text-neutral-500">{busyText}</p>}
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      {text && !pending && (
        <div className="mt-3 border-t border-neutral-100 pt-3">
          <div className="whitespace-pre-line text-sm leading-7" dir="auto">{text}</div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" className={btn} onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true))}><Copy size={13} /> {copied ? "تم النسخ" : "نسخ"}</button>
            <button type="button" onClick={() => rate(1)} className={`rounded-lg p-1.5 hover:bg-neutral-100 ${rating === 1 ? "text-emerald-600" : "text-neutral-400"}`} aria-label="مفيد" title="مفيد"><ThumbsUp size={14} /></button>
            <button type="button" onClick={() => rate(-1)} className={`rounded-lg p-1.5 hover:bg-neutral-100 ${rating === -1 ? "text-red-600" : "text-neutral-400"}`} aria-label="غير مفيد" title="غير مفيد"><ThumbsDown size={14} /></button>
            <span className="text-[11px] text-neutral-500">قد يخطئ المساعد؛ تحقق قبل الاعتماد.</span>
          </div>
        </div>
      )}
    </div>
  );
}
