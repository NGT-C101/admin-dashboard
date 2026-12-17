// بوابة العميل: حجز موعد مع فريقنا (زيارة / اجتماع مرئي / مكالمة) ومتابعة المواعيد
import { CalendarClock, MapPin, Phone, Video } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import { portalBook, portalCancelBooking } from "@/app/portal/booking-actions";
import { BOOKING, BOOKING_STATUS_TONE, OPEN_BOOKING, bookingSlots } from "@/lib/booking";
import { portalClient } from "@/lib/client-portal";
import { db } from "@/lib/db";
import { portalT } from "@/lib/portal-i18n";

export async function generateMetadata() { return { title: (await portalT()).t.titles.booking }; }

const KIND_ICON = { OFFICE: MapPin, VIDEO: Video, CALL: Phone } as const;

export default async function PortalBooking({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const client = await portalClient(token);
  if (!client) return null;
  const { t: T, f } = await portalT();
  const t = T.book;
  const now = new Date();
  const [days, mine] = await Promise.all([
    bookingSlots(now),
    db.clientBooking.findMany({
      where: { clientId: client.id }, orderBy: { startsAt: "desc" }, take: 20,
      select: { id: true, kind: true, startsAt: true, topic: true, status: true, staffNote: true, handledBy: { select: { name: true } } },
    }),
  ]);
  const upcoming = mine.filter((b) => b.startsAt >= now && OPEN_BOOKING.includes(b.status)).reverse();
  const past = mine.filter((b) => !upcoming.includes(b));
  const freeCount = days.reduce((s, d) => s + d.slots.filter((x) => x.free).length, 0);

  const Item = ({ b, canCancel }: { b: (typeof mine)[number]; canCancel: boolean }) => {
    const Icon = KIND_ICON[b.kind];
    return (
      <li className="space-y-2 rounded-2xl border border-neutral-200 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 font-bold text-[#0d1a3d]"><Icon size={16} aria-hidden="true" /> {t.kinds[b.kind]}</p>
            <p className="mt-0.5 text-sm text-neutral-700">{f.day(b.startsAt)} · <span dir="ltr">{f.time(b.startsAt)}</span></p>
          </div>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${BOOKING_STATUS_TONE[b.status]}`}>{t.status[b.status]}</span>
        </div>
        <p className="whitespace-pre-line text-sm text-neutral-600">{b.topic}</p>
        {b.status === "CONFIRMED" && b.handledBy && <p className="text-xs text-neutral-500">{t.with} {b.handledBy.name}</p>}
        {b.staffNote && <p className="rounded-lg bg-neutral-50 p-2 text-sm"><b>{t.note}</b> <span className="whitespace-pre-line">{b.staffNote}</span></p>}
        {canCancel && (
          <ActionForm action={portalCancelBooking} submitLabel={t.cancel} pendingLabel={T.sending} confirm={t.cancelQ} tone="danger" className="space-y-2 [&_button]:!px-3 [&_button]:!py-1 [&_button]:text-xs">
            <input type="hidden" name="portal" value={token} />
            <input type="hidden" name="id" value={b.id} />
          </ActionForm>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-6 p-5 sm:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold"><CalendarClock size={22} aria-hidden="true" /> {t.title}</h1>
        <p className="mt-1 text-sm text-neutral-600">{t.intro}</p>
      </div>

      {upcoming.length > 0 && (
        <section aria-labelledby="up-h" className="space-y-2">
          <h2 id="up-h" className="font-bold">{t.mine} — {t.upcoming}</h2>
          <ul className="space-y-3">{upcoming.map((b) => <Item key={b.id} b={b} canCancel />)}</ul>
        </section>
      )}

      <section className="rounded-2xl border border-[#0d1a3d]/20 p-4" aria-labelledby="book-h">
        <h2 id="book-h" className="mb-1 font-bold">{t.newH}</h2>
        <p className="mb-3 text-xs text-neutral-500">{t.duration(BOOKING.minutes)} {t.limit(BOOKING.openPerClient)}</p>
        {freeCount === 0 ? <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{t.none}</p> : (
          <ActionForm action={portalBook} submitLabel={t.send} pendingLabel={T.sending} className="space-y-3">
            <input type="hidden" name="portal" value={token} />
            <fieldset>
              <legend className="mb-1 text-sm">{t.kind}</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {(["OFFICE", "VIDEO", "CALL"] as const).map((k, i) => {
                  const Icon = KIND_ICON[k];
                  return (
                    <label key={k} className="flex cursor-pointer items-center gap-2 rounded-xl border border-neutral-200 p-3 text-sm has-[:checked]:border-[#d4a548] has-[:checked]:bg-[#fbf5e6]">
                      <input type="radio" name="kind" value={k} defaultChecked={i === 0} className="accent-[#b8862b]" />
                      <Icon size={16} aria-hidden="true" /> {t.kinds[k]}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <label className="block text-sm"><span className="mb-1 block">{t.slot}</span>
              <select name="slot" required defaultValue="" className="input">
                <option value="" disabled>{t.pick}</option>
                {days.map((d) => (
                  <optgroup key={d.day.toISOString()} label={f.day(d.slots[0].at)}>
                    {d.slots.map((s) => <option key={s.hm} value={s.at.toISOString()} disabled={!s.free}>{f.time(s.at)}{s.free ? "" : ` — ${t.full}`}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <label className="block text-sm"><span className="mb-1 block">{t.topic}</span><textarea name="topic" required minLength={5} maxLength={500} rows={3} placeholder={t.topicPh} className="input" /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm"><span className="mb-1 block">{t.contact}</span><input name="contactName" required minLength={3} maxLength={100} className="input" /></label>
              <label className="block text-sm"><span className="mb-1 block">{t.phone}</span><input name="phone" type="tel" dir="ltr" maxLength={20} defaultValue={client.phone ?? ""} className="input" /></label>
            </div>
          </ActionForm>
        )}
      </section>

      <section aria-labelledby="past-h" className="space-y-2">
        <h2 id="past-h" className="font-bold">{upcoming.length ? t.past : t.mine}</h2>
        {past.length === 0 ? <p className="text-sm text-neutral-500">{t.noMine}</p> : <ul className="space-y-3">{past.map((b) => <Item key={b.id} b={b} canCancel={false} />)}</ul>}
      </section>
    </div>
  );
}
