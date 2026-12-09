// بطاقتا صفحة المعاملة: موافقات العميل الإلكترونية، والوقت المستغرق
import { Clock, FileSignature, MessageCircle, Play, Square } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import DateField from "@/components/ui/DateField";
import { addTime, cancelApproval, deleteTime, requestApproval, startTimer, stopTimer } from "@/app/(dashboard)/requests/tools-actions";
import { dateInputValue, formatDate, formatDateTime, formatSAR } from "@/lib/format";
import { riyadhToday } from "@/lib/time";
import { APPROVAL_STATUS, approvalWhatsapp, durationAr } from "@/lib/tx-tools";

type Approval = {
  id: string; title: string; details: string | null; amount: { toString(): string } | null; status: keyof typeof APPROVAL_STATUS;
  clientName: string | null; clientNote: string | null; ip: string | null; decidedAt: Date | null; createdAt: Date; requestedBy: { name: string };
};

export function ApprovalsCard({ approvals, txId, canRequest, wa, trackLink }: {
  approvals: Approval[]; txId: string; canRequest: boolean; trackLink: string | null;
  wa: { phone: string | null; clientName: string; txNo: string; txTitle: string };
}) {
  if (!approvals.length && !canRequest) return null;
  const pending = approvals.filter((a) => a.status === "PENDING");
  return (
    <div className={`card p-4 ${pending.length ? "ring-2 ring-amber-400" : ""}`}>
      <h2 className="flex items-center gap-2 font-semibold"><FileSignature size={16} /> موافقة العميل الإلكترونية</h2>
      {!approvals.length && <p className="mt-1 text-xs text-neutral-500">اطلب موافقة العميل على الأتعاب أو إجراء أو مستند؛ يوافق من رابط المتابعة باسمه، ويُسجَّل القرار بوقته.</p>}
      <ul className="mt-2 space-y-2">
        {approvals.map((a) => {
          const [label, cls] = APPROVAL_STATUS[a.status];
          const link = a.status === "PENDING" && trackLink
            ? approvalWhatsapp(wa.phone, { ...wa, title: a.title, amount: a.amount?.toString() ?? null, link: trackLink }) : null;
          return (
            <li key={a.id} className="rounded-lg border border-neutral-100 p-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b>{a.title}</b> <Badge className={cls}>{label}</Badge>
              </div>
              {a.amount != null && <p className="font-semibold text-brand-700">{formatSAR(a.amount.toString())}</p>}
              {a.details && <p className="whitespace-pre-line text-xs text-neutral-600">{a.details}</p>}
              <p className="mt-1 text-[11px] text-neutral-500">طلبها {a.requestedBy.name} — {formatDateTime(a.createdAt)}</p>
              {a.decidedAt && a.status !== "CANCELLED" && (
                <p className={`text-xs ${a.status === "APPROVED" ? "text-emerald-700" : "text-rose-700"}`}>
                  {a.status === "APPROVED" ? "وافق" : "لم يوافق"}: <b>{a.clientName}</b> — {formatDateTime(a.decidedAt)}{a.ip && <span className="text-neutral-400" dir="ltr"> · {a.ip}</span>}
                </p>
              )}
              {a.clientNote && <p className="whitespace-pre-line text-xs font-medium">{a.clientNote}</p>}
              {a.status === "PENDING" && canRequest && (
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                  {link && <a href={link} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-emerald-700 hover:underline"><MessageCircle size={13} /> إرسال للعميل على واتساب</a>}
                  <form action={cancelApproval}><input type="hidden" name="id" value={a.id} /><button className="text-rose-600 hover:underline">إلغاء الطلب</button></form>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {canRequest && (
        <details className="mt-2 border-t border-neutral-100 pt-2">
          <summary className="cursor-pointer select-none text-sm font-medium">طلب موافقة جديدة</summary>
          <ActionForm action={requestApproval} submitLabel="إنشاء الطلب" className="mt-2 space-y-2">
            <input type="hidden" name="id" value={txId} />
            <input name="title" required maxLength={200} placeholder="مثال: اعتماد أتعاب المعاملة / الموافقة على تعديل النشاط" className="input text-sm" aria-label="المطلوب الموافقة عليه" />
            <input name="amount" inputMode="decimal" dir="ltr" placeholder="المبلغ (اختياري)" className="input text-sm" aria-label="المبلغ" />
            <textarea name="details" rows={2} maxLength={2000} placeholder="التفاصيل التي يطّلع عليها العميل (اختياري)" className="input text-sm" aria-label="تفاصيل الطلب" />
            {!trackLink && <p className="text-[11px] text-neutral-500">سيُفعَّل رابط «تابع معاملتك» تلقائياً ليوافق العميل منه.</p>}
          </ActionForm>
        </details>
      )}
    </div>
  );
}

type Log = { id: string; date: Date; minutes: number | null; startedAt: Date | null; note: string | null; userId: string; user: { name: string } };

export function TimeCard({ logs, txId, userId, canLog, canManage, fee }: {
  logs: Log[]; txId: string; userId: string; canLog: boolean; canManage: boolean; fee: number | null;
}) {
  if (!logs.length && !canLog) return null;
  const total = logs.reduce((s, l) => s + (l.minutes ?? 0), 0);
  const mine = logs.find((l) => l.userId === userId && l.minutes === null && l.startedAt);
  const byUser = Object.entries(Object.groupBy(logs.filter((l) => l.minutes), (l) => l.user.name)).map(([n, ls]) => [n, ls!.reduce((s, l) => s + l.minutes!, 0)] as const);
  return (
    <div className="card p-4">
      <h2 className="flex items-center gap-2 font-semibold"><Clock size={16} /> الوقت المستغرق <span className="text-sm font-normal text-neutral-500">{total ? durationAr(total) : "—"}</span></h2>
      {total > 0 && fee != null && fee > 0 && <p className="mt-0.5 text-xs text-neutral-500">العائد لكل ساعة: <b>{formatSAR((fee / (total / 60)).toFixed(0))}</b></p>}
      {byUser.length > 1 && <p className="mt-1 text-xs text-neutral-600">{byUser.map(([n, m]) => `${n}: ${durationAr(m)}`).join(" · ")}</p>}
      {canLog && (
        <div className="mt-2">
          {mine ? (
            <form action={stopTimer} className="flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">
              <span className="relative flex size-2.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60" /><span className="relative inline-flex size-2.5 rounded-full bg-emerald-600" /></span>
              المؤقت يعمل منذ {formatDateTime(mine.startedAt!)}
              <button className="ms-auto flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white"><Square size={12} /> إيقاف واحتساب</button>
            </form>
          ) : (
            <form action={startTimer}><input type="hidden" name="id" value={txId} />
              <button className="btn-secondary !py-1.5 !text-xs"><Play size={13} /> بدء المؤقت</button>
            </form>
          )}
        </div>
      )}
      {logs.length > 0 && (
        <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto text-xs">
          {logs.map((l) => (
            <li key={l.id} className="flex items-start justify-between gap-2 border-b border-neutral-100 pb-1">
              <span><b>{l.user.name}</b> · {formatDate(l.date)} · {l.minutes ? durationAr(l.minutes) : "يعمل الآن…"}{l.note && <span className="block text-neutral-500">{l.note}</span>}</span>
              {(l.userId === userId || canManage) && l.minutes != null && (
                <form action={deleteTime}><input type="hidden" name="id" value={l.id} /><button className="text-rose-600 hover:underline" aria-label="حذف">حذف</button></form>
              )}
            </li>
          ))}
        </ul>
      )}
      {canLog && (
        <details className="mt-2 border-t border-neutral-100 pt-2">
          <summary className="cursor-pointer select-none text-sm font-medium">تسجيل وقت يدوياً</summary>
          <ActionForm action={addTime} submitLabel="تسجيل" className="mt-2 space-y-2">
            <input type="hidden" name="id" value={txId} />
            <div className="flex items-center gap-2 text-sm">
              <input name="hours" type="number" min={0} max={16} placeholder="0" className="input w-20" aria-label="الساعات" /> ساعة
              <input name="minutes" type="number" min={0} max={59} placeholder="0" className="input w-20" aria-label="الدقائق" /> دقيقة
            </div>
            <DateField name="date" defaultValue={dateInputValue(riyadhToday())} ariaLabel="التاريخ" />
            <input name="note" maxLength={300} placeholder="ما الذي أُنجز؟ (اختياري)" className="input text-sm" aria-label="ملاحظة الوقت" />
          </ActionForm>
        </details>
      )}
    </div>
  );
}
