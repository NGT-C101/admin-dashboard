"use client";

// «اسأل فوزي»: زر عائم في كل صفحات المنصة يفتح محادثة مع المساعد الذكي (رد مباشر، بحث في بيانات المنصة بالصلاحيات، مرفقات، صوت)
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import { Bot, CircleHelp, Copy, Maximize2, Mic, MicOff, Minimize2, NotebookPen, Paperclip, RotateCcw, Send, Square, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { addFawziNote, rateFawzi } from "@/app/(dashboard)/fawzi-actions";
import { FAWZI_NAME } from "@/lib/fawzi-labels";

type Turn = { role: "user" | "assistant"; content: string; file?: string; id?: string; rating?: number; error?: boolean };
type Attach = { name: string; data: string; size: number };
const MAX_FILE = 5 * 1024 * 1024;

// اقتراحات حسب القسم الذي يقف فيه المستخدم
const SUGGEST: Record<string, string[]> = {
  "": ["ماذا عندي اليوم؟ وبماذا أبدأ؟", "كم معاملة متأخرة الآن؟", "من في إجازة اليوم؟"],
  requests: ["ما المعاملات المتأخرة عندي؟", "اعرض المعاملات بانتظار العميل", "ما المعاملات المستحقة هذا الأسبوع؟"],
  clients: ["ابحث عن عميل وأعطني ملخص منشآته ومعاملاته", "اكتب رسالة متابعة لعميل لم يرد منذ أسبوع", "صِغ رسالة ترحيب بعميل جديد"],
  employees: ["من في إجازة اليوم؟", "صِغ خطاب تعريف بالراتب لموظف", "اكتب تعميماً للموظفين عن موعد الدوام في رمضان"],
  attendance: ["صِغ تنبيهاً لموظف تكرر تأخره", "من في إجازة أو استئذان اليوم؟"],
};
const TX_SUGGEST = ["لخّص لي المعاملة المفتوحة", "ما الخطوة التالية في هذه المعاملة؟", "اكتب رسالة للعميل عن حالة معاملته"];

// **عريض** + تحويل مسارات المنصة في الرد إلى روابط (للأقسام المتاحة للمستخدم فقط)
function Rich({ text, slugs, onNav }: { text: string; slugs: string[]; onNav: () => void }) {
  return (
    <>
      {text.split(/(\*\*[^*\n]+\*\*)/g).map((chunk, k) =>
        /^\*\*[^*\n]+\*\*$/.test(chunk) ? <strong key={k}>{chunk.slice(2, -2)}</strong> : (
          <Fragment key={k}>
            {chunk.split(/(\/[a-z][a-z0-9-]*(?:\/[a-z0-9-]+)*(?:\?[a-z]+=[a-z0-9-]+)?)/g).map((p, i) =>
              i % 2 === 1 && slugs.includes(p.split(/[/?]/)[1]) ? (
                <Link key={i} href={p} onClick={onNav} dir="ltr" className="font-mono text-[0.85em] text-gold-600 underline underline-offset-2 break-all">{p}</Link>
              ) : <Fragment key={i}>{p.replace(/^#+\s/gm, "")}</Fragment>,
            )}
          </Fragment>
        ),
      )}
    </>
  );
}

type SR = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };

export default function FawziChat({ userId, firstName, slugs }: { userId: string; firstName: string; slugs: string[] }) {
  const STORE = `fawzi-chat:${userId}`; // لكل مستخدم محادثته حتى لو تبدّل الدخول في نفس المتصفح
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [file, setFile] = useState<Attach | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [listening, setListening] = useState(false);
  const [canVoice, setCanVoice] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const srRef = useRef<SR | null>(null);
  const txMatch = path.match(/^\/requests\/all\/([a-z0-9]{10,40})$/);
  const txId = txMatch?.[1] ?? null;
  const suggestions = [...(txId ? TX_SUGGEST : []), ...(SUGGEST[path.split("/")[1] ?? ""] ?? SUGGEST[""])].slice(0, 5);

  useEffect(() => {
    try { const s = sessionStorage.getItem(STORE); if (s) setTurns(JSON.parse(s)); } catch {}
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    setCanVoice(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, [STORE]);
  useEffect(() => {
    if (busy) return; // نحفظ بعد اكتمال الرد فقط
    try { sessionStorage.setItem(STORE, JSON.stringify(turns.slice(-40))); } catch {}
  }, [turns, busy, STORE]);
  useEffect(() => {
    const el = listRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight;
  }, [turns, status]);
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  // اختصار: Ctrl / ⌘ + Shift + F لفتح فوزي
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyF") { e.preventDefault(); setOpen((o) => !o); } };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  function pickFile(f: File | undefined) {
    if (!f) return;
    if (f.size > MAX_FILE) { setError("المرفق أكبر من 5 ميجابايت"); return; }
    if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type)) { setError("المرفق يجب أن يكون PDF أو صورة JPG / PNG / WEBP"); return; }
    const r = new FileReader();
    r.onload = () => setFile({ name: f.name, size: f.size, data: String(r.result).split(",")[1] ?? "" });
    r.readAsDataURL(f);
    setError("");
  }

  function toggleVoice() {
    if (listening) { srRef.current?.stop(); return; }
    const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!C) return;
    const sr = new C();
    sr.lang = "ar-SA"; sr.interimResults = true; sr.continuous = false;
    const base = draft ? draft.trimEnd() + " " : "";
    sr.onresult = (e) => {
      let t = "";
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      setDraft(base + t);
    };
    sr.onend = () => { setListening(false); inputRef.current?.focus(); };
    sr.onerror = () => { setListening(false); setError("تعذّر استخدام الميكروفون — تأكد من السماح للمتصفح باستخدامه"); };
    srRef.current = sr; setListening(true); setError("");
    sr.start();
  }

  async function send(text: string) {
    const q = text.trim();
    if ((!q && !file) || busy) return;
    const content = q || "اشرح لي هذا المرفق";
    const history: Turn[] = [...turns.filter((t) => !t.error), { role: "user", content, file: file?.name }];
    const attachment = file;
    setTurns([...history, { role: "assistant", content: "" }]);
    setDraft(""); setFile(null); setError(""); setInfo(""); setStatus("فوزي يفكّر…"); setBusy(true);
    const ctrl = new AbortController(); abortRef.current = ctrl;
    let acc = "";
    const update = (patch: Partial<Turn>) => setTurns((ts) => { const c = [...ts]; c[c.length - 1] = { ...c[c.length - 1], ...patch }; return c; });
    try {
      const res = await fetch("/api/fawzi", {
        method: "POST", signal: ctrl.signal, headers: { "content-type": "application/json" },
        body: JSON.stringify({
          path,
          messages: history.map((t) => ({ role: t.role, content: t.file ? `${t.content}\n[أرفق المستخدم ملفاً: ${t.file}]` : t.content })),
          attachment: attachment ? { name: attachment.name, data: attachment.data } : null,
        }),
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        if (j.left != null) setLeft(j.left);
        throw new Error(j.error || "تعذّر الاتصال بفوزي");
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as { t: string; v?: string; id?: string; left?: number };
          if (ev.t === "text") { acc += ev.v ?? ""; setStatus(""); update({ content: acc }); }
          else if (ev.t === "replace") { acc = ev.v ?? ""; setStatus(""); update({ content: acc }); }
          else if (ev.t === "tool") setStatus(`فوزي ${ev.v}…`);
          else if (ev.t === "done") { update({ id: ev.id }); if (ev.left != null) setLeft(ev.left); }
          else if (ev.t === "error") { if (ev.left != null) setLeft(ev.left); throw new Error(ev.v || "حدث خطأ"); }
        }
      }
    } catch (e) {
      const aborted = (e as Error).name === "AbortError";
      if (aborted && acc) update({ content: acc + "\n\n(أُوقف الرد)" });
      else {
        setTurns((ts) => ts.slice(0, -2));
        setDraft(q); if (attachment) setFile(attachment); // نعيد السؤال والمرفق ليجرب مرة أخرى
        setError(aborted ? "أُوقف الرد" : (e as Error).message);
      }
    } finally {
      setBusy(false); setStatus(""); abortRef.current = null;
    }
  }

  async function rate(i: number, v: number) {
    const t = turns[i];
    if (!t.id) return;
    const next = t.rating === v ? 0 : v;
    setTurns((ts) => ts.map((x, j) => (j === i ? { ...x, rating: next } : x)));
    await rateFawzi(t.id, next);
  }

  async function note(i: number) {
    if (!txId) return;
    setError(""); setInfo("");
    const r = await addFawziNote(txId, turns[i].content);
    if (r.error) setError(r.error); else { setInfo(r.success ?? ""); router.refresh(); }
  }

  const closeOnMobile = () => { if (window.innerWidth < 640) setOpen(false); };
  const iconBtn = "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800";

  return (
    <div className="print:hidden">
      {open && (
        <div role="dialog" aria-label={FAWZI_NAME}
          className={`fx-panel-up card fixed inset-x-3 bottom-20 top-20 z-50 flex flex-col overflow-hidden shadow-2xl sm:inset-x-auto sm:left-5 sm:top-auto ${wide ? "sm:h-[calc(100vh-7rem)] sm:w-[min(760px,calc(100vw-2.5rem))]" : "sm:h-[min(640px,calc(100vh-7rem))] sm:w-[420px]"}`}>
          <div className="flex items-center gap-2 border-b border-neutral-200 px-4 py-3">
            <span className="flex size-8 items-center justify-center rounded-full bg-navy-700 text-gold-200 ring-2 ring-gold-500"><Bot size={16} /></span>
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{FAWZI_NAME}</div>
              <div className="truncate text-[11px] text-neutral-500">{txId ? "يقرأ المعاملة المفتوحة أمامك" : "مساعدك الذكي في المنصة"}</div>
            </div>
            {turns.length > 0 && !busy && (
              <button type="button" onClick={() => { setTurns([]); setError(""); setInfo(""); }} className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100" aria-label="محادثة جديدة" title="محادثة جديدة"><RotateCcw size={16} /></button>
            )}
            <Link href="/fawzi-guide" onClick={() => setOpen(false)} className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100" aria-label="متى أستخدم فوزي؟" title="متى أستخدم فوزي؟"><CircleHelp size={16} /></Link>
            <button type="button" onClick={() => setWide((w) => !w)} className="hidden rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 sm:block" aria-label={wide ? "تصغير" : "تكبير"} title={wide ? "تصغير" : "تكبير"}>
              {wide ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100" aria-label="إغلاق"><X size={18} /></button>
          </div>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
            {turns.length === 0 && (
              <div>
                <p className="text-sm leading-7">أهلاً {firstName} 👋 أنا فوزي. أبحث لك في المعاملات والعملاء والإجازات بحسب صلاحياتك، وأصيغ الرسائل والخطابات، وأشرح الإجراءات والمستندات (أرفق صورة أو PDF)، وأدلّك على أي صفحة.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {suggestions.map((s) => (
                    <button key={s} type="button" onClick={() => send(s)} className="rounded-full border border-neutral-300 px-3 py-1.5 text-xs hover:border-gold-500">{s}</button>
                  ))}
                </div>
              </div>
            )}
            {turns.map((t, i) => (
              t.role === "user" ? (
                <div key={i} className="mr-8 whitespace-pre-line rounded-2xl rounded-tr-sm bg-navy-700 px-3 py-2 text-sm text-white" dir="auto">
                  {t.file && <div className="mb-1 flex items-center gap-1 text-[11px] text-gold-200"><Paperclip size={11} /> {t.file}</div>}
                  {t.content}
                </div>
              ) : t.content ? (
                <div key={i} className="ml-4">
                  <div className="whitespace-pre-line rounded-2xl rounded-tl-sm bg-neutral-100 px-3 py-2 text-sm leading-7" dir="auto">
                    <Rich text={t.content} slugs={slugs} onNav={closeOnMobile} />
                  </div>
                  {!(busy && i === turns.length - 1) && (
                    <div className="mt-1 flex flex-wrap items-center gap-0.5">
                      <button type="button" className={iconBtn}
                        onClick={() => navigator.clipboard?.writeText(t.content).then(() => { setCopied(i); setTimeout(() => setCopied(null), 1500); })}>
                        <Copy size={11} /> {copied === i ? "تم النسخ" : "نسخ"}
                      </button>
                      {txId && <button type="button" className={iconBtn} onClick={() => note(i)}><NotebookPen size={11} /> أضف كتعليق داخلي</button>}
                      {t.id && (
                        <>
                          <button type="button" className={`${iconBtn} ${t.rating === 1 ? "!text-emerald-600" : ""}`} onClick={() => rate(i, 1)} aria-label="رد مفيد" aria-pressed={t.rating === 1}><ThumbsUp size={12} /></button>
                          <button type="button" className={`${iconBtn} ${t.rating === -1 ? "!text-red-600" : ""}`} onClick={() => rate(i, -1)} aria-label="رد غير مفيد" aria-pressed={t.rating === -1}><ThumbsDown size={12} /></button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ) : null
            ))}
            {status && <div className="flex items-center gap-2 text-xs text-neutral-500"><span className="inline-flex gap-0.5"><span className="size-1.5 animate-bounce rounded-full bg-gold-500" /><span className="size-1.5 animate-bounce rounded-full bg-gold-500 [animation-delay:150ms]" /><span className="size-1.5 animate-bounce rounded-full bg-gold-500 [animation-delay:300ms]" /></span>{status}</div>}
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
            {info && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{info}</p>}
          </div>

          <form className="border-t border-neutral-200 p-3" onSubmit={(e) => { e.preventDefault(); send(draft); }}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pickFile(e.dataTransfer.files[0]); }}>
            {file && (
              <div className="mb-2 flex items-center gap-2 rounded-lg bg-neutral-100 px-2 py-1 text-xs">
                <Paperclip size={12} /> <span className="min-w-0 flex-1 truncate" dir="auto">{file.name}</span>
                <span className="text-neutral-500">{Math.max(1, Math.round(file.size / 1024))} ك.ب</span>
                <button type="button" onClick={() => setFile(null)} aria-label="إزالة المرفق" className="text-neutral-500 hover:text-red-600"><X size={13} /></button>
              </div>
            )}
            <div className="flex items-end gap-1.5">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100" aria-label="إرفاق صورة أو PDF" title="إرفاق صورة أو PDF (حتى 5 ميجا)"><Paperclip size={18} /></button>
              {canVoice && (
                <button type="button" onClick={toggleVoice} disabled={busy} className={`rounded-lg p-2 hover:bg-neutral-100 ${listening ? "animate-pulse text-red-600" : "text-neutral-500"}`} aria-label={listening ? "إيقاف التسجيل" : "تحدّث بصوتك"} title={listening ? "إيقاف التسجيل" : "تحدّث بصوتك"}>
                  {listening ? <MicOff size={18} /> : <Mic size={18} />}
                </button>
              )}
              <textarea ref={inputRef} rows={1} value={draft} maxLength={3000} onChange={(e) => setDraft(e.target.value)}
                onPaste={(e) => { const f = e.clipboardData.files?.[0]; if (f) { e.preventDefault(); pickFile(f); } }}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); } }}
                placeholder={listening ? "أنا أسمعك…" : "اكتب سؤالك…"} aria-label="سؤالك لفوزي" className="input max-h-32 min-h-10 flex-1 resize-none !py-2" dir="auto" />
              {busy ? (
                <button type="button" onClick={() => abortRef.current?.abort()} className="btn-secondary !px-3 !py-2.5" aria-label="إيقاف الرد" title="إيقاف الرد"><Square size={16} /></button>
              ) : (
                <button className="btn-primary !px-3 !py-2.5" disabled={!draft.trim() && !file} aria-label="إرسال"><Send size={16} /></button>
              )}
            </div>
            <p className="mt-1.5 text-[10px] text-neutral-500">قد يخطئ فوزي؛ تحقّق من المعلومات المهمة.{left != null && ` المتبقي لك اليوم: ${left}`}</p>
          </form>
        </div>
      )}

      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={open ? "إغلاق اسأل فوزي" : FAWZI_NAME} aria-expanded={open} title="Ctrl + Shift + F"
        data-fawzi-fab="" className="fixed bottom-[86px] left-4 z-50 flex items-center lg:bottom-5 lg:left-5 gap-2 rounded-full bg-navy-700 py-3 pl-4 pr-3 text-sm font-semibold text-gold-200 shadow-2xl ring-2 ring-gold-500 transition hover:scale-105">
        {open ? <X size={20} /> : <Bot size={20} />}
        <span className="hidden sm:inline">{FAWZI_NAME}</span>
      </button>
    </div>
  );
}
