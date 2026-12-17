import { CheckCircle2, Circle } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import ConfirmForm from "@/components/ui/ConfirmForm";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import { formatDate } from "@/lib/format";
import { PEER_MIN_SHOWN, type peerSummary } from "@/lib/perf360";
import { CRITERIA, type Scores } from "@/lib/performance";
import { riyadhToday } from "@/lib/time";
import { addDevAction, deleteDevAction, toggleDevAction } from "@/app/(dashboard)/employees/perf360-actions";

type Peer = ReturnType<typeof peerSummary>;

function Cell({ v, tone }: { v: number | null | undefined; tone: string }) {
  if (v == null) return <td className="text-center text-neutral-400">—</td>;
  return (
    <td>
      <div className="flex items-center gap-2">
        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-neutral-100"><div className={`h-full ${tone}`} style={{ width: `${v * 20}%` }} /></div>
        <b className="text-sm tabular-nums">{v}</b>
      </div>
    </td>
  );
}

// مقارنة المعايير: المدير / الموظف لنفسه / الزملاء
export function CompareTable({ manager, self, peers }: { manager?: Scores | null; self?: Scores | null; peers?: Peer | null }) {
  const showPeers = peers && !peers.hidden;
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead><tr><th>المعيار</th>{manager && <th>المدير</th>}<th>الموظف لنفسه</th><th>الزملاء{peers ? ` (${peers.submitted})` : ""}</th></tr></thead>
        <tbody>
          {CRITERIA.map((c) => (
            <tr key={c.key}>
              <td className="text-sm">{c.label}</td>
              {manager && <Cell v={manager[c.key]} tone="bg-navy-800" />}
              <Cell v={self?.[c.key]} tone="bg-gold-500" />
              {showPeers ? <Cell v={peers.per[c.key]} tone="bg-emerald-600" /> : <td className="text-center text-neutral-400">—</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {peers && peers.hidden && peers.asked > 0 && (
        <p className="mt-2 text-xs text-neutral-500">تظهر آراء الزملاء بعد اكتمال {PEER_MIN_SHOWN} آراء على الأقل حفاظاً على سرية أصحابها ({peers.submitted} من {peers.asked} حتى الآن).</p>
      )}
    </div>
  );
}

// نص التقييم الذاتي
export function SelfText({ s }: { s: { achievements: string | null; challenges: string | null; support: string | null } }) {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {[["أبرز الإنجازات", s.achievements], ["التحديات", s.challenges], ["الدعم أو التدريب المطلوب", s.support]].map(([l, v]) => (
        <div key={l} className="rounded-xl bg-neutral-50 p-3"><div className="mb-1 text-xs font-semibold text-neutral-600">{l}</div><p className="whitespace-pre-line text-sm">{v || "—"}</p></div>
      ))}
    </div>
  );
}

type Dev = { id: string; title: string; dueDate: Date | null; doneAt: Date | null };

// خطة التطوير: بنود بمواعيد، يُعلّمها الموظف أو المدير منجزة
export function DevPlan({ items, reviewId, manage, tick }: { items: Dev[]; reviewId: string; manage: boolean; tick: boolean }) {
  const today = riyadhToday();
  const done = items.filter((d) => d.doneAt).length;
  return (
    <section className="card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">خطة التطوير</h2>
        {items.length > 0 && <span className="text-sm text-neutral-600">أُنجز {done} من {items.length}</span>}
      </div>
      {items.length > 0 && (
        <div className="h-2 overflow-hidden rounded-full bg-neutral-100"><div className="h-full bg-emerald-600" style={{ width: `${(done / items.length) * 100}%` }} /></div>
      )}
      <ul className="divide-y divide-neutral-100">
        {items.map((d) => {
          const late = !d.doneAt && d.dueDate && d.dueDate < today;
          return (
            <li key={d.id} className="flex flex-wrap items-center gap-3 py-2">
              {tick ? (
                <form action={toggleDevAction}><input type="hidden" name="id" value={d.id} />
                  <button aria-label={d.doneAt ? "إلغاء الإنجاز" : "تعليم كمنجز"} className={d.doneAt ? "text-emerald-600" : "text-neutral-400 hover:text-navy-700"}>
                    {d.doneAt ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                  </button>
                </form>
              ) : d.doneAt ? <CheckCircle2 size={20} className="text-emerald-600" /> : <Circle size={20} className="text-neutral-300" />}
              <span className={`flex-1 text-sm ${d.doneAt ? "text-neutral-500 line-through" : ""}`}>{d.title}</span>
              {d.dueDate && <span className={`text-xs ${late ? "font-semibold text-red-700" : "text-neutral-500"}`}>{late ? "متأخر — " : ""}{formatDate(d.dueDate)}</span>}
              {d.doneAt && <span className="text-xs text-emerald-700">أُنجز {formatDate(d.doneAt)}</span>}
              {manage && <ConfirmForm action={deleteDevAction} fields={{ id: d.id }} confirm="حذف هذا البند؟" label="حذف" className="text-xs text-red-700 hover:underline" />}
            </li>
          );
        })}
        {items.length === 0 && <li className="py-3 text-sm text-neutral-500">لا توجد بنود بعد{manage ? " — أضف ما يحتاجه الموظف من تدريب أو مهارات أو مهام بمواعيدها" : ""}.</li>}
      </ul>
      {manage && (
        <ActionForm action={addDevAction} submitLabel="إضافة بند" className="grid gap-3 sm:grid-cols-[1fr_auto] items-end">
          <input type="hidden" name="reviewId" value={reviewId} />
          <Field label="البند"><input name="title" required minLength={3} maxLength={300} className="input" placeholder="مثال: دورة في نظام قوى المتقدم" /></Field>
          <Field label="الموعد (اختياري)"><DateField name="dueDate" /></Field>
        </ActionForm>
      )}
    </section>
  );
}
