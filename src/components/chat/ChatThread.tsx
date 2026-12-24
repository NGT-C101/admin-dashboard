"use client";

// نافذة المحادثة: الرسائل (تتحدث كل بضع ثوانٍ أثناء فتح الصفحة) وخانة الكتابة
import Link from "next/link";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { SendHorizontal, Trash2 } from "lucide-react";
import { deleteChatMessage, sendChatMessage } from "@/app/(dashboard)/chat/actions";
import type { ChatMsg } from "@/lib/chat";

const POLL_MS = 4000;
const TZ = "Asia/Riyadh";
const DAY = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
const TIME = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { hour: "numeric", minute: "2-digit", timeZone: TZ });
const dayKey = (iso: string) => new Date(new Date(iso).getTime() + 3 * 3600_000).toISOString().slice(0, 10);

// أرقام المعاملات (NGT2026-00012) تصبح روابط بحث داخل المنصة
function Body({ text }: { text: string }) {
  const parts = text.split(/(NGT\d{4}-\d{5})/g);
  return <>{parts.map((p, i) => (/^NGT\d{4}-\d{5}$/.test(p) ? <Link key={i} href={`/search?q=${p}`} prefetch={false} className="underline decoration-dotted" dir="ltr">{p}</Link> : <Fragment key={i}>{p}</Fragment>))}</>;
}

export default function ChatThread({ roomId, initial, group }: { roomId: string; initial: ChatMsg[]; group: boolean }) {
  const [msgs, setMsgs] = useState<ChatMsg[]>(initial);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const last = useRef(initial.at(-1)?.at ?? new Date().toISOString());
  const atBottom = useRef(true);

  const merge = useCallback((add: ChatMsg[], deleted: string[] = []) => {
    setMsgs((cur) => {
      const seen = new Set(cur.map((m) => m.id));
      const next = [...cur, ...add.filter((m) => !seen.has(m.id))].map((m) => (deleted.includes(m.id) ? { ...m, body: null } : m));
      const tail = next.at(-1)?.at;
      if (tail && tail > last.current) last.current = tail;
      return next;
    });
  }, []);

  const poll = useCallback(async () => {
    try {
      const r = await fetch(`/api/chat/${roomId}?after=${encodeURIComponent(last.current)}`, { cache: "no-store" });
      if (r.ok) { const d = await r.json(); merge(d.messages ?? [], d.deleted ?? []); }
    } catch { /* الشبكة غير متاحة مؤقتاً */ }
  }, [roomId, merge]);

  useEffect(() => {
    const tick = () => { if (document.visibilityState === "visible") poll(); };
    const id = setInterval(tick, POLL_MS);
    window.addEventListener("focus", tick);
    return () => { clearInterval(id); window.removeEventListener("focus", tick); };
  }, [poll]);

  // النزول لآخر رسالة عند الفتح وعند وصول جديد (إن كان المستخدم في الأسفل أصلاً)
  useEffect(() => {
    const el = list.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  async function send() {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true); setErr(null);
    const r = await sendChatMessage(roomId, body).catch(() => ({ error: "تعذّر الإرسال — تحقق من الاتصال", msg: undefined }));
    setBusy(false);
    if (r.error) { setErr(r.error); return; }
    setText("");
    atBottom.current = true;
    if (r.msg) merge([r.msg]);
  }
  async function remove(id: string) {
    if (!window.confirm("حذف هذه الرسالة؟")) return;
    const r = await deleteChatMessage(id);
    if (r.ok) merge([], [id]);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ol ref={list} aria-label="الرسائل" aria-live="polite"
        onScroll={(e) => { const el = e.currentTarget; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-neutral-50 p-4">
        {msgs.length === 0 && <li className="py-10 text-center text-sm text-neutral-500">ابدأ المحادثة بأول رسالة.</li>}
        {msgs.map((m, i) => {
          const prev = msgs[i - 1];
          const newDay = !prev || dayKey(prev.at) !== dayKey(m.at);
          const sameAuthor = prev && !newDay && prev.userId === m.userId;
          return (
            <Fragment key={m.id}>
              {newDay && <li className="py-2 text-center text-[11px] text-neutral-500"><span className="rounded-full bg-white px-3 py-1 ring-1 ring-neutral-200">{DAY.format(new Date(m.at))}</span></li>}
              <li className={`group flex ${m.mine ? "justify-start" : "justify-end"}`}>
                <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${m.mine ? "bg-[var(--id-navy-800)] !text-white" : "bg-white text-neutral-900 ring-1 ring-neutral-200"}`}>
                  {group && !m.mine && !sameAuthor && <div className="mb-0.5 text-[11px] font-semibold text-[#9a6f1f]">{m.name}</div>}
                  {m.body === null ? <p className={`italic ${m.mine ? "!text-white/70" : "text-neutral-500"}`}>حُذفت هذه الرسالة</p>
                    : <p className={`whitespace-pre-wrap break-words ${m.mine ? "!text-white" : ""}`}><Body text={m.body} /></p>}
                  <div className={`mt-0.5 flex items-center gap-2 text-[10px] ${m.mine ? "!text-white/65" : "text-neutral-400"}`}>
                    <span>{TIME.format(new Date(m.at))}</span>
                    {m.mine && m.body !== null && (
                      <button type="button" onClick={() => remove(m.id)} aria-label="حذف الرسالة" className="opacity-60 hover:opacity-100 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                        <Trash2 size={12} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </li>
            </Fragment>
          );
        })}
      </ol>
      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex items-end gap-2 border-t border-neutral-200 bg-white p-3 pe-16 lg:pe-3">
        <label htmlFor="chat-box" className="sr-only">اكتب رسالة</label>
        <textarea id="chat-box" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={1}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
          placeholder="اكتب رسالة…" title="Enter للإرسال، Shift+Enter لسطر جديد" className="input max-h-40 min-h-11 flex-1 resize-y" />
        <button disabled={busy || !text.trim()} className="btn-primary !px-3" aria-label="إرسال"><SendHorizontal size={18} className="rtl:rotate-180" aria-hidden="true" /></button>
      </form>
      {err && <p role="alert" className="bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
    </div>
  );
}
