"use client";

// «اسأل فوزي» في الخطاب الوارد: اقتراح من يتولاه وما المطلوب ومدى الاستعجال — والإحالة يعتمدها الموظف بنفسه
import { useState, useTransition } from "react";
import { Bot, Loader2 } from "lucide-react";
import { type IncomingSuggestion, suggestIncomingRouting } from "@/app/(dashboard)/admin-affairs/correspondence/fawzi-actions";
import { updateIncoming } from "@/app/(dashboard)/admin-affairs/correspondence/actions";
import ActionForm from "@/components/ui/ActionForm";
import { FAWZI_NAME } from "@/lib/fawzi-labels";

export default function FawziIncomingCard({ id, users }: { id: string; users: { id: string; name: string }[] }) {
  const [pending, start] = useTransition();
  const [s, setS] = useState<IncomingSuggestion | null>(null);
  const [error, setError] = useState("");
  const [left, setLeft] = useState<number | null>(null);

  function run() {
    setError("");
    start(async () => {
      const r = await suggestIncomingRouting(id);
      if (r.left != null) setLeft(r.left);
      if (r.error) { setError(r.error); return; }
      setS(r.suggestion ?? null);
    });
  }

  return (
    <div className="space-y-2 rounded-xl border border-gold-500/30 bg-gold-500/5 p-3">
      <p className="flex items-center gap-2 text-sm font-semibold"><Bot size={15} /> {FAWZI_NAME}: من يتولى هذا الخطاب؟</p>
      {!s && (
        <button type="button" disabled={pending} onClick={run} className="btn-secondary w-full justify-center !py-1.5 !text-xs">
          {pending ? <Loader2 size={13} className="animate-spin" /> : <Bot size={13} />} اقترح الإحالة والمطلوب
        </button>
      )}
      {pending && <p className="text-xs text-neutral-500">فوزي يقرأ الخطاب…</p>}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      {s && (
        <div className="space-y-2 text-sm">
          <p><span className="text-neutral-500">المطلوب: </span>{s.action || "—"}</p>
          {s.urgency && <p><span className="text-neutral-500">الاستعجال: </span><b className={s.urgency === "عاجل" ? "text-red-700" : ""}>{s.urgency}</b></p>}
          <p><span className="text-neutral-500">المقترح: </span>{s.assigneeName ?? "لم يتضح — اختر الموظف بنفسك"}{s.reason && <span className="text-neutral-500"> — {s.reason}</span>}</p>
          <ActionForm action={updateIncoming} submitLabel="اعتماد الإحالة" className="space-y-2">
            <input type="hidden" name="id" value={id} />
            <select name="assigneeId" required defaultValue={s.assigneeId ?? ""} className="input" aria-label="الموظف المحال إليه">
              <option value="" disabled>إحالة إلى موظف</option>
              {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <input name="note" defaultValue={s.action} maxLength={500} className="input" aria-label="التوجيه" />
          </ActionForm>
          <p className="text-[11px] text-neutral-500">راجع الاقتراح وعدّله قبل الاعتماد؛ قد يخطئ المساعد.</p>
        </div>
      )}
      {left != null && <p className="text-[11px] text-neutral-400">المتبقي لك اليوم: {left}</p>}
    </div>
  );
}
