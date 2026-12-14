"use client";

// لوحة «متابعة المنتظرين»: رسالة لكل معاملة متوقفة بانتظار العميل — نص ثابت أو مسودة من فوزي — تُراجع ثم تُرسل عبر واتساب
import { useState, useTransition } from "react";
import Link from "next/link";
import { Bot, Copy, Loader2, MessageCircle } from "lucide-react";
import { draftFollowups } from "@/app/(dashboard)/requests/followup-actions";
import { BRAND } from "@/lib/brand";
import { whatsappLink } from "@/lib/clients";
import { FAWZI_DISCLOSURE } from "@/lib/fawzi-labels";

type Row = { id: string; no: string; title: string; reason: string; days: number; client: string; company: string; phone: string | null; assignee: string | null; confidential: boolean };

const plain = (r: Row) =>
  r.reason
    ? `نود تذكيركم بأن معاملة «${r.title}» متوقفة حالياً بانتظار: ${r.reason}. نأمل تزويدنا به في أقرب وقت لنتمكن من إكمالها، ونحن في خدمتكم لأي استفسار.`
    : `نود تذكيركم بأن معاملة «${r.title}» متوقفة حالياً بانتظار استكمال بعض المتطلبات منكم. نأمل التواصل معنا في أقرب وقت لنتمكن من إكمالها.`;

const full = (r: Row, body: string, ai: boolean) =>
  ["السلام عليكم ورحمة الله وبركاته،", `عميلنا العزيز ${r.client}،`, `بخصوص المعاملة رقم ${r.no}:`, "", body.trim(), "", `مع تحيات فريق ${BRAND.company}`, ...(ai ? ["", FAWZI_DISCLOSURE] : [])].join("\n");

export default function FollowupsBoard({ rows, fawzi }: { rows: Row[]; fawzi: boolean }) {
  const [pending, start] = useTransition();
  const [body, setBody] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.id, plain(r)])));
  const [ai, setAi] = useState<Record<string, boolean>>({});
  const [picked, setPicked] = useState<Set<string>>(() => new Set(rows.filter((r) => !r.confidential).slice(0, 20).map((r) => r.id)));
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});

  function draft() {
    setMsg({});
    start(async () => {
      const r = await draftFollowups([...picked]);
      if (r.error) { setMsg({ error: r.error }); return; }
      const m = r.messages ?? {};
      setBody((b) => ({ ...b, ...m }));
      setAi((a) => ({ ...a, ...Object.fromEntries(Object.keys(m).map((k) => [k, true])) }));
      setMsg({ ok: `كتب فوزي ${Object.keys(m).length} رسالة — راجع كل رسالة قبل إرسالها.${r.left != null ? ` المتبقي لك اليوم: ${r.left}` : ""}` });
    });
  }
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else if (n.size < 20) n.add(id); return n; });

  return (
    <div className="space-y-3">
      {fawzi && (
        <div className="card flex flex-wrap items-center gap-3 p-3">
          <Bot size={16} className="text-brand-600" />
          <p className="min-w-0 flex-1 text-xs text-neutral-600">يكتب فوزي رسالة مناسبة لكل معاملة محددة (حتى 20) حسب المطلوب ومدة الانتظار. لا يُرسل له اسم العميل ولا رقمه، والمعاملات السرية مستثناة.</p>
          <button type="button" className="btn-primary !py-1.5 !text-xs" disabled={pending || !picked.size} onClick={draft}>
            {pending ? <Loader2 size={13} className="animate-spin" /> : <Bot size={13} />} اكتب رسائل المحدد ({picked.size})
          </button>
        </div>
      )}
      {msg.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{msg.error}</p>}
      {msg.ok && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{msg.ok}</p>}

      <ul className="grid gap-3 lg:grid-cols-2 [&>*]:min-w-0">
        {rows.map((r) => {
          const text = full(r, body[r.id] ?? "", !!ai[r.id]);
          const wa = whatsappLink(r.phone);
          return (
            <li key={r.id} className={`card p-3 ${sent.has(r.id) ? "opacity-60" : ""}`}>
              <div className="flex items-start gap-2">
                {fawzi && <input type="checkbox" className="mt-1" checked={picked.has(r.id)} disabled={r.confidential} onChange={() => toggle(r.id)} aria-label="تحديد للكتابة بفوزي" />}
                <div className="min-w-0 flex-1">
                  <Link href={`/requests/all/${r.id}`} className="font-semibold hover:underline"><span dir="ltr" className="text-brand-700">{r.no}</span> {r.title}</Link>
                  <p className="text-xs text-neutral-500">{r.client} — {r.company}{r.assignee ? ` — المسؤول: ${r.assignee}` : ""}</p>
                  <p className={`text-xs ${r.days > 7 ? "text-red-600" : "text-sky-700"}`}>بانتظار العميل منذ {r.days} يوم{r.reason ? ` — ${r.reason}` : ""}{r.confidential ? " — سرية" : ""}</p>
                </div>
                {ai[r.id] && <span className="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] text-brand-700">مسودة فوزي</span>}
              </div>
              <textarea className="input mt-2 min-h-28 !text-sm" dir="auto" value={body[r.id] ?? ""} onChange={(e) => setBody((b) => ({ ...b, [r.id]: e.target.value }))} aria-label="نص الرسالة" />
              <p className="mt-1 text-[11px] text-neutral-500">تُضاف التحية واسم العميل ورقم المعاملة والختام{ai[r.id] ? " وعبارة الإفصاح عن المساعدة الذكية" : ""} تلقائياً.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {wa ? (
                  <a className="btn-success !py-1.5 !text-xs" href={`${wa}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" onClick={() => setSent((s) => new Set(s).add(r.id))}><MessageCircle size={13} /> إرسال واتساب</a>
                ) : <span className="text-xs text-neutral-500">لا يوجد جوال للعميل</span>}
                <button type="button" className="btn-secondary !py-1.5 !text-xs" onClick={() => navigator.clipboard?.writeText(text)}><Copy size={13} /> نسخ</button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
