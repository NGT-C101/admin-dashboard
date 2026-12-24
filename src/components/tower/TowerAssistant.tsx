"use client";

// «اطلب تحليل فوزي» في برج المراقبة: تحليل داخلي للمؤشرات المجمّعة (بلا أسماء ولا مبالغ)
import { useState, useTransition } from "react";
import { Bot, Copy, Loader2, Sparkles } from "lucide-react";
import { askTowerAnalysis } from "@/app/(dashboard)/requests/tower/ai-actions";

export default function TowerAssistant({ client, p }: { client?: string; p?: string }) {
  const [pending, start] = useTransition();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const run = () => {
    setError(""); setCopied(false);
    start(async () => {
      const r = await askTowerAnalysis({ client, p });
      if (r.left != null) setLeft(r.left);
      if (r.error) { setError(r.error); return; }
      setText(r.text ?? "");
    });
  };
  return (
    <section className="nx-card rounded-[20px] p-5" aria-label="تحليل فوزي">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-11 place-items-center rounded-2xl bg-gradient-to-b from-[var(--id-gold)] to-[#8a6a2c] text-[#1a1206]" aria-hidden="true"><Bot size={22} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="nx-h text-lg font-bold">المساعد الذكي لتحليل المعاملات</h2>
          <p className="nx-muted text-xs">يحلّل فوزي مؤشرات هذه الصفحة (نسب وأعداد فقط، دون أسماء أو مبالغ، والمعاملات السرية مستبعدة) ويقترح أولويات الأسبوع.</p>
        </div>
        <button type="button" onClick={run} disabled={pending} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-b from-[var(--id-gold-hi)] to-[var(--id-gold)] px-4 py-2 text-sm font-bold text-[#1a1206] shadow disabled:opacity-60">
          {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
          {text ? "تحديث التحليل" : "اطلب تحليل فوزي"}
        </button>
      </div>
      {error && <p className="mt-3 rounded-xl border border-[#e76624]/50 bg-[#e76624]/10 p-3 text-sm" role="alert">{error}</p>}
      {pending && !text && <p className="nx-muted mt-3 text-sm" role="status">جارٍ التحليل…</p>}
      {text && (
        <div className="mt-4 rounded-2xl border border-[var(--id-gold)]/30 bg-black/10 p-4">
          <p className="whitespace-pre-line text-[15px] leading-8">{text}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
            <button type="button" onClick={() => { navigator.clipboard?.writeText(text); setCopied(true); }} className="inline-flex items-center gap-1 nx-link"><Copy size={13} aria-hidden="true" /> {copied ? "تم النسخ" : "نسخ"}</button>
            <span className="nx-muted">تحليل آلي للاسترشاد؛ القرار للإدارة بعد التحقق.{left != null && ` — متبقٍ لك اليوم: ${left}`}</span>
          </div>
        </div>
      )}
    </section>
  );
}
