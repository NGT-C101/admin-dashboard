"use client";

// بطاقة «اسأل فوزي» في صفحة الشكوى: مسودة رد للعميل (تُراجع وتُرسل يدوياً) وتحليل السبب
import { useState, useTransition } from "react";
import { Bot, Copy, Loader2, MessageCircle, MessageSquareReply, SearchCheck } from "lucide-react";
import { type ComplaintMode, askFawziComplaint } from "@/app/(dashboard)/clients/fawzi-complaint-actions";
import { FAWZI_DISCLOSURE, FAWZI_NAME } from "@/lib/fawzi-labels";

export default function FawziComplaintCard({ id, waBase }: { id: string; waBase: string | null }) {
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<ComplaintMode | null>(null);
  const [mode, setMode] = useState<ComplaintMode | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [left, setLeft] = useState<number | null>(null);

  function run(m: ComplaintMode) {
    setBusy(m); setError(""); setInfo("");
    start(async () => {
      const r = await askFawziComplaint(id, m);
      setBusy(null);
      if (r.left != null) setLeft(r.left);
      if (r.error) { setError(r.error); return; }
      setMode(m); setText(r.text ?? "");
    });
  }
  const outgoing = () => `${text.trim()}\n\n${FAWZI_DISCLOSURE}`;
  const copy = (t: string) => navigator.clipboard?.writeText(t).then(() => setInfo("تم النسخ"));
  const btn = "btn-secondary !py-1.5 !text-xs justify-center";
  const spin = (m: ComplaintMode, icon: React.ReactNode) => (busy === m ? <Loader2 size={13} className="animate-spin" /> : icon);

  return (
    <div className="card p-5">
      <h2 className="flex items-center gap-2 font-semibold"><Bot size={16} /> {FAWZI_NAME}
        <span className="ms-auto text-[11px] font-normal text-neutral-500">يقترح فقط — المراجعة والإرسال عليك</span></h2>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <button type="button" className={btn} disabled={pending} onClick={() => run("reply")}>{spin("reply", <MessageSquareReply size={13} />)} اقترح رداً على العميل</button>
        <button type="button" className={btn} disabled={pending} onClick={() => run("cause")}>{spin("cause", <SearchCheck size={13} />)} حلّل السبب واقترح إجراءات</button>
      </div>
      {busy && <p className="mt-3 text-xs text-neutral-500">فوزي يقرأ الشكوى…</p>}
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      {info && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{info}</p>}
      {mode && text && (
        <div className="mt-3 border-t border-neutral-100 pt-3">
          {mode === "reply" ? (
            <>
              <p className="mb-1 text-xs font-medium">مسودة الرد — راجعها وعدّلها قبل الإرسال:</p>
              <textarea className="input !text-sm min-h-44" dir="auto" value={text} onChange={(e) => setText(e.target.value)} />
              <p className="mt-1 text-[11px] text-neutral-500">يُضاف عند النسخ أو الإرسال: «{FAWZI_DISCLOSURE}»</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {waBase && (
                  <a href={`${waBase}?text=${encodeURIComponent(outgoing())}`} target="_blank" rel="noopener noreferrer" className="btn-primary !py-1.5 !text-xs">
                    <MessageCircle size={13} /> راجعته — افتح واتساب للإرسال
                  </a>
                )}
                <button type="button" className={btn} onClick={() => copy(outgoing())}><Copy size={13} /> نسخ</button>
              </div>
            </>
          ) : (
            <>
              <div className="whitespace-pre-line text-sm leading-7" dir="auto">{text}</div>
              <div className="mt-2 flex items-center gap-2">
                <button type="button" className={btn} onClick={() => copy(text)}><Copy size={13} /> نسخ</button>
                <span className="text-[11px] text-neutral-500">قد يخطئ المساعد؛ راجع التحليل قبل اعتماده.</span>
              </div>
            </>
          )}
        </div>
      )}
      {left != null && <p className="mt-2 text-[11px] text-neutral-400">المتبقي لك اليوم: {left}</p>}
    </div>
  );
}
