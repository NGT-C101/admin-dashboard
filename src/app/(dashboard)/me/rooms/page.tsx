// حجز قاعات الاجتماعات (لكل الموظفين): شبكة اليوم، نموذج الحجز (مع التكرار الأسبوعي وموعد العميل)، وحجوزاتي القادمة
import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import RoomGrid from "@/components/office/RoomGrid";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { DAY_END, DAY_START, MAX_WEEKS, roomBookingNumber } from "@/lib/office";
import { DAY_MS, dateKey, hmToMinutes, parseDateKey, riyadhHM, riyadhToday } from "@/lib/time";
import { bookRoom, cancelBooking } from "../../admin-affairs/rooms/actions";

export const metadata = { title: "حجز القاعات" };

const TIMES = Array.from({ length: (DAY_END - DAY_START) * 4 + 1 }, (_, i) => {
  const m = DAY_START * 60 + i * 15;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});

export default async function RoomsPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const today = riyadhToday();
  const day = sp.d && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) ? parseDateKey(sp.d) : today;
  const from = new Date(day.getTime() - 3 * 3600000), to = new Date(from.getTime() + DAY_MS); // اليوم بتوقيت السعودية
  const now = new Date();
  const [rooms, dayBookings, mine, users, visits] = await Promise.all([
    db.room.findMany({ where: { active: true }, orderBy: [{ order: "asc" }, { name: "asc" }] }),
    db.roomBooking.findMany({ where: { cancelledAt: null, startsAt: { gte: from, lt: to } }, include: { organizer: { select: { name: true } }, attendees: { select: { id: true } } }, orderBy: { startsAt: "asc" } }),
    db.roomBooking.findMany({
      where: { cancelledAt: null, endsAt: { gte: now }, OR: [{ organizerId: user.id }, { attendees: { some: { id: user.id } } }] },
      include: { room: { select: { name: true } }, organizer: { select: { name: true } }, attendees: { select: { name: true } } }, orderBy: { startsAt: "asc" }, take: 30,
    }),
    db.user.findMany({ where: { active: true, id: { not: user.id } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.clientBooking.findMany({ where: { kind: "OFFICE", status: "CONFIRMED", startsAt: { gte: now, lt: new Date(now.getTime() + 30 * DAY_MS) }, roomBookings: { none: { cancelledAt: null } } }, select: { id: true, startsAt: true }, orderBy: { startsAt: "asc" }, take: 30 }),
  ]);
  const isToday = dateKey(day) === dateKey(today);
  const nowMin = isToday ? hmToMinutes(riyadhHM(now)) : null;
  const admin = can(user, "admin-affairs", "EDIT");
  const nav = (n: number) => `/me/rooms?d=${dateKey(new Date(day.getTime() + n * DAY_MS))}`;

  return (
    <div className="space-y-6">
      <PageHeader title="حجز القاعات" subtitle="اختر القاعة والوقت — يصل للحضور إشعار بالدعوة، ويظهر الاجتماع في تقويم جوالك"
        crumbs={[{ label: "خدماتي", href: "/me" }, { label: "حجز القاعات" }]}
        actions={admin ? <Link href="/admin-affairs/rooms" prefetch={false} className="btn-secondary">إدارة القاعات</Link> : undefined} />

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href={nav(-1)} prefetch={false} className="btn-secondary">اليوم السابق</Link>
        <b className="px-2">{formatDate(day)}{isToday ? " (اليوم)" : ""}</b>
        <Link href={nav(1)} prefetch={false} className="btn-secondary">اليوم التالي</Link>
        {!isToday && <Link href="/me/rooms" prefetch={false} className="link">العودة لليوم</Link>}
      </div>
      <RoomGrid rooms={rooms} nowMin={nowMin} bookings={dayBookings.map((b) => ({ ...b, mine: b.organizerId === user.id || b.attendees.some((a) => a.id === user.id) }))} />

      {rooms.length > 0 && (
        <section className="card p-5">
          <h2 className="mb-3 text-base font-bold">حجز جديد</h2>
          <ActionForm action={bookRoom} submitLabel="احجز" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="القاعة">
              <select name="roomId" required className="input">{rooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.capacity}){r.equipment ? ` — ${r.equipment}` : ""}</option>)}</select>
            </Field>
            <Field label="التاريخ"><DateField name="date" required defaultValue={dateKey(day)} /></Field>
            <Field label="من"><select name="start" defaultValue="10:00" className="input">{TIMES.slice(0, -1).map((t) => <option key={t} value={t}>{t}</option>)}</select></Field>
            <Field label="إلى"><select name="end" defaultValue="11:00" className="input">{TIMES.slice(1).map((t) => <option key={t} value={t}>{t}</option>)}</select></Field>
            <Field label="موضوع الاجتماع" wide><input name="title" required maxLength={120} placeholder="اجتماع الفريق الأسبوعي" className="input" /></Field>
            <Field label="ضيوف من خارج الفريق"><input name="guests" type="number" min={0} max={100} defaultValue={0} className="input" /></Field>
            <Field label="الحضور من الفريق (اضغط Ctrl لاختيار أكثر من واحد)" wide>
              <select name="attendees" multiple size={5} className="input">{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
            </Field>
            <Field label="يتكرر أسبوعياً">
              <select name="weeks" defaultValue="1" className="input">
                <option value="1">لا يتكرر</option>
                {Array.from({ length: MAX_WEEKS - 1 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>لمدة {n} أسابيع</option>)}
              </select>
            </Field>
            {visits.length > 0 && (
              <Field label="زيارة عميل مؤكدة (اختياري)">
                <select name="clientBookingId" defaultValue="" className="input">
                  <option value="">—</option>
                  {visits.map((v) => <option key={v.id} value={v.id}>زيارة عميل — {formatDate(v.startsAt)} {riyadhHM(v.startsAt)}</option>)}
                </select>
              </Field>
            )}
            <Field label="ملاحظات" wide><input name="notes" maxLength={300} placeholder="تجهيز الشاشة، ضيافة…" className="input" /></Field>
          </ActionForm>
        </section>
      )}

      <section className="card p-0">
        <h2 className="p-4 text-base font-bold">اجتماعاتي القادمة</h2>
        <ul className="divide-y divide-neutral-100">
          {mine.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span className="w-40 text-xs text-neutral-600">{formatDate(b.startsAt)}<span className="block tabular-nums" dir="ltr">{riyadhHM(b.startsAt)}–{riyadhHM(b.endsAt)}</span></span>
              <span className="min-w-0 flex-1">
                <b>{b.title}</b> <span className="text-xs text-neutral-500">· {b.room.name} · <span dir="ltr">{roomBookingNumber(b.number)}</span>{b.seriesId ? " · أسبوعي" : ""}</span>
                <span className="block text-xs text-neutral-500">المنظّم: {b.organizer.name}{b.attendees.length ? ` · الحضور: ${b.attendees.map((a) => a.name).join("، ")}` : ""}{b.guests ? ` · ضيوف: ${b.guests}` : ""}</span>
              </span>
              {(b.organizerId === user.id || admin) && (
                <ActionForm action={cancelBooking} submitLabel="إلغاء" tone="danger" resetOnSuccess={false} className="flex items-center gap-1">
                  <input type="hidden" name="id" value={b.id} />
                  {b.seriesId && <select name="scope" aria-label="نطاق الإلغاء" defaultValue="one" className="input !w-36 !py-1 text-xs"><option value="one">هذا الموعد</option><option value="series">هذا وما بعده</option></select>}
                </ActionForm>
              )}
            </li>
          ))}
          {mine.length === 0 && <li className="p-6 text-center text-sm text-neutral-500">لا توجد اجتماعات قادمة.</li>}
        </ul>
      </section>
    </div>
  );
}
