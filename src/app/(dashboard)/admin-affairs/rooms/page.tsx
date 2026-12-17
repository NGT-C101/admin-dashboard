// إدارة القاعات: القاعات وسعتها وتجهيزاتها، والإشغال آخر 30 يوماً، والحجوزات القادمة
import Link from "next/link";
import { CalendarClock, DoorOpen, Gauge } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import { Field } from "@/components/ui/Field";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { roomBookingNumber, utilization } from "@/lib/office";
import { DAY_MS, isWeekend, riyadhHM, riyadhToday } from "@/lib/time";
import { cancelBooking, saveRoom, toggleRoom } from "./actions";

export const metadata = { title: "القاعات" };

function RoomFields({ r }: { r?: { id: string; name: string; capacity: number; location: string | null; equipment: string | null } }) {
  return (
    <>
      {r && <input type="hidden" name="id" value={r.id} />}
      <Field label="الاسم"><input name="name" required maxLength={60} defaultValue={r?.name} placeholder="قاعة الاجتماعات الكبرى" className="input" /></Field>
      <Field label="السعة"><input name="capacity" type="number" min={1} max={200} required defaultValue={r?.capacity ?? 6} className="input" /></Field>
      <Field label="المكان"><input name="location" maxLength={80} defaultValue={r?.location ?? ""} placeholder="الدور الأول" className="input" /></Field>
      <Field label="التجهيزات"><input name="equipment" maxLength={200} defaultValue={r?.equipment ?? ""} placeholder="شاشة، اتصال مرئي، سبورة" className="input" /></Field>
    </>
  );
}

export default async function RoomsAdminPage() {
  const user = await requireSection("admin-affairs");
  const edit = can(user, "admin-affairs", "EDIT");
  const today = riyadhToday();
  const now = new Date();
  const since = new Date(today.getTime() - 30 * DAY_MS - 3 * 3600000);
  const dayFrom = new Date(today.getTime() - 3 * 3600000);
  const [rooms, past, upcoming, todayCount] = await Promise.all([
    db.room.findMany({ orderBy: [{ active: "desc" }, { order: "asc" }, { name: "asc" }] }),
    db.roomBooking.findMany({ where: { cancelledAt: null, startsAt: { gte: since, lt: dayFrom } }, select: { roomId: true, startsAt: true, endsAt: true } }),
    db.roomBooking.findMany({ where: { cancelledAt: null, endsAt: { gte: now } }, include: { room: { select: { name: true } }, organizer: { select: { name: true } }, attendees: { select: { id: true } } }, orderBy: { startsAt: "asc" }, take: 40 }),
    db.roomBooking.count({ where: { cancelledAt: null, startsAt: { gte: dayFrom, lt: new Date(dayFrom.getTime() + DAY_MS) } } }),
  ]);
  const workDays = Array.from({ length: 30 }, (_, i) => new Date(today.getTime() - (i + 1) * DAY_MS)).filter((d) => !isWeekend(d)).length;
  const mins = (b: { startsAt: Date; endsAt: Date }) => (b.endsAt.getTime() - b.startsAt.getTime()) / 60000;
  const active = rooms.filter((r) => r.active);
  const util = utilization(past.reduce((s, b) => s + mins(b), 0), active.length, workDays);
  const perRoom = new Map<string, { n: number; m: number }>();
  for (const b of past) { const x = perRoom.get(b.roomId) ?? { n: 0, m: 0 }; x.n++; x.m += mins(b); perRoom.set(b.roomId, x); }

  return (
    <div className="space-y-6">
      <PageHeader title="القاعات" subtitle="القاعات وتجهيزاتها ونسبة إشغالها — الحجز نفسه متاح لكل الموظفين من «حجز القاعات»"
        crumbs={[{ label: "الشؤون الإدارية" }, { label: "القاعات" }]}
        actions={<Link href="/me/rooms" prefetch={false} className="btn-primary">جدول الحجز</Link>} />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-3">
        <Kpi label="القاعات المتاحة" value={active.length} icon={DoorOpen} />
        <Kpi label="حجوزات اليوم" value={todayCount} icon={CalendarClock} />
        <Kpi label="الإشغال (آخر 30 يوماً)" value={`${util}%`} hint="من 8 ساعات عمل يومياً" icon={Gauge} />
      </div>

      <section className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>القاعة</th><th>السعة</th><th>التجهيزات</th><th>حجوزات 30 يوماً</th><th>الإشغال</th><th /></tr></thead>
          <tbody>
            {rooms.map((r) => {
              const u = perRoom.get(r.id);
              return (
                <tr key={r.id} className={r.active ? "" : "opacity-50"}>
                  <td><b>{r.name}</b>{r.location && <span className="block text-xs text-neutral-500">{r.location}</span>}</td>
                  <td className="tabular-nums">{r.capacity}</td>
                  <td className="text-xs">{r.equipment ?? "—"}</td>
                  <td className="tabular-nums">{u?.n ?? 0}</td>
                  <td className="tabular-nums">{utilization(u?.m ?? 0, 1, workDays)}%</td>
                  <td>
                    {edit && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Collapsible label="تعديل"><ActionForm action={saveRoom} submitLabel="حفظ" resetOnSuccess={false} className="grid gap-2 sm:grid-cols-2"><RoomFields r={r} /></ActionForm></Collapsible>
                        <form action={toggleRoom}><input type="hidden" name="id" value={r.id} /><button className="text-xs link">{r.active ? "إيقاف" : "تفعيل"}</button></form>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
            {rooms.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-neutral-500">لا توجد قاعات — أضف أول قاعة.</td></tr>}
          </tbody>
        </table>
        {edit && (
          <div className="border-t border-neutral-100 p-4">
            <Collapsible label="إضافة قاعة"><ActionForm action={saveRoom} submitLabel="إضافة" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><RoomFields /></ActionForm></Collapsible>
          </div>
        )}
      </section>

      <section className="card p-0">
        <h2 className="p-4 text-base font-bold">الحجوزات القادمة</h2>
        <ul className="divide-y divide-neutral-100">
          {upcoming.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span className="w-40 text-xs text-neutral-600">{formatDate(b.startsAt)}<span className="block tabular-nums" dir="ltr">{riyadhHM(b.startsAt)}–{riyadhHM(b.endsAt)}</span></span>
              <span className="min-w-0 flex-1"><b>{b.title}</b> <span className="text-xs text-neutral-500">· {b.room.name} · {b.organizer.name} · {1 + b.attendees.length + b.guests} أشخاص · <span dir="ltr">{roomBookingNumber(b.number)}</span>{b.clientBookingId ? " · زيارة عميل" : ""}</span>{b.notes && <span className="block text-xs text-neutral-500">{b.notes}</span>}</span>
              {edit && (
                <ActionForm action={cancelBooking} submitLabel="إلغاء" tone="danger" resetOnSuccess={false}><input type="hidden" name="id" value={b.id} /></ActionForm>
              )}
            </li>
          ))}
          {upcoming.length === 0 && <li className="p-6 text-center text-sm text-neutral-500">لا توجد حجوزات قادمة.</li>}
        </ul>
      </section>
    </div>
  );
}
