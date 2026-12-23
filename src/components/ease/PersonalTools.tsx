// أدوات شخصية في صفحة المعاملة/العميل: تابِع، فكّرني، ملاحظة خاصة (لا يراها غير صاحبها)
import { Bell, BellRing, Lock, X } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { addReminder, cancelReminder, savePrivateNote, toggleFollow } from "@/app/(dashboard)/ease-actions";
import { db } from "@/lib/db";

const BTN = "inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-sm hover:bg-white/10";
const fmt = (d: Date) => new Intl.DateTimeFormat("ar-SA-u-nu-latn", { timeZone: "Asia/Riyadh", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(d);

export async function FollowButton({ userId, txId }: { userId: string; txId: string }) {
  const [mine, count] = await Promise.all([
    db.txFollower.findUnique({ where: { transactionId_userId: { transactionId: txId, userId } } }),
    db.txFollower.count({ where: { transactionId: txId } }),
  ]);
  return (
    <form action={toggleFollow}>
      <input type="hidden" name="id" value={txId} />
      <button className={`${BTN} ${mine ? "follow-on" : ""}`} aria-pressed={!!mine}
        title={mine ? "تتابع هذه المعاملة — يصلك إشعار بكل تغيير فيها. اضغط لإلغاء المتابعة" : "تابِع المعاملة ليصلك إشعار بكل تغيير فيها"}>
        {mine ? <BellRing size={15} aria-hidden="true" /> : <Bell size={15} aria-hidden="true" />}
        {mine ? "تتابعها" : "تابِع"}{count > 0 && <span className="text-xs opacity-70">({count})</span>}
      </button>
    </form>
  );
}

// «فكّرني»: قائمة منسدلة بخيارات سريعة أو موعد محدد
export function RemindMe({ type, id, dark = true }: { type: "tx" | "client"; id: string; dark?: boolean }) {
  const opts: [string, string][] = [["1h", "بعد ساعة"], ["3h", "بعد 3 ساعات"], ["tomorrow", "غداً 9 صباحاً"], ["3d", "بعد 3 أيام"], ["week", "بعد أسبوع"]];
  return (
    <details className="remind relative">
      <summary className={dark ? BTN : "btn-secondary !py-1.5 text-sm"} title="تذكير شخصي في موعد تختاره"><BellRing size={15} aria-hidden="true" /> فكّرني</summary>
      <div className="remind-pop">
        <ActionForm action={addReminder} submitLabel="ضبط التذكير" className="space-y-2.5">
          <input type="hidden" name="type" value={type} />
          <input type="hidden" name="id" value={id} />
          <fieldset className="grid grid-cols-2 gap-1.5">
            <legend className="mb-1.5 text-xs font-semibold text-neutral-600">متى نذكّرك؟</legend>
            {opts.map(([v, l], i) => (
              <label key={v} className="remind-opt"><input type="radio" name="when" value={v} defaultChecked={i === 2} /> {l}</label>
            ))}
            <label className="remind-opt"><input type="radio" name="when" value="at" /> موعد محدد</label>
          </fieldset>
          <DateField name="at" withTime defaultTime="09:00" ariaLabel="موعد محدد" />
          <input name="note" maxLength={200} placeholder="ملاحظة (اختياري): مثلاً اتصل بالعميل" className="input !py-1.5 text-sm" data-no-draft />
        </ActionForm>
      </div>
    </details>
  );
}

// تذكيراتي القادمة لهذه الصفحة
export async function MyReminders({ userId, href }: { userId: string; href: string }) {
  const list = await db.userReminder.findMany({ where: { userId, href, sentAt: null }, orderBy: { remindAt: "asc" }, take: 5 });
  if (!list.length) return null;
  return (
    <ul className="space-y-1.5" aria-label="تذكيراتك القادمة">
      {list.map((r) => (
        <li key={r.id} className="remind-chip">
          <BellRing size={14} aria-hidden="true" /> <span>تذكير {fmt(r.remindAt)}{r.note ? ` — ${r.note}` : ""}</span>
          <form action={cancelReminder} className="ms-auto">
            <input type="hidden" name="id" value={r.id} />
            <button className="rounded p-0.5 hover:bg-black/10" aria-label="إلغاء التذكير" title="إلغاء التذكير"><X size={14} /></button>
          </form>
        </li>
      ))}
    </ul>
  );
}

export async function PrivateNoteCard({ userId, type, id }: { userId: string; type: "tx" | "client"; id: string }) {
  const n = await db.privateNote.findUnique({ where: { userId_targetType_targetId: { userId, targetType: type, targetId: id } } });
  return (
    <section className="card p-4 space-y-2 private-note" aria-labelledby={`pn-${id}`}>
      <h2 id={`pn-${id}`} className="flex items-center gap-2 font-semibold"><Lock size={15} aria-hidden="true" /> ملاحظتي الخاصة</h2>
      <p className="text-xs text-neutral-500">لا يراها أحد غيرك — لا الزملاء ولا العميل ولا فوزي.</p>
      <ActionForm action={savePrivateNote} submitLabel="حفظ" resetOnSuccess={false} className="space-y-2">
        <input type="hidden" name="type" value={type} />
        <input type="hidden" name="id" value={id} />
        <textarea name="body" defaultValue={n?.body ?? ""} rows={3} maxLength={4000} className="input text-sm" placeholder="اكتب ما تريد تذكّره عن هذه المعاملة…" aria-label="ملاحظتي الخاصة" />
      </ActionForm>
      {n && <p className="text-[11px] text-neutral-500">آخر تعديل {fmt(n.updatedAt)}</p>}
    </section>
  );
}

