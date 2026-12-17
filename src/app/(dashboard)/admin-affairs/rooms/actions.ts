"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { can, requireSection, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import type { FormState } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { bookingError, overlaps, weeklyDays } from "@/lib/office";
import { countText } from "@/lib/hr";
import { dateKey, hmToMinutes, parseDateKey, riyadhDateTime, riyadhToday } from "@/lib/time";

const refresh = () => {
  revalidatePath("/me/rooms");
  revalidatePath("/admin-affairs/rooms");
  revalidatePath("/me");
};
const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max) || null;

// ——— القاعات (الشؤون الإدارية) ———
export async function saveRoom(_p: FormState, fd: FormData): Promise<FormState> {
  await requireSection("admin-affairs", "EDIT");
  const id = str(fd, "id", 40);
  const name = str(fd, "name", 60);
  if (!name || name.length < 2) return { error: "اكتب اسم القاعة" };
  const capacity = Number(fd.get("capacity"));
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 200) return { error: "السعة من 1 إلى 200" };
  const dup = await db.room.findFirst({ where: { name, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
  if (dup) return { error: "يوجد قاعة بهذا الاسم" };
  const data = { name, capacity, location: str(fd, "location", 80), equipment: str(fd, "equipment", 200) };
  if (id) await db.room.update({ where: { id }, data });
  else await db.room.create({ data: { ...data, order: await db.room.count() } });
  refresh();
  return { success: id ? "تم الحفظ" : "أُضيفت القاعة" };
}

export async function toggleRoom(fd: FormData) {
  await requireSection("admin-affairs", "EDIT");
  const r = await db.room.findUnique({ where: { id: String(fd.get("id")) }, select: { id: true, active: true } });
  if (!r) return;
  await db.room.update({ where: { id: r.id }, data: { active: !r.active } });
  refresh();
}

// ——— الحجز (لكل الموظفين) ———
export async function bookRoom(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const room = await db.room.findFirst({ where: { id: String(fd.get("roomId") ?? ""), active: true } });
  if (!room) return { error: "اختر القاعة" };
  const title = str(fd, "title", 120);
  if (!title || title.length < 3) return { error: "اكتب موضوع الاجتماع" };
  const dayKey = String(fd.get("date") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return { error: "حدد التاريخ" };
  const sHM = String(fd.get("start") ?? ""), eHM = String(fd.get("end") ?? "");
  if (!/^\d{2}:\d{2}$/.test(sHM) || !/^\d{2}:\d{2}$/.test(eHM)) return { error: "حدد وقت البداية والنهاية" };
  const day0 = parseDateKey(dayKey);
  const now = new Date();
  const err = bookingError(hmToMinutes(sHM), hmToMinutes(eHM), riyadhDateTime(day0, sHM), now);
  if (err) return { error: err };
  const attendeeIds = [...new Set(fd.getAll("attendees").map(String).filter((a) => a && a !== user.id))].slice(0, 60);
  const attendees = attendeeIds.length ? await db.user.findMany({ where: { id: { in: attendeeIds }, active: true }, select: { id: true, name: true } }) : [];
  const guests = Number(fd.get("guests") || 0);
  if (!Number.isInteger(guests) || guests < 0 || guests > 100) return { error: "عدد الضيوف غير صحيح" };
  const people = 1 + attendees.length + guests;
  if (people > room.capacity) return { error: `القاعة تتسع لـ ${room.capacity} أشخاص والحضور ${people}` };
  const weeks = Number(fd.get("weeks") || 1);
  const clientBookingId = str(fd, "clientBookingId", 40);
  if (clientBookingId && !(await db.clientBooking.findFirst({ where: { id: clientBookingId, kind: "OFFICE", status: "CONFIRMED" }, select: { id: true } }))) return { error: "موعد العميل غير موجود أو غير مؤكد" };
  const slots = weeklyDays(day0, weeks).map((d) => ({ startsAt: riyadhDateTime(d, sHM), endsAt: riyadhDateTime(d, eHM) }));
  const seriesId = slots.length > 1 ? randomUUID() : null;

  const conflict = await db.$transaction(async (tx) => {
    // قفل على القاعة حتى لا يُحجز الوقت نفسه مرتين في اللحظة نفسها
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"room:" + room.id}))`;
    const taken = await tx.roomBooking.findMany({
      where: { roomId: room.id, cancelledAt: null, startsAt: { lt: slots[slots.length - 1].endsAt }, endsAt: { gt: slots[0].startsAt } },
      select: { startsAt: true, endsAt: true, title: true },
    });
    const clash = slots.filter((s) => taken.some((t) => overlaps(s, t)));
    if (clash.length) return clash;
    for (const s of slots) {
      await tx.roomBooking.create({
        data: {
          roomId: room.id, title, ...s, organizerId: user.id, guests, seriesId, notes: str(fd, "notes", 300),
          clientBookingId: s === slots[0] ? clientBookingId : null, attendees: { connect: attendees.map((a) => ({ id: a.id })) },
        },
      });
    }
    return null;
  });
  if (conflict) return { error: `القاعة محجوزة في ${conflict.map((c) => formatDate(c.startsAt)).join("، ")} — اختر وقتاً أو قاعة أخرى` };

  // تنبيه (لا يمنع): حضور لديهم اجتماع آخر أو إجازة معتمدة في اليوم الأول
  const warns: string[] = [];
  if (attendees.length) {
    const s = slots[0];
    const busy = await db.roomBooking.findMany({
      where: { cancelledAt: null, roomId: { not: room.id }, startsAt: { lt: s.endsAt }, endsAt: { gt: s.startsAt }, OR: [{ organizerId: { in: attendees.map((a) => a.id) } }, { attendees: { some: { id: { in: attendees.map((a) => a.id) } } } }] },
      select: { organizerId: true, attendees: { select: { id: true } } },
    });
    const busyIds = new Set(busy.flatMap((b) => [b.organizerId, ...b.attendees.map((a) => a.id)]));
    const onLeave = await db.leaveRequest.findMany({
      where: { status: "APPROVED", kind: "LEAVE", startDate: { lte: day0 }, endDate: { gte: day0 }, employee: { userId: { in: attendees.map((a) => a.id) } } },
      select: { employee: { select: { userId: true } } },
    });
    const leaveIds = new Set(onLeave.map((l) => l.employee.userId));
    const b = attendees.filter((a) => busyIds.has(a.id)).map((a) => a.name);
    const l = attendees.filter((a) => leaveIds.has(a.id)).map((a) => a.name);
    if (b.length) warns.push(`لديهم اجتماع آخر في الوقت نفسه: ${b.join("، ")}`);
    if (l.length) warns.push(`في إجازة ذلك اليوم: ${l.join("، ")}`);
    await notify({
      to: attendees.map((a) => a.id), actorId: user.id, kind: "OFFICE", href: `/me/rooms?d=${dayKey}`,
      title: `دعوة لاجتماع «${title}» — ${room.name}، ${formatDate(day0)} ${sHM}${slots.length > 1 ? ` (أسبوعياً، ${countText(slots.length, ["مرة", "مرتان", "مرات", "مرة"])})` : ""}`,
    });
  }
  refresh();
  return { success: [`تم حجز ${room.name}${slots.length > 1 ? ` لمدة ${countText(slots.length, ["أسبوع", "أسبوعين", "أسابيع", "أسبوعاً"])}` : ""}`, ...warns.map((w) => `تنبيه — ${w}`)].join("\n") };
}

export async function cancelBooking(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const b = await db.roomBooking.findUnique({ where: { id: String(fd.get("id")) }, include: { room: { select: { name: true } }, attendees: { select: { id: true } } } });
  if (!b || b.cancelledAt) return { error: "الحجز غير موجود" };
  if (b.organizerId !== user.id && !can(user, "admin-affairs", "EDIT")) return { error: "يلغي الحجز صاحبه أو الشؤون الإدارية" };
  const series = fd.get("scope") === "series" && b.seriesId;
  const now = new Date();
  const where = series ? { seriesId: b.seriesId, cancelledAt: null, startsAt: { gte: b.startsAt } } : { id: b.id };
  const n = (await db.roomBooking.updateMany({ where, data: { cancelledAt: now } })).count;
  const to = [...new Set([...b.attendees.map((a) => a.id), b.organizerId])].filter((u) => u !== user.id);
  if (to.length && b.endsAt > now)
    await notify({ to, actorId: user.id, kind: "OFFICE", href: `/me/rooms?d=${dateKey(riyadhToday(b.startsAt))}`, title: `أُلغي اجتماع «${b.title}» — ${b.room.name}${series && n > 1 ? ` (${countText(n, ["موعد", "موعدان", "مواعيد", "موعداً"])})` : ""}` });
  refresh();
  return { success: n > 1 ? `أُلغي ${countText(n, ["موعد", "موعدان", "مواعيد", "موعداً"])}` : "أُلغي الحجز" };
}
