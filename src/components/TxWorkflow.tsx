// بطاقات سير عمل المعاملة: بانتظار العميل، خطوات العمل، ملاحظات الجهة الحكومية
import type { GovNoteKind } from "@prisma/client";
import { CheckSquare, Hourglass, Landmark, MessageCircle, Square, X } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import { addGovNote, addStep, deleteStep, resolveGovNote, startWaiting, stopWaiting, toggleStep } from "@/app/(dashboard)/requests/workflow-actions";
import { countAr } from "@/lib/client-service-labels";
import { formatDate } from "@/lib/format";
import { GOV_NOTE_KIND_LABELS, GOV_NOTE_KIND_STYLES, WAITING_REASONS, daysAr, daysSince } from "@/lib/tx-workflow";

export function WaitingBadge({ since }: { since: Date }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-sky-600 px-2 py-0.5 text-[11px] font-semibold text-white align-middle">
      <Hourglass size={11} aria-hidden="true" /> بانتظار العميل {daysSince(since) > 0 && `(${daysAr(daysSince(since))})`}
    </span>
  );
}

export function StuckBadge({ days }: { days: number }) {
  return (
    <span className="inline-flex whitespace-nowrap rounded-full bg-orange-600 px-2 py-0.5 text-[11px] font-semibold text-white align-middle" title="تجاوزت الحد الأقصى لأيام المرحلة">
      متعثرة في المرحلة {daysAr(days)}
    </span>
  );
}

export function StepsProgress({ done, total }: { done: number; total: number }) {
  if (!total) return null;
  const pct = Math.round((done / total) * 100);
  return (
    <span className="inline-flex items-center gap-1.5 align-middle text-[11px] text-neutral-500" title={`خطوات العمل: ${done} من ${total}`}>
      <span className="h-1.5 w-12 overflow-hidden rounded-full bg-neutral-200"><span className={`block h-full ${done === total ? "bg-emerald-500" : "bg-brand-600"}`} style={{ width: `${pct}%` }} /></span>
      <span className="tabular-nums" dir="ltr">{done}/{total}</span>
    </span>
  );
}

export function WaitingCard({ txId, since, reason, pausedDays, whatsapp, canEdit }: {
  txId: string; since: Date | null; reason: string | null; pausedDays: number; whatsapp: string | null; canEdit: boolean;
}) {
  if (!since && !canEdit) return null;
  return (
    <div className={`card p-4 ${since ? "ring-2 ring-sky-400" : ""}`}>
      <h2 className="flex items-center gap-2 font-semibold"><Hourglass size={16} /> بانتظار العميل</h2>
      {since ? (
        <div className="mt-2 space-y-2 text-sm">
          <p>متوقفة منذ {formatDate(since)} ({daysAr(daysSince(since))}){reason && <>: <b>{reason}</b></>}</p>
          <p className="text-xs text-neutral-500">لا تُحتسب متأخرة خلال الانتظار، ويُمدَّد موعدها المستهدف تلقائياً بعدد أيام الانتظار عند الاستئناف.</p>
          <div className="flex flex-wrap gap-2">
            {whatsapp && <a href={whatsapp} target="_blank" rel="noopener" className="btn-secondary !px-3 !py-1.5 !text-xs text-emerald-700"><MessageCircle size={14} /> تذكير العميل على واتساب</a>}
            {canEdit && (
              <form action={stopWaiting}>
                <input type="hidden" name="id" value={txId} />
                <button className="btn-success !px-3 !py-1.5 !text-xs">تجاوب العميل — استئناف العمل</button>
              </form>
            )}
          </div>
        </div>
      ) : (
        <>
          <p className="mt-1 text-xs text-neutral-500">
            عند انتظار مستندات أو سداد أو قرار من العميل، أوقف احتساب التأخير حتى يتجاوب.
            {pausedDays > 0 && ` (أوقفت سابقاً ${daysAr(pausedDays)})`}
          </p>
          <details className="mt-2">
            <summary className="cursor-pointer select-none text-sm font-medium">إيقاف بانتظار العميل</summary>
            <ActionForm action={startWaiting} submitLabel="إيقاف احتساب التأخير" className="mt-2 space-y-2">
              <input type="hidden" name="id" value={txId} />
              <input name="reason" list="waiting-reasons" required maxLength={300} placeholder="ماذا ننتظر من العميل؟" className="input" aria-label="سبب الانتظار" />
              <datalist id="waiting-reasons">{WAITING_REASONS.map((r) => <option key={r} value={r} />)}</datalist>
            </ActionForm>
          </details>
        </>
      )}
    </div>
  );
}

type Step = { id: string; title: string; doneAt: Date | null; doneBy: { name: string } | null };
export function StepsCard({ txId, steps, canToggle, canEdit }: { txId: string; steps: Step[]; canToggle: boolean; canEdit: boolean }) {
  if (!steps.length && !canEdit) return null;
  const done = steps.filter((s) => s.doneAt).length;
  return (
    <div className="card p-4">
      <h2 className="flex items-center justify-between gap-2 font-semibold">
        <span className="flex items-center gap-2"><CheckSquare size={16} /> خطوات العمل</span>
        <StepsProgress done={done} total={steps.length} />
      </h2>
      {steps.length === 0 && <p className="mt-2 text-xs text-neutral-500">لا توجد خطوات. تُنسخ تلقائياً من «مدد الخدمات وخطوات العمل» عند فتح المعاملة، أو أضفها هنا.</p>}
      <ul className="mt-2 space-y-1">
        {steps.map((s) => (
          <li key={s.id} className="group flex items-start gap-2 text-sm">
            <form action={toggleStep} className="contents">
              <input type="hidden" name="id" value={s.id} />
              <button disabled={!canToggle} className="mt-0.5 shrink-0 text-brand-700 disabled:opacity-50" aria-label={s.doneAt ? `إلغاء إنجاز: ${s.title}` : `إنجاز: ${s.title}`}>
                {s.doneAt ? <CheckSquare size={17} className="text-emerald-600" /> : <Square size={17} />}
              </button>
            </form>
            <span className="min-w-0 flex-1">
              <span className={s.doneAt ? "text-neutral-400 line-through" : ""}>{s.title}</span>
              {s.doneAt && <span className="block text-[11px] text-neutral-400">{s.doneBy?.name ?? "—"} — {formatDate(s.doneAt)}</span>}
            </span>
            {canEdit && (
              <form action={deleteStep}>
                <input type="hidden" name="id" value={s.id} />
                <button className="rounded p-0.5 text-neutral-300 hover:text-rose-600" aria-label={`حذف الخطوة: ${s.title}`}><X size={13} /></button>
              </form>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <ActionForm action={addStep} submitLabel="إضافة" className="mt-3 flex gap-2 [&>button]:shrink-0">
          <input type="hidden" name="id" value={txId} />
          <input name="title" required maxLength={200} placeholder="خطوة جديدة" className="input min-w-0 flex-1" aria-label="خطوة جديدة" />
        </ActionForm>
      )}
    </div>
  );
}

type GovNote = { id: string; kind: GovNoteKind; reason: string; details: string | null; resolvedAt: Date | null; createdAt: Date; createdBy: { name: string } };
export function GovNotesCard({ txId, notes, reasons, canEdit, entityName }: {
  txId: string; notes: GovNote[]; reasons: string[]; canEdit: boolean; entityName?: string | null;
}) {
  if (!notes.length && !canEdit) return null;
  return (
    <div className="card p-4">
      <h2 className="flex items-center gap-2 font-semibold"><Landmark size={16} /> ملاحظات الجهة{entityName && <span className="text-xs font-normal text-neutral-500">({entityName})</span>}</h2>
      {notes.length > 0 && <p className="mt-1 text-xs text-neutral-500">{countAr(notes.length, ["ملاحظة واحدة", "ملاحظتان", "ملاحظات", "ملاحظة"])} — غير المعالجة: {notes.filter((n) => !n.resolvedAt).length}</p>}
      <ul className="mt-2 space-y-2">
        {notes.map((n) => (
          <li key={n.id} className={`rounded-lg border p-2.5 text-sm ${n.resolvedAt ? "border-neutral-100 opacity-70" : "border-rose-200"}`}>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge className={GOV_NOTE_KIND_STYLES[n.kind]}>{GOV_NOTE_KIND_LABELS[n.kind]}</Badge>
              <span className="text-[11px] text-neutral-500">{formatDate(n.createdAt)} — {n.createdBy.name}</span>
              {n.resolvedAt && <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">عولجت</Badge>}
            </div>
            <p className="mt-1 font-medium">{n.reason}</p>
            {n.details && <p className="mt-0.5 whitespace-pre-line text-xs text-neutral-600">{n.details}</p>}
            {canEdit && (
              <form action={resolveGovNote} className="mt-1">
                <input type="hidden" name="id" value={n.id} />
                <button className="text-xs text-brand-700 hover:underline">{n.resolvedAt ? "إعادة فتح" : "عولجت وأُعيد التقديم"}</button>
              </form>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <details className="mt-2 border-t border-neutral-100 pt-2">
          <summary className="cursor-pointer select-none text-sm font-medium">تسجيل رفض أو ملاحظة من الجهة</summary>
          <ActionForm action={addGovNote} submitLabel="حفظ الملاحظة" tone="success" className="mt-2 space-y-2">
            <input type="hidden" name="id" value={txId} />
            <select name="kind" defaultValue="REJECTED" className="input" aria-label="نوع الملاحظة">
              {Object.entries(GOV_NOTE_KIND_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <input name="reason" list={`gov-reasons-${txId}`} required maxLength={200} placeholder="سبب الرفض أو الملاحظة" className="input" aria-label="السبب" />
            <datalist id={`gov-reasons-${txId}`}>{reasons.map((r) => <option key={r} value={r} />)}</datalist>
            <textarea name="details" rows={2} maxLength={2000} placeholder="تفاصيل (اختياري)" className="input text-sm" aria-label="التفاصيل" />
          </ActionForm>
        </details>
      )}
    </div>
  );
}
