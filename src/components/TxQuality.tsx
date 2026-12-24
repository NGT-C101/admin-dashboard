// بطاقتا الجودة: بوابة الجودة قبل التسليم، وسجل تعديل بيانات المعاملة
import { CheckCircle2, CircleDashed, History, ShieldCheck, XCircle } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import { decideReview, requestReview } from "@/app/(dashboard)/requests/review-actions";
import { formatDateTime } from "@/lib/format";
import { CHANGE_LABELS } from "@/lib/tx-changes";
import { GATE, type GateKey } from "@/lib/tx-gate";

type Review = {
  id: string; note: string | null; approved: boolean | null; checks: string[]; decisionNote: string | null; createdAt: Date; decidedAt: Date | null;
  requestedBy: { name: string }; reviewer: { name: string } | null;
};

const SIG = (v: boolean | null) => v === true
  ? <CheckCircle2 size={16} className="shrink-0 text-[#00a888]" aria-label="متحقق تلقائياً" />
  : v === false ? <XCircle size={16} className="shrink-0 text-[#e76624]" aria-label="غير متحقق" /> : <CircleDashed size={16} className="shrink-0 text-neutral-400" aria-label="يُقدَّر يدوياً" />;

// بوابة الجودة قبل التسليم: ستة معايير بمؤشرات تلقائية، والاعتماد لا يتم إلا باستيفائها جميعاً
export function ReviewCard({ txId, reviews, canRequest, canDecide, required, signals }: {
  txId: string; reviews: Review[]; canRequest: boolean; canDecide: boolean; required: boolean; signals: Record<GateKey, boolean | null>;
}) {
  if (!reviews.length && !canRequest) return null;
  const pending = reviews.find((r) => r.approved === null);
  const last = reviews[0];
  const ready = GATE.filter((g) => signals[g.key] === true).length;
  const blocked = GATE.filter((g) => signals[g.key] === false).length;
  return (
    <div className={`card p-5 ${pending ? "ring-2 ring-amber-400" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><ShieldCheck size={18} className="text-[var(--id-gold)]" aria-hidden="true" /> بوابة الجودة قبل التسليم</h2>
        {last && (last.approved === null ? <Badge className="bg-amber-50 text-amber-700 ring-amber-200">بانتظار المراجعة</Badge>
          : last.approved ? <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">التسليم معتمد</Badge>
          : <Badge className="bg-rose-50 text-rose-700 ring-rose-200">أُرجعت للتصحيح</Badge>)}
      </div>
      <p className="mt-1 text-xs text-neutral-500">
        {required ? "مرحلة التسليم تتطلب اعتماد المراجع (المدير المباشر أو الإدارة). " : ""}
        الجاهزية التلقائية: <span className="nx-num font-semibold">{ready}/{GATE.length}</span>{blocked > 0 && <span className="text-[#c2410c]"> — {blocked} غير مستوفٍ</span>}
      </p>

      <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
        {GATE.map((g) => (
          <li key={g.key} className="flex items-start gap-2 rounded-lg border border-neutral-100 p-2 text-sm">
            {SIG(signals[g.key])}
            <span className="min-w-0"><span className="font-medium">{g.label}</span><span className="block text-[11px] text-neutral-500">{g.hint}</span></span>
          </li>
        ))}
      </ul>

      {reviews.length > 0 && (
        <ul className="mt-4 space-y-2 border-t border-neutral-100 pt-3">
          {reviews.map((r) => {
            const miss = r.decidedAt ? GATE.filter((g) => !r.checks.includes(g.key)) : [];
            return (
              <li key={r.id} className="border-s-2 border-neutral-200 ps-2 text-xs">
                <p><b>{r.requestedBy.name}</b> طلب المراجعة — {formatDateTime(r.createdAt)}</p>
                {r.note && <p className="whitespace-pre-line text-neutral-600">{r.note}</p>}
                {r.decidedAt && (
                  <p className={r.approved ? "text-emerald-700" : "text-rose-700"}>
                    {r.approved ? "اعتمد التسليم" : "أرجعها"} {r.reviewer?.name} — {formatDateTime(r.decidedAt)}
                    <span className="nx-num ms-1 rounded-full bg-neutral-100 px-1.5 text-neutral-700">{r.checks.length}/{GATE.length}</span>
                  </p>
                )}
                {!r.approved && miss.length > 0 && r.decidedAt && <p className="text-neutral-600">غير مستوفٍ: {miss.map((g) => g.label).join("، ")}</p>}
                {r.decisionNote && <p className="whitespace-pre-line font-medium">{r.decisionNote}</p>}
              </li>
            );
          })}
        </ul>
      )}

      {pending && canDecide && (
        <ActionForm action={decideReview} submitLabel="حفظ القرار" className="mt-3 space-y-3 border-t border-neutral-100 pt-3">
          <input type="hidden" name="id" value={pending.id} />
          <fieldset className="space-y-1.5">
            <legend className="mb-1 text-sm font-semibold">تحقق المراجع من المعايير</legend>
            {GATE.map((g) => (
              <label key={g.key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name={`c_${g.key}`} defaultChecked={signals[g.key] === true} className="size-4 accent-emerald-600" /> {g.label}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-3 text-sm">
            <label className="flex items-center gap-1.5"><input type="radio" name="decision" value="approve" defaultChecked className="accent-emerald-600" /> اعتماد التسليم</label>
            <label className="flex items-center gap-1.5"><input type="radio" name="decision" value="reject" className="accent-rose-600" /> إرجاع للتصحيح</label>
          </div>
          <p className="text-[11px] text-neutral-500">لا يُعتمد التسليم إلا باستيفاء المعايير الستة.</p>
          <textarea name="decisionNote" rows={2} maxLength={1000} placeholder="ملاحظات (مطلوبة عند الإرجاع)" className="input text-sm" aria-label="ملاحظات المراجعة" />
          <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" name="move" defaultChecked className="size-4 accent-brand-600" /> نقلها تلقائياً لمرحلة التسليم عند الاعتماد</label>
        </ActionForm>
      )}
      {!pending && canRequest && (
        <details className="mt-3 border-t border-neutral-100 pt-2">
          <summary className="cursor-pointer select-none text-sm font-medium">طلب اعتماد التسليم</summary>
          <ActionForm action={requestReview} submitLabel="إرسال للمراجعة" tone="success" className="mt-2 space-y-2">
            <input type="hidden" name="id" value={txId} />
            {blocked > 0 && <p className="text-xs text-[#c2410c]">تنبيه: {blocked} من المعايير غير مستوفاة تلقائياً — راجعها قبل الطلب.</p>}
            <textarea name="note" rows={2} maxLength={1000} placeholder="ما الذي يُراجع؟ (اختياري)" className="input text-sm" aria-label="ملاحظة للمراجع" />
          </ActionForm>
        </details>
      )}
    </div>
  );
}

type Change = { id: string; field: string; oldValue: string | null; newValue: string | null; createdAt: Date; user: { name: string } | null };
export function ChangesCard({ changes }: { changes: Change[] }) {
  if (!changes.length) return null;
  return (
    <details className="card p-4">
      <summary className="flex cursor-pointer select-none items-center gap-2 font-semibold"><History size={16} /> سجل تعديل البيانات <span className="text-xs font-normal text-neutral-500">({changes.length})</span></summary>
      <ul className="mt-3 space-y-2 text-xs">
        {changes.map((c) => (
          <li key={c.id} className="border-s-2 border-neutral-200 ps-2">
            <p><b>{CHANGE_LABELS[c.field] ?? c.field}</b> — {c.user?.name ?? "النظام"} · {formatDateTime(c.createdAt)}</p>
            <p className="text-neutral-600"><span className="line-through decoration-rose-400">{c.oldValue ?? "—"}</span> ← <span className="font-medium text-ink">{c.newValue ?? "—"}</span></p>
          </li>
        ))}
      </ul>
    </details>
  );
}
