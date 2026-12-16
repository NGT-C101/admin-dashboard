"use client";

// نموذج الخطاب الصادر: اختيار قالب يملأ الموضوع والنص، ثم التعديل بحرية
import { useRef, useState, useTransition } from "react";
import { Bot, Loader2 } from "lucide-react";
import { draftLetterBody } from "@/app/(dashboard)/admin-affairs/correspondence/fawzi-actions";
import { Field, FieldGrid } from "@/components/ui/Field";
import { FAWZI_NAME } from "@/lib/fawzi-labels";

type Tpl = { id: string; name: string; subject: string | null; body: string };
type Letter = { subject: string; party: string; partyRef: string | null; body: string | null; clientId: string | null; hideLogo: boolean; txRef?: string };

export default function LetterFields({ templates, clients, letter: saved, prefill, fawzi }: {
  templates: Tpl[];
  clients: { id: string; name: string }[];
  letter?: Letter;
  prefill?: Letter; // خطاب جديد من صفحة معاملة
  fawzi?: boolean; // المساعد الذكي مفعّل
}) {
  const letter = saved ?? prefill;
  const [subject, setSubject] = useState(letter?.subject ?? "");
  const [body, setBody] = useState(letter?.body ?? "");
  const partyRef = useRef<HTMLInputElement>(null);
  const clientRef = useRef<HTMLSelectElement>(null);
  const [points, setPoints] = useState("");
  const [aiError, setAiError] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [pending, start] = useTransition();

  function askFawzi(improve: boolean) {
    setAiError("");
    if (!improve && body.trim() && !confirm("سيُستبدل نص الخطاب الحالي بنص فوزي. هل تريد المتابعة؟")) return;
    start(async () => {
      const r = await draftLetterBody({
        party: partyRef.current?.value ?? "", subject, points, clientId: clientRef.current?.value || undefined, current: improve ? body : undefined,
      });
      if (r.left != null) setLeft(r.left);
      if (r.error) { setAiError(r.error); return; }
      if (r.text) setBody(r.text);
    });
  }

  return (
    <FieldGrid>
      {!saved && templates.length > 0 && (
        <Field label="قالب جاهز (اختياري)" wide>
          <select
            defaultValue=""
            className="input"
            onChange={(e) => {
              const t = templates.find((x) => x.id === e.target.value);
              if (!t) return;
              if (body.trim() && !confirm("سيُستبدل النص الحالي بنص القالب. هل تريد المتابعة؟")) return;
              setBody(t.body);
              if (t.subject) setSubject(t.subject);
            }}
          >
            <option value="">— بدون قالب —</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
      )}
      <Field label="الجهة الموجّه إليها الخطاب *">
        <input ref={partyRef} name="party" required defaultValue={letter?.party} placeholder="مثال: وزارة الموارد البشرية والتنمية الاجتماعية" className="input" />
      </Field>
      <Field label="الموضوع *">
        <input name="subject" required value={subject} onChange={(e) => setSubject(e.target.value)} className="input" />
      </Field>
      <Field label="رقم مرجعي (اختياري)">
        <input name="partyRef" defaultValue={letter?.partyRef ?? ""} placeholder="مثال: رقم خطابهم الذي نرد عليه" className="input" />
      </Field>
      <TxRefField defaultValue={letter?.txRef} />
      <Field label="العميل المرتبط (اختياري)">
        <select ref={clientRef} name="clientId" defaultValue={letter?.clientId ?? ""} className="input">
          <option value="">— لا يوجد —</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      {fawzi && (
        <div className="space-y-2 rounded-xl border border-gold-500/30 bg-gold-500/5 p-3 sm:col-span-2 lg:col-span-3">
          <p className="flex items-center gap-2 text-sm font-semibold"><Bot size={16} /> {FAWZI_NAME}: اكتب الخطاب
            <span className="ms-auto text-[11px] font-normal text-neutral-500">يقترح فقط — الخطاب يمر بالمراجعة والاعتماد كالمعتاد</span></p>
          <textarea
            value={points} onChange={(e) => setPoints(e.target.value)} rows={3} maxLength={2000} className="input !text-sm"
            placeholder={"اكتب النقاط المطلوبة باختصار، مثال:\n• طلب نقل خدمات عامل من منشأة إلى أخرى\n• المستندات مرفقة"}
          />
          <p className="text-[11px] text-neutral-500">لا تكتب أرقام هويات أو جوالات؛ تُحذف تلقائياً، وضعها في الخطاب بنفسك بعد الصياغة.</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={pending} onClick={() => askFawzi(false)} className="btn-secondary !py-1.5 !text-xs">
              {pending ? <Loader2 size={13} className="animate-spin" /> : <Bot size={13} />} اكتب نص الخطاب
            </button>
            {body.trim() && (
              <button type="button" disabled={pending} onClick={() => askFawzi(true)} className="btn-secondary !py-1.5 !text-xs">حسّن صياغة النص الحالي</button>
            )}
            {left != null && <span className="text-[11px] text-neutral-400">المتبقي لك اليوم: {left}</span>}
          </div>
          {pending && <p className="text-xs text-neutral-500">فوزي يكتب الخطاب…</p>}
          {aiError && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{aiError}</p>}
        </div>
      )}
      <Field label="نص الخطاب *" wide>
        <textarea
          name="body" required rows={14} value={body} onChange={(e) => setBody(e.target.value)}
          placeholder={"السلام عليكم ورحمة الله وبركاته، وبعد:\n\n...\n\nوتقبلوا خالص التحية والتقدير،"}
          className="input leading-loose"
        />
        <span className="text-xs text-neutral-500">استبدل ما بين القوسين [ ] في القالب بالبيانات الصحيحة قبل الإرسال للمراجعة.</span>
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-3">
        <input type="checkbox" name="hideLogo" defaultChecked={letter?.hideLogo} className="size-4 accent-brand-600" />
        طباعة الخطاب دون شعار المنشأة (للطباعة على ورق رسمي مطبوع مسبقاً)
      </label>
    </FieldGrid>
  );
}

// رقم المعاملة المرتبطة بالخطاب: يربط الخطاب بسجل المعاملة والسجل الزمني للعميل
export function TxRefField({ defaultValue }: { defaultValue?: string }) {
  return (
    <Field label="رقم المعاملة المرتبطة (اختياري)">
      <input name="txRef" defaultValue={defaultValue ?? ""} dir="ltr" placeholder="NGT2026-00012" className="input" />
    </Field>
  );
}
