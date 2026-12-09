// بطاقتا الجودة: مراجعة قبل التسليم، وسجل تعديل بيانات المعاملة
import { ClipboardCheck, History } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import { decideReview, requestReview } from "@/app/(dashboard)/requests/review-actions";
import { formatDateTime } from "@/lib/format";
import { CHANGE_LABELS } from "@/lib/tx-changes";

type Review = {
  id: string; note: string | null; approved: boolean | null; decisionNote: string | null; createdAt: Date; decidedAt: Date | null;
  requestedBy: { name: string }; reviewer: { name: string } | null;
};

export function ReviewCard({ txId, reviews, canRequest, canDecide, required }: {
  txId: string; reviews: Review[]; canRequest: boolean; canDecide: boolean; required: boolean;
}) {
  if (!reviews.length && !canRequest) return null;
  const pending = reviews.find((r) => r.approved === null);
  const last = reviews[0];
  return (
    <div className={`card p-4 ${pending ? "ring-2 ring-amber-400" : ""}`}>
      <h2 className="flex items-center gap-2 font-semibold"><ClipboardCheck size={16} /> مراجعة قبل التسليم</h2>
      {!reviews.length && <p className="mt-1 text-xs text-neutral-500">{required ? "مرحلة التسليم تتطلب موافقة المراجع (المدير المباشر أو الإدارة). اطلبها بعد تجهيز المخرجات." : "اطلب من مديرك مراجعة المخرجات قبل تسليمها للعميل."}</p>}
      {last && (
        <div className="mt-2 text-sm">
          {last.approved === null ? <Badge className="bg-amber-50 text-amber-700 ring-amber-200">بانتظار المراجعة</Badge>
            : last.approved ? <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">معتمدة</Badge>
            : <Badge className="bg-rose-50 text-rose-700 ring-rose-200">أُرجعت للتصحيح</Badge>}
        </div>
      )}
      <ul className="mt-2 space-y-2">
        {reviews.map((r) => (
          <li key={r.id} className="border-s-2 border-neutral-200 ps-2 text-xs">
            <p><b>{r.requestedBy.name}</b> طلب المراجعة — {formatDateTime(r.createdAt)}</p>
            {r.note && <p className="whitespace-pre-line text-neutral-600">{r.note}</p>}
            {r.decidedAt && <p className={r.approved ? "text-emerald-700" : "text-rose-700"}>{r.approved ? "اعتمدها" : "أرجعها"} {r.reviewer?.name} — {formatDateTime(r.decidedAt)}</p>}
            {r.decisionNote && <p className="whitespace-pre-line font-medium">{r.decisionNote}</p>}
          </li>
        ))}
      </ul>
      {pending && canDecide && (
        <ActionForm action={decideReview} submitLabel="حفظ القرار" className="mt-3 space-y-2 border-t border-neutral-100 pt-3">
          <input type="hidden" name="id" value={pending.id} />
          <div className="flex flex-wrap gap-3 text-sm">
            <label className="flex items-center gap-1.5"><input type="radio" name="decision" value="approve" defaultChecked className="accent-emerald-600" /> اعتماد</label>
            <label className="flex items-center gap-1.5"><input type="radio" name="decision" value="reject" className="accent-rose-600" /> إرجاع للتصحيح</label>
          </div>
          <textarea name="decisionNote" rows={2} maxLength={1000} placeholder="ملاحظات (مطلوبة عند الإرجاع)" className="input text-sm" aria-label="ملاحظات المراجعة" />
          <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" name="move" defaultChecked className="size-4 accent-brand-600" /> نقلها تلقائياً لمرحلة التسليم عند الاعتماد</label>
        </ActionForm>
      )}
      {!pending && canRequest && (
        <details className="mt-2 border-t border-neutral-100 pt-2">
          <summary className="cursor-pointer select-none text-sm font-medium">طلب مراجعة</summary>
          <ActionForm action={requestReview} submitLabel="إرسال للمراجعة" tone="success" className="mt-2 space-y-2">
            <input type="hidden" name="id" value={txId} />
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
