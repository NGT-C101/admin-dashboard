// لوحات المعاملة الإضافية: المشاركون، الإسناد الخارجي، تقييم الموظف
import type { TxExternal, TxRating } from "@prisma/client";
import { Building2, Star, UserPlus, Users, X } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import { addExternal, closeExternal, rateAssignee, shareTransaction, unshareTransaction } from "@/app/(dashboard)/requests/tx-extra-actions";
import { formatDate, formatSAR } from "@/lib/format";
import { EXTERNAL_STATUS_LABELS, EXTERNAL_STATUS_STYLES, RATING_LABELS } from "@/lib/transactions";

type U = { id: string; name: string };

export function ParticipantsCard({ txId, participants, users, assigneeId, canShare, userId }: {
  txId: string;
  participants: { userId: string; user: { name: string } }[];
  users: U[];
  assigneeId: string | null;
  canShare: boolean;
  userId: string;
}) {
  const candidates = users.filter((u) => u.id !== assigneeId && !participants.some((p) => p.userId === u.id));
  if (!canShare && participants.length === 0) return null;
  return (
    <div className="card p-4">
      <h2 className="flex items-center gap-2 font-semibold"><Users size={16} /> الزملاء المشاركون</h2>
      {participants.length === 0
        ? <p className="mt-2 text-sm text-neutral-500">لا يوجد مشاركون. المشارك يرى المعاملة ولو كانت سرية، ويعلّق عليها، وتصله إشعاراتها.</p>
        : (
          <ul className="mt-2 space-y-1.5">
            {participants.map((p) => (
              <li key={p.userId} className="flex items-center justify-between gap-2 text-sm">
                <span>{p.user.name}</span>
                {(canShare || p.userId === userId) && (
                  <form action={unshareTransaction}>
                    <input type="hidden" name="id" value={txId} />
                    <input type="hidden" name="userId" value={p.userId} />
                    <button className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-rose-600" aria-label={p.userId === userId ? "الانسحاب من المشاركة" : `إزالة ${p.user.name}`}>
                      <X size={14} />
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      {canShare && candidates.length > 0 && (
        <details className="mt-3 border-t border-neutral-100 pt-3">
          <summary className="flex cursor-pointer select-none items-center gap-2 text-sm font-medium"><UserPlus size={15} /> إضافة زميل</summary>
          <ActionForm action={shareTransaction} submitLabel="مشاركة" className="mt-3 space-y-3">
            <input type="hidden" name="id" value={txId} />
            <select name="userId" required defaultValue="" className="input" aria-label="الزميل">
              <option value="" disabled>اختر الزميل</option>
              {candidates.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <input name="note" placeholder="ملاحظة للزميل (اختياري)" className="input" />
          </ActionForm>
        </details>
      )}
    </div>
  );
}

export function ExternalCard({ txId, externals, canEdit, open }: {
  txId: string;
  externals: (TxExternal & { createdBy: { name: string } })[];
  canEdit: boolean;
  open: boolean; // المعاملة جارية
}) {
  if (!canEdit && externals.length === 0) return null;
  return (
    <div className="card p-4">
      <h2 className="flex items-center gap-2 font-semibold"><Building2 size={16} /> الإسناد الخارجي</h2>
      {externals.length === 0 && <p className="mt-2 text-sm text-neutral-500">لتسجيل جزء من المعاملة أُسند لمعقّب أو مكتب شريك أو جهة أخرى، مع موعد الرد والتكلفة.</p>}
      <ul className="mt-2 space-y-3">
        {externals.map((x) => (
          <li key={x.id} className="rounded-xl border border-neutral-200 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b>{x.party}</b>
              <Badge className={EXTERNAL_STATUS_STYLES[x.status]}>{EXTERNAL_STATUS_LABELS[x.status]}</Badge>
            </div>
            <p className="mt-1 whitespace-pre-line text-neutral-700">{x.task}</p>
            <p className="mt-1 text-xs text-neutral-500">
              {[x.contact, x.dueDate && `الرد المتوقع: ${formatDate(x.dueDate)}`, x.cost && `التكلفة: ${formatSAR(x.cost)}`].filter(Boolean).join(" · ")}
            </p>
            {x.status === "OPEN" && x.dueDate && x.dueDate < new Date() && <p className="mt-1 text-xs font-semibold text-rose-600">تجاوز موعد الرد</p>}
            {x.result && <p className="mt-1 text-xs text-neutral-600">النتيجة: {x.result}</p>}
            {canEdit && x.status === "OPEN" && (
              <details className="mt-2">
                <summary className="cursor-pointer select-none text-xs font-medium text-brand-700">تسجيل النتيجة</summary>
                <ActionForm action={closeExternal} submitLabel="حفظ" className="mt-2 space-y-2">
                  <input type="hidden" name="id" value={x.id} />
                  <select name="decision" defaultValue="DONE" className="input" aria-label="النتيجة">
                    <option value="DONE">أُنجز المطلوب</option>
                    <option value="CANCELLED">إلغاء الإسناد</option>
                  </select>
                  <textarea name="result" rows={2} placeholder="النتيجة أو سبب الإلغاء" className="input" />
                </ActionForm>
              </details>
            )}
          </li>
        ))}
      </ul>
      {canEdit && open && (
        <details className="mt-3 border-t border-neutral-100 pt-3">
          <summary className="cursor-pointer select-none text-sm font-medium">+ إسناد لجهة خارجية</summary>
          <ActionForm action={addExternal} submitLabel="تسجيل الإسناد" className="mt-3 space-y-3">
            <input type="hidden" name="id" value={txId} />
            <Field label="الجهة أو المكتب *"><input name="party" required placeholder="مثال: مكتب المحاماة الشريك" className="input" /></Field>
            <Field label="المطلوب منهم *"><textarea name="task" required rows={2} placeholder="مثال: توثيق عقد التأسيس لدى كاتب العدل" className="input" /></Field>
            <Field label="جهة التواصل"><input name="contact" placeholder="الاسم أو رقم الجوال" className="input" /></Field>
            <Field label="موعد الرد المتوقع"><DateField name="dueDate" /></Field>
            <Field label="التكلفة (ريال)"><input name="cost" inputMode="decimal" dir="ltr" placeholder="0.00" className="input" /></Field>
          </ActionForm>
        </details>
      )}
    </div>
  );
}

export function Stars({ score }: { score: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${score} من 5`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={15} className={i <= score ? "fill-amber-400 text-amber-400" : "text-neutral-300"} aria-hidden="true" />)}
    </span>
  );
}

export function RatingCard({ txId, rating, canRate, assigneeName }: {
  txId: string;
  rating: (TxRating & { ratedBy: { name: string } }) | null;
  canRate: boolean;
  assigneeName?: string | null;
}) {
  if (!rating && !canRate) return null;
  return (
    <div className="card p-4">
      <h2 className="flex items-center gap-2 font-semibold"><Star size={16} /> تقييم أداء الموظف</h2>
      {rating && (
        <div className="mt-2 text-sm">
          <div className="flex items-center gap-2"><Stars score={rating.score} /> <b>{RATING_LABELS[rating.score]}</b></div>
          {rating.note && <p className="mt-1 whitespace-pre-line text-neutral-700">{rating.note}</p>}
          <p className="mt-1 text-xs text-neutral-500">قيّمه {rating.ratedBy.name}</p>
        </div>
      )}
      {canRate && (
        <details className={rating ? "mt-3 border-t border-neutral-100 pt-3" : "mt-2"} open={!rating}>
          <summary className="cursor-pointer select-none text-sm font-medium">{rating ? "تعديل التقييم" : `قيّم أداء ${assigneeName ?? "الموظف"} في هذه المعاملة`}</summary>
          <ActionForm action={rateAssignee} submitLabel="حفظ التقييم" className="mt-3 space-y-3" resetOnSuccess={false}>
            <input type="hidden" name="id" value={txId} />
            <fieldset className="flex flex-wrap gap-1">
              <legend className="sr-only">التقييم</legend>
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className="cursor-pointer rounded-lg border border-neutral-200 px-2 py-1 text-xs has-[:checked]:border-amber-400 has-[:checked]:bg-amber-50">
                  <input type="radio" name="score" value={n} defaultChecked={rating?.score === n} className="sr-only" required />
                  {n} · {RATING_LABELS[n]}
                </label>
              ))}
            </fieldset>
            <textarea name="note" rows={2} defaultValue={rating?.note ?? ""} placeholder="ملاحظة على الأداء (اختياري)" className="input" />
          </ActionForm>
        </details>
      )}
    </div>
  );
}
