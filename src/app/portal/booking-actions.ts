"use server";

// حجز موعد من بوابة العميل وإلغاؤه (بالرمز السري للبوابة)
import type { BookingKind } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { BOOKING, BOOKING_KIND_LABELS, OPEN_BOOKING, slotAvailable } from "@/lib/booking";
import { portalClient, portalHref } from "@/lib/client-portal";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { notify, sectionUsers } from "@/lib/notifications";
import { localizeResult } from "@/lib/portal-i18n";
import { DAY_MS, riyadhHM } from "@/lib/time";

const BAD = "الرابط غير صالح أو أُوقف. يسعدنا تواصلكم معنا مباشرة.";
const KINDS: BookingKind[] = ["OFFICE", "VIDEO", "CALL"];

async function recipients(accountManagerId: string | null) {
  return accountManagerId ? [accountManagerId] : await sectionUsers("clients", "MANAGE");
}

async function portalBookImpl(_p: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get("portal") ?? "");
  const client = await portalClient(token);
  if (!client) return { error: BAD };
  const kind = String(fd.get("kind") ?? "") as BookingKind;
  if (!KINDS.includes(kind)) return { error: "يرجى اختيار نوع الموعد" };
  const raw = String(fd.get("slot") ?? "");
  const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/.test(raw) ? new Date(raw) : null;
  if (!at || Number.isNaN(at.getTime())) return { error: "يرجى اختيار الموعد" };
  const topic = String(fd.get("topic") ?? "").trim().slice(0, 500);
  const contactName = String(fd.get("contactName") ?? "").trim().slice(0, 100);
  const phone = String(fd.get("phone") ?? "").replace(/[\s-]/g, "").slice(0, 20);
  if (topic.length < 5) return { error: "يرجى كتابة موضوع الموعد" };
  if (contactName.length < 3) return { error: "يرجى كتابة اسم الحاضر" };
  if (phone && !/^\+?\d{8,15}$/.test(phone)) return { error: "رقم الجوال غير صحيح" };
  const now = new Date();
  const [open, today] = await Promise.all([
    db.clientBooking.count({ where: { clientId: client.id, status: { in: OPEN_BOOKING }, startsAt: { gte: now } } }),
    db.clientBooking.count({ where: { clientId: client.id, createdAt: { gte: new Date(now.getTime() - DAY_MS) } } }),
  ]);
  if (today >= BOOKING.dailyPerClient) return { error: "تم بلوغ الحد اليومي لطلبات المواعيد. يرجى التواصل معنا." };
  if (open >= BOOKING.openPerClient) return { error: "لديكم مواعيد قائمة بالحد الأقصى — يمكن إلغاء أحدها أو انتظار انعقاده" };
  if (!(await slotAvailable(at, now))) return { error: "هذا الموعد لم يعد متاحاً — يرجى اختيار موعد آخر" };
  await db.clientBooking.create({ data: { clientId: client.id, kind, startsAt: at, topic, contactName, phone: phone || null } });
  const day = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Riyadh" }).format(at);
  await notify({
    to: await recipients(client.accountManagerId), actorId: null, kind: "CLIENT", href: "/clients/bookings",
    title: `طلب موعد من العميل عبر البوابة — ${client.name}`, body: `${BOOKING_KIND_LABELS[kind]} · ${day} ${riyadhHM(at)} — ${topic}`,
  });
  revalidatePath(portalHref(token, "/booking"));
  revalidatePath("/clients/bookings");
  return { success: "تم استلام طلب الموعد، وسيؤكده فريقنا ويصلكم الرد هنا." };
}

async function portalCancelBookingImpl(_p: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get("portal") ?? "");
  const client = await portalClient(token);
  if (!client) return { error: BAD };
  const b = await db.clientBooking.findFirst({ where: { id: String(fd.get("id") ?? ""), clientId: client.id } });
  if (!b) return { error: "الموعد غير موجود" };
  if (!OPEN_BOOKING.includes(b.status) || b.startsAt <= new Date()) return { error: "لا يمكن إلغاء هذا الموعد" };
  await db.$transaction(async (tx) => {
    await tx.clientBooking.update({ where: { id: b.id }, data: { status: "CANCELLED", interactionId: null } });
    if (b.interactionId) await tx.interaction.deleteMany({ where: { id: b.interactionId, minutes: null } }); // موعد لم ينعقد: يُحذف من سجل التواصل
  });
  const to = b.handledById ? [b.handledById] : await recipients(client.accountManagerId);
  await notify({ to, actorId: null, kind: "CLIENT", href: "/clients/bookings", title: `ألغى العميل موعده — ${client.name}`, body: `${BOOKING_KIND_LABELS[b.kind]} · ${riyadhHM(b.startsAt)} — ${b.topic}` });
  revalidatePath(portalHref(token, "/booking"));
  revalidatePath("/clients/bookings");
  return { success: "تم إلغاء الموعد." };
}

export async function portalBook(p: FormState, fd: FormData): Promise<FormState> {
  return localizeResult(await portalBookImpl(p, fd));
}
export async function portalCancelBooking(p: FormState, fd: FormData): Promise<FormState> {
  return localizeResult(await portalCancelBookingImpl(p, fd));
}
