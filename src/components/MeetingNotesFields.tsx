"use client";

// خانات ملخص التواصل ومحضر الاجتماع، ومعها «اسأل فوزي»: يكتب الموظف أو يقول بصوته ما دار، فيملأ فوزي الخانات للمراجعة
import { useEffect, useRef, useState, useTransition } from "react";
import { Bot, Loader2, Mic, MicOff } from "lucide-react";
import { organizeMinutes } from "@/app/(dashboard)/clients/fawzi-minutes-actions";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import { FAWZI_NAME } from "@/lib/fawzi-labels";

type SR = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };
type Row = { title: string; userId: string; due: string };
const EMPTY: Row[] = [0, 1, 2, 3].map(() => ({ title: "", userId: "", due: "" }));

export default function MeetingNotesFields({ users, clientId, fawzi }: { users: { id: string; name: string }[]; clientId?: string; fawzi?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [summary, setSummary] = useState("");
  const [attendees, setAttendees] = useState("");
  const [minutes, setMinutes] = useState("");
  const [rows, setRows] = useState<Row[]>(EMPTY);
  const [version, setVersion] = useState(0); // لإعادة رسم خانات التاريخ بعد تعبئة فوزي
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const [canVoice, setCanVoice] = useState(false);
  const [listening, setListening] = useState(false);
  const srRef = useRef<SR | null>(null);

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    setCanVoice(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
    // بعد الحفظ الناجح يفرّغ النموذج نفسه: نفرّغ الخانات المتحكَّم بها معه
    const form = box.current?.closest("form");
    const clear = () => {
      setSummary(""); setAttendees(""); setMinutes(""); setRows(EMPTY); setNotes(""); setInfo(""); setOpen(false); setVersion((v) => v + 1);
    };
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);

  function toggleVoice() {
    if (listening) { srRef.current?.stop(); return; }
    const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!C) return;
    const sr = new C();
    sr.lang = "ar-SA"; sr.interimResults = true; sr.continuous = true;
    const base = notes ? notes.trimEnd() + " " : "";
    sr.onresult = (e) => {
      let t = "";
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      setNotes(base + t);
    };
    sr.onend = () => setListening(false);
    sr.onerror = () => { setListening(false); setError("تعذّر استخدام الميكروفون — تأكد من السماح للمتصفح باستخدامه"); };
    srRef.current = sr; setListening(true); setError("");
    sr.start();
  }

  function organize() {
    srRef.current?.stop();
    setError(""); setInfo("");
    start(async () => {
      const r = await organizeMinutes({ notes, clientId });
      if (r.left != null) setLeft(r.left);
      if (r.error || !r.draft) { setError(r.error ?? "تعذّر تنظيم المحضر"); return; }
      const d = r.draft;
      setSummary(d.summary); setAttendees(d.attendees); setMinutes(d.minutes);
      setRows(EMPTY.map((e, i) => d.actions[i] ?? e));
      setVersion((v) => v + 1);
      setOpen(true);
      setInfo("ملأ فوزي الخانات أدناه — راجعها وعدّلها ثم اضغط «تسجيل».");
    });
  }

  const setRow = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <div ref={box} className="space-y-3">
      {fawzi && (
        <div className="space-y-2 rounded-xl border border-gold-500/30 bg-gold-500/5 p-3">
          <p className="flex items-center gap-2 text-sm font-semibold"><Bot size={16} /> {FAWZI_NAME}: المحضر من كلامك
            <span className="ms-auto text-[11px] font-normal text-neutral-500">يملأ الخانات فقط — الحفظ عليك</span></p>
          <div className="relative">
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} maxLength={6000} className="input !text-sm pe-11"
              placeholder="اكتب أو قل بصوتك ما دار في الاجتماع أو المكالمة بأسلوبك، مثال: قابلنا أبو فهد، اتفقنا نجدد السجل قبل آخر الشهر، وخالد يرسل له العرض يوم الخميس…" />
            {canVoice && (
              <button type="button" onClick={toggleVoice} disabled={pending}
                className={`absolute bottom-2 end-2 rounded-lg p-1.5 hover:bg-neutral-100 ${listening ? "animate-pulse text-red-600" : "text-neutral-500"}`}
                aria-label={listening ? "إيقاف التسجيل" : "سجّل بصوتك"} title={listening ? "إيقاف التسجيل" : "سجّل بصوتك"}>
                {listening ? <MicOff size={17} /> : <Mic size={17} />}
              </button>
            )}
          </div>
          <p className="text-[11px] text-neutral-500">لا تذكر أرقام هويات أو جوالات؛ تُحذف تلقائياً قبل الإرسال.</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={pending || notes.trim().length < 20} onClick={organize} className="btn-secondary !py-1.5 !text-xs">
              {pending ? <Loader2 size={13} className="animate-spin" /> : <Bot size={13} />} نظّم المحضر
            </button>
            {left != null && <span className="text-[11px] text-neutral-400">المتبقي لك اليوم: {left}</span>}
          </div>
          {pending && <p className="text-xs text-neutral-500">فوزي ينظّم المحضر…</p>}
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
          {info && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{info}</p>}
        </div>
      )}

      <Field label="الملخص *" wide>
        <textarea name="summary" required rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="ملخص ما تمت مناقشته وما تم الاتفاق عليه" className="input" />
      </Field>

      <details className="rounded-lg border border-neutral-200" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
        <summary className="cursor-pointer select-none p-3 text-sm font-medium">محضر اجتماع أو زيارة (اختياري)</summary>
        <div className="space-y-3 border-t border-neutral-100 p-3">
          <FieldGrid>
            <Field label="الحضور" wide><input name="attendees" maxLength={500} value={attendees} onChange={(e) => setAttendees(e.target.value)} placeholder="مثال: أ. محمد (المدير العام)، أ. سارة (الموارد البشرية)، ومن طرفنا: خالد" className="input" /></Field>
            <Field label="ما نوقش وما اتُّفق عليه" wide><textarea name="minutes" rows={4} maxLength={5000} value={minutes} onChange={(e) => setMinutes(e.target.value)} className="input" /></Field>
          </FieldGrid>
          <p className="text-sm font-medium">بنود العمل (المطلوب، المسؤول، الموعد)</p>
          {rows.map((r, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <input name="act_title" maxLength={300} value={r.title} onChange={(e) => setRow(i, { title: e.target.value })} placeholder={`البند ${i + 1}`} aria-label={`بند العمل ${i + 1}`} className="input" />
              <select name="act_user" value={r.userId} onChange={(e) => setRow(i, { userId: e.target.value })} aria-label={`مسؤول البند ${i + 1}`} className="input">
                <option value="">المسؤول —</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
              <DateField key={`${version}-${i}`} name="act_due" defaultValue={r.due} ariaLabel={`موعد البند ${i + 1}`} />
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}
