"use client";

// بطاقة «اسأل فوزي» في صفحة المعاملة: المساعد يقترح والموظف يراجع ويقرر
import { useState, useTransition } from "react";
import { Bot, ClipboardCheck, Copy, FileText, Hourglass, Landmark, Loader2, MessageSquareReply, Send } from "lucide-react";
import { askFawzi, postFawziReply } from "@/app/(dashboard)/requests/ai-actions";
import { FAWZI_DISCLOSURE, FAWZI_NAME, type FawziMode } from "@/lib/fawzi-labels";

type GovNote = { id: string; label: string };

export default function TxAssistant({ txId, govNotes, canReply, slow }: { txId: string; govNotes: GovNote[]; canReply: boolean; slow?: boolean }) {
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [mode, setMode] = useState<FawziMode | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [question, setQuestion] = useState("");
  const [govId, setGovId] = useState(govNotes[0]?.id ?? "");

  function run(m: FawziMode, key: string, extra: { govNoteId?: string; question?: string } = {}) {
    setBusy(key); setError(""); setInfo("");
    start(async () => {
      const r = await askFawzi(txId, m, extra);
      setBusy(null);
      if (r.left != null) setLeft(r.left);
      if (r.error) { setError(r.error); return; }
      setMode(m); setText(r.text ?? "");
    });
  }

  function post() {
    setError(""); setInfo("");
    start(async () => {
      const r = await postFawziReply(txId, text);
      if (r.error) { setError(r.error); return; }
      setInfo(r.success ?? ""); setText(""); setMode(null);
    });
  }

  const btn = "btn-secondary !py-1.5 !text-xs justify-center";
  const spin = (k: string, icon: React.ReactNode) => (busy === k ? <Loader2 size={13} className="animate-spin" /> : icon);

  return (
    <div className="card p-4">
      <h2 className="flex items-center gap-2 font-semibold"><Bot size={16} /> {FAWZI_NAME}
        <span className="ms-auto text-[11px] font-normal text-neutral-500">مساعد ذكي — يقترح ولا يغيّر شيئاً</span></h2>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" className={btn} disabled={pending} onClick={() => run("summary", "summary")}>{spin("summary", <FileText size={13} />)} لخّص المعاملة</button>
        {canReply && <button type="button" className={btn} disabled={pending} onClick={() => run("reply", "reply")}>{spin("reply", <MessageSquareReply size={13} />)} اقترح رداً للعميل</button>}
        <button type="button" className={`${btn} col-span-2`} disabled={pending} onClick={() => run("precheck", "precheck")} title="ما رفضته الجهات سابقاً في الخدمة نفسها، وما يبدو ناقصاً هنا">{spin("precheck", <ClipboardCheck size={13} />)} قبل ما تقدّم: ماذا أراجع؟</button>
        {slow && <button type="button" className={`${btn} col-span-2 !border-amber-400 !text-amber-700`} disabled={pending} onClick={() => run("delay", "delay")}>{spin("delay", <Hourglass size={13} />)} لماذا تأخرت؟ حلّل التأخير</button>}
      </div>

      {govNotes.length > 0 && (
        <div className="mt-2 flex gap-2">
          {govNotes.length > 1 && (
            <select className="input !py-1 !text-xs flex-1 min-w-0" value={govId} onChange={(e) => setGovId(e.target.value)} aria-label="ملاحظة الجهة">
              {govNotes.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
          )}
          <button type="button" className={`${btn} ${govNotes.length > 1 ? "" : "flex-1"}`} disabled={pending || !govId} onClick={() => run("gov", "gov", { govNoteId: govId })}>
            {spin("gov", <Landmark size={13} />)} اشرح ملاحظة الجهة
          </button>
        </div>
      )}

      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (question.trim()) run("ask", "ask", { question }); }}>
        <input className="input !py-1.5 !text-xs flex-1 min-w-0" value={question} maxLength={500} onChange={(e) => setQuestion(e.target.value)} placeholder="اسأل عن هذه المعاملة…" />
        <button className="btn-primary !py-1.5 !px-3 !text-xs" disabled={pending || !question.trim()} aria-label="اسأل">{spin("ask", <Send size={13} />)}</button>
      </form>

      {busy && <p className="mt-3 text-xs text-neutral-500">فوزي يقرأ المعاملة…</p>}
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      {info && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{info}</p>}

      {mode && text && (
        <div className="mt-3 border-t border-neutral-100 pt-3">
          {mode === "reply" ? (
            <>
              <p className="mb-1 text-xs font-medium">مسودة الرد — راجعها وعدّلها قبل الإرسال:</p>
              <textarea className="input !text-sm min-h-40" dir="auto" value={text} onChange={(e) => setText(e.target.value)} />
              <p className="mt-1 text-[11px] text-neutral-500">سيُضاف في نهاية الرد: «{FAWZI_DISCLOSURE}»</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className="btn-primary !py-1.5 !text-xs" disabled={pending || !text.trim()} onClick={post}><Send size={13} /> راجعته — انشره للعميل</button>
                <button type="button" className={btn} onClick={() => navigator.clipboard?.writeText(`${text.trim()}\n\n${FAWZI_DISCLOSURE}`).then(() => setInfo("تم النسخ"))}><Copy size={13} /> نسخ</button>
              </div>
            </>
          ) : (
            <>
              <div className="whitespace-pre-line text-sm leading-7" dir="auto">{text}</div>
              <div className="mt-2 flex items-center gap-2">
                <button type="button" className={btn} onClick={() => navigator.clipboard?.writeText(text).then(() => setInfo("تم النسخ"))}><Copy size={13} /> نسخ</button>
                <span className="text-[11px] text-neutral-500">قد يخطئ المساعد؛ تحقّق من المعلومة قبل الاعتماد عليها.</span>
              </div>
            </>
          )}
        </div>
      )}
      {left != null && <p className="mt-2 text-[11px] text-neutral-400">المتبقي لك اليوم: {left}</p>}
    </div>
  );
}
