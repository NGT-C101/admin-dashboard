"use client";

// «اسأل فوزي»: زر عائم في كل صفحات المنصة يفتح محادثة مع المساعد الذكي
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import { Bot, Copy, Loader2, RotateCcw, Send, X } from "lucide-react";
import { chatFawzi } from "@/app/(dashboard)/fawzi-actions";
import { FAWZI_NAME } from "@/lib/fawzi-labels";

type Turn = { role: "user" | "assistant"; content: string };

// تحويل مسارات المنصة المذكورة في الرد (مثل /requests/all) إلى روابط — للأقسام المتاحة للمستخدم فقط
function Linked({ text, slugs, onNav }: { text: string; slugs: string[]; onNav: () => void }) {
  const parts = text.split(/(\/[a-z][a-z0-9-]*(?:\/[a-z0-9-]+)*)/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 && slugs.includes(p.split("/")[1]) ? (
          <Link key={i} href={p} onClick={onNav} dir="ltr" className="font-mono text-[0.85em] text-gold-600 underline underline-offset-2">{p}</Link>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

export default function FawziChat({ userId, firstName, slugs }: { userId: string; firstName: string; slugs: string[] }) {
  const STORE = `fawzi-chat:${userId}`; // لكل مستخدم محادثته حتى لو تبدّل الدخول في نفس المتصفح
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const onTx = /^\/requests\/all\/[a-z0-9]{10,40}$/.test(path);

  // المحادثة تبقى أثناء التنقل وتُحفظ في الجلسة الحالية للمتصفح فقط
  useEffect(() => {
    try { const s = sessionStorage.getItem(STORE); if (s) setTurns(JSON.parse(s)); } catch {}
  }, [STORE]);
  useEffect(() => {
    try { sessionStorage.setItem(STORE, JSON.stringify(turns.slice(-30))); } catch {}
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, pending, STORE]);
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);

  function send(text: string) {
    const q = text.trim();
    if (!q || pending) return;
    const next: Turn[] = [...turns, { role: "user", content: q }];
    setTurns(next); setDraft(""); setError("");
    start(async () => {
      const r = await chatFawzi(next, path);
      if (r.left != null) setLeft(r.left);
      if (r.error) {
        setError(r.error);
        setTurns(next.slice(0, -1)); setDraft(q); // نعيد السؤال للخانة ليجرب مرة أخرى
        return;
      }
      setTurns([...next, { role: "assistant", content: r.text ?? "" }]);
    });
  }

  const suggestions = [
    ...(onTx ? ["لخّص لي المعاملة المفتوحة", "ما الخطوة التالية في هذه المعاملة؟"] : []),
    "اكتب رسالة لعميل تأخر في إرسال مستنداته",
    "أين أجد طلبات الإجازات؟",
    "صِغ خطاب تعريف بالراتب لموظف",
  ];

  return (
    <div className="print:hidden">
      {open && (
        <div role="dialog" aria-label={FAWZI_NAME}
          className="card fixed inset-x-3 bottom-20 top-20 z-50 flex flex-col overflow-hidden shadow-2xl sm:inset-x-auto sm:left-5 sm:top-auto sm:h-[min(620px,calc(100vh-7rem))] sm:w-[400px]">
          <div className="flex items-center gap-2 border-b border-neutral-200 px-4 py-3">
            <span className="flex size-8 items-center justify-center rounded-full bg-navy-700 text-gold-200 ring-2 ring-gold-500"><Bot size={16} /></span>
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{FAWZI_NAME}</div>
              <div className="text-[11px] text-neutral-500">{onTx ? "يقرأ المعاملة المفتوحة أمامك" : "مساعدك الذكي في المنصة"}</div>
            </div>
            {turns.length > 0 && (
              <button type="button" onClick={() => { setTurns([]); setError(""); }} className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100" aria-label="محادثة جديدة" title="محادثة جديدة"><RotateCcw size={16} /></button>
            )}
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100" aria-label="إغلاق"><X size={18} /></button>
          </div>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {turns.length === 0 && (
              <div>
                <p className="text-sm leading-7">أهلاً {firstName} 👋 أنا فوزي. أساعدك في صياغة الرسائل والخطابات، وشرح الإجراءات، وأدلّك على مكان أي صفحة في المنصة.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {suggestions.map((s) => (
                    <button key={s} type="button" onClick={() => send(s)} className="rounded-full border border-neutral-300 px-3 py-1.5 text-xs hover:border-gold-500">{s}</button>
                  ))}
                </div>
              </div>
            )}
            {turns.map((t, i) => (
              t.role === "user" ? (
                <div key={i} className="mr-8 whitespace-pre-line rounded-2xl rounded-tr-sm bg-navy-700 px-3 py-2 text-sm text-white" dir="auto">{t.content}</div>
              ) : (
                <div key={i} className="ml-4">
                  <div className="whitespace-pre-line rounded-2xl rounded-tl-sm bg-neutral-100 px-3 py-2 text-sm leading-7" dir="auto">
                    <Linked text={t.content} slugs={slugs} onNav={() => { if (window.innerWidth < 640) setOpen(false); }} />
                  </div>
                  <button type="button" className="mt-1 inline-flex items-center gap-1 text-[11px] text-neutral-500 hover:text-neutral-800"
                    onClick={() => navigator.clipboard?.writeText(t.content).then(() => { setCopied(i); setTimeout(() => setCopied(null), 1500); })}>
                    <Copy size={11} /> {copied === i ? "تم النسخ" : "نسخ"}
                  </button>
                </div>
              )
            ))}
            {pending && <div className="flex items-center gap-2 text-xs text-neutral-500"><Loader2 size={14} className="animate-spin" /> فوزي يكتب…</div>}
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
          </div>

          <form className="border-t border-neutral-200 p-3" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
            <div className="flex items-end gap-2">
              <textarea ref={inputRef} rows={1} value={draft} maxLength={1500} onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); } }}
                placeholder="اكتب سؤالك…" aria-label="سؤالك لفوزي" className="input max-h-32 min-h-10 flex-1 resize-none !py-2" dir="auto" />
              <button className="btn-primary !px-3 !py-2.5" disabled={pending || !draft.trim()} aria-label="إرسال"><Send size={16} /></button>
            </div>
            <p className="mt-1.5 text-[10px] text-neutral-500">قد يخطئ فوزي؛ تحقّق من المعلومات المهمة.{left != null && ` المتبقي لك اليوم: ${left}`}</p>
          </form>
        </div>
      )}

      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={open ? "إغلاق اسأل فوزي" : FAWZI_NAME} aria-expanded={open}
        className="fixed bottom-5 left-5 z-50 flex items-center gap-2 rounded-full bg-navy-700 py-3 pl-4 pr-3 text-sm font-semibold text-gold-200 shadow-2xl ring-2 ring-gold-500 transition hover:scale-105">
        {open ? <X size={20} /> : <Bot size={20} />}
        <span className="hidden sm:inline">{FAWZI_NAME}</span>
      </button>
    </div>
  );
}
