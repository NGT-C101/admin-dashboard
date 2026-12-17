// شبكة اليوم: صف لكل قاعة وخط زمني من بداية الدوام لنهايته، والحجوزات كتل في أماكنها
import { DAY_END, DAY_START, slotBox } from "@/lib/office";
import { hmToMinutes, riyadhHM } from "@/lib/time";

type B = { id: string; title: string; startsAt: Date; endsAt: Date; roomId: string; organizer: { name: string }; mine: boolean };

export default function RoomGrid({ rooms, bookings, nowMin }: { rooms: { id: string; name: string; capacity: number }[]; bookings: B[]; nowMin: number | null }) {
  const hours = Array.from({ length: DAY_END - DAY_START }, (_, i) => DAY_START + i);
  const now = nowMin !== null ? slotBox(nowMin, nowMin) : null;
  return (
    <div className="card overflow-x-auto p-4">
      <div className="min-w-[760px]">
        <div className="flex">
          <div className="w-36 shrink-0" />
          <div className="relative h-5 flex-1 text-[10px] text-neutral-500">
            {hours.map((h, i) => <span key={h} className="absolute" style={{ insetInlineStart: `${(i / hours.length) * 100}%` }}>{h}:00</span>)}
          </div>
        </div>
        {rooms.map((r) => (
          <div key={r.id} className="flex items-stretch border-t border-neutral-100 py-1.5">
            <div className="w-36 shrink-0 pe-2 text-sm"><b>{r.name}</b><span className="block text-[11px] text-neutral-500">{r.capacity} أشخاص</span></div>
            <div className="relative h-12 flex-1 rounded-lg bg-neutral-50">
              {hours.map((h, i) => <span key={h} className="absolute inset-y-0 border-s border-neutral-200/70" style={{ insetInlineStart: `${(i / hours.length) * 100}%` }} />)}
              {now && <span className="absolute inset-y-0 z-10 border-s-2 border-rose-400" style={{ insetInlineStart: `${now.start}%` }} title="الآن" />}
              {bookings.filter((b) => b.roomId === r.id).map((b) => {
                const s = riyadhHM(b.startsAt), e = riyadhHM(b.endsAt);
                const box = slotBox(hmToMinutes(s), hmToMinutes(e));
                return (
                  <div key={b.id} title={`${b.title} — ${s}–${e} — ${b.organizer.name}`}
                    className={`absolute inset-y-1 overflow-hidden rounded-md px-1.5 text-[11px] leading-tight ${b.mine ? "bg-gold-200 text-navy-900 ring-1 ring-gold-400" : "bg-navy-100 text-navy-900 ring-1 ring-navy-200"}`}
                    style={{ insetInlineStart: `${box.start}%`, width: `${box.size}%` }}>
                    <span className="block truncate font-semibold">{b.title}</span>
                    <span className="block truncate text-[10px] text-neutral-600" dir="ltr">{s}–{e}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {rooms.length === 0 && <p className="py-6 text-center text-sm text-neutral-500">لم تُضف قاعات بعد — تضيفها الشؤون الإدارية.</p>}
      </div>
    </div>
  );
}
