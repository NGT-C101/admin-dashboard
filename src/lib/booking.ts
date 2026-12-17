// مواعيد العملاء من البوابة: الأوقات المتاحة (أيام العمل، بلا العطلات الرسمية) وسعة كل موعد
import "server-only";
import type { BookingKind, BookingStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { holidaySet } from "@/lib/leave";
import { DAY_MS, dateKey, isWeekend, riyadhDateTime, riyadhToday } from "@/lib/time";

export const BOOKING = {
  hours: ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00"], // بداية كل موعد بتوقيت السعودية
  minutes: 45, // مدة الموعد
  capacity: 2, // مواعيد متزامنة كحد أقصى (أكثر من موظف)
  daysAhead: 21, // أبعد موعد يمكن حجزه
  leadHours: 18, // أقرب موعد: بعد 18 ساعة على الأقل ليتسنى التأكيد
  openPerClient: 2, // مواعيد قائمة لكل عميل
  dailyPerClient: 4, // طلبات حجز في اليوم
};

export const BOOKING_KIND_LABELS: Record<BookingKind, string> = { OFFICE: "زيارة مكتبنا", VIDEO: "اجتماع مرئي", CALL: "مكالمة هاتفية" };
export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  REQUESTED: "بانتظار التأكيد", CONFIRMED: "مؤكد", DECLINED: "اعتذار", CANCELLED: "ملغى", DONE: "تم",
};
export const BOOKING_STATUS_TONE: Record<BookingStatus, string> = {
  REQUESTED: "bg-amber-50 text-amber-800 ring-amber-200", CONFIRMED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  DECLINED: "bg-rose-50 text-rose-800 ring-rose-200", CANCELLED: "bg-neutral-100 text-neutral-600 ring-neutral-200", DONE: "bg-sky-50 text-sky-800 ring-sky-200",
};
export const OPEN_BOOKING: BookingStatus[] = ["REQUESTED", "CONFIRMED"];

export type Slot = { at: Date; hm: string; free: boolean };
export type SlotDay = { day: Date; slots: Slot[] };

/** الأيام والأوقات القادمة مع حالة كل موعد (متاح / ممتلئ) */
export async function bookingSlots(now = new Date()): Promise<SlotDay[]> {
  const today = riyadhToday(now);
  const last = new Date(today.getTime() + BOOKING.daysAhead * DAY_MS);
  const earliest = now.getTime() + BOOKING.leadHours * 3600_000;
  const [holidays, taken] = await Promise.all([
    holidaySet(today, last),
    db.clientBooking.groupBy({ by: ["startsAt"], where: { status: { in: OPEN_BOOKING }, startsAt: { gte: now, lte: new Date(last.getTime() + DAY_MS) } }, _count: true }),
  ]);
  const load = new Map(taken.map((t) => [t.startsAt.getTime(), t._count]));
  const days: SlotDay[] = [];
  for (let t = today.getTime() + DAY_MS; t <= last.getTime(); t += DAY_MS) {
    const day = new Date(t);
    if (isWeekend(day) || holidays.has(dateKey(day))) continue;
    const slots = BOOKING.hours
      .map((hm) => ({ at: riyadhDateTime(day, hm), hm }))
      .filter((s) => s.at.getTime() >= earliest)
      .map((s) => ({ ...s, free: (load.get(s.at.getTime()) ?? 0) < BOOKING.capacity }));
    if (slots.length) days.push({ day, slots });
  }
  return days;
}

/** هل الوقت المطلوب أحد المواعيد المتاحة فعلاً الآن؟ */
export async function slotAvailable(at: Date, now = new Date()) {
  const days = await bookingSlots(now);
  return days.some((d) => d.slots.some((s) => s.free && s.at.getTime() === at.getTime()));
}
