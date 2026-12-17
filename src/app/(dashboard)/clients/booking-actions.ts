"use server";

// مواعيد العملاء المحجوزة من البوابة: التأكيد، الاعتذار، الإلغاء، تسجيل انعقاد الموعد
import { revalidatePath } from "next/cache";
import { can, requireUser } from "@/lib/auth";
import { BOOKING_KIND_LABELS } from "@/lib/booking";
import { pushClientBooking } from "@/lib/client-push";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { riyadhHM } from "@/lib/time";

const NO = "لا تملك صلاحية إدارة مواعيد العملاء";

function refresh(token: string | null, clientId: string) {
  revalidatePath("/clients/bookings");
  revalidatePath("/clients/calendar");
  revalidatePath(`/clients/directory/${clientId}`);
  if (token) revalidatePath(`/portal/${token}`, "layout");
}

async function load(fd: FormData) {
  return db.clientBooking.findUnique({ where: { id: String(fd.get("id") ?? "") }, include: { client: { select: { id: true, name: true, portalToken: true } } } });
}

// إشعار العميل بالتحديث (نص عام) إن كانت بوابته فعّالة
function pushClient(b: { clientId: string; client: { portalToken: string | null } }) {
  if (b.client.portalToken) void pushClientBooking(b.clientId).catch((e) => console.error("client booking push failed", e));
}

export async function confirmBooking(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!can(user, "clients", "EDIT")) return { error: NO };
  const b = await load(fd);
  if (!b) return { error: "الموعد غير موجود" };
  if (b.status !== "REQUESTED") return { error: "تم البت في هذا الموعد مسبقاً" };
  if (b.startsAt <= new Date()) return { error: "مضى وقت هذا الموعد" };
  const handlerId = String(fd.get("handledById") ?? "") || user.id;
  const handler = await db.user.findFirst({ where: { id: handlerId, active: true }, select: { id: true, name: true } });
  if (!handler) return { error: "يرجى اختيار الموظف المسؤول" };
  const note = String(fd.get("staffNote") ?? "").trim().slice(0, 500) || null;
  await db.$transaction(async (tx) => {
    const it = await tx.interaction.create({
      data: {
        clientId: b.clientId, type: b.kind === "CALL" ? "CALL" : "MEETING", occurredAt: b.startsAt,
        summary: `موعد محجوز من البوابة (${BOOKING_KIND_LABELS[b.kind]}): ${b.topic}`.slice(0, 1000),
        attendees: b.contactName, createdById: handler.id, assigneeId: handler.id,
      },
    });
    await tx.clientBooking.update({ where: { id: b.id }, data: { status: "CONFIRMED", staffNote: note, handledById: handler.id, handledAt: new Date(), interactionId: it.id } });
  });
  if (handler.id !== user.id) {
    await notify({ to: [handler.id], actorId: user.id, kind: "CLIENT", href: "/clients/bookings", title: `أُسند إليك موعد مع العميل ${b.client.name}`, body: `${BOOKING_KIND_LABELS[b.kind]} · ${riyadhHM(b.startsAt)} — ${b.topic}` });
  }
  pushClient(b);
  refresh(b.client.portalToken, b.clientId);
  return { success: "تم تأكيد الموعد، ويظهر للعميل في بوابته وفي تقويم المتابعات" };
}

export async function declineBooking(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!can(user, "clients", "EDIT")) return { error: NO };
  const b = await load(fd);
  if (!b) return { error: "الموعد غير موجود" };
  if (b.status !== "REQUESTED" && b.status !== "CONFIRMED") return { error: "لا يمكن تعديل هذا الموعد" };
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 500);
  if (reason.length < 5) return { error: "يرجى كتابة سبب الاعتذار أو الإلغاء ليظهر للعميل (مع اقتراح بديل إن أمكن)" };
  await db.$transaction(async (tx) => {
    await tx.clientBooking.update({ where: { id: b.id }, data: { status: b.status === "REQUESTED" ? "DECLINED" : "CANCELLED", staffNote: reason, handledById: b.handledById ?? user.id, handledAt: new Date(), interactionId: null } });
    if (b.interactionId) await tx.interaction.deleteMany({ where: { id: b.interactionId, minutes: null } }); // موعد لم ينعقد
  });
  pushClient(b);
  refresh(b.client.portalToken, b.clientId);
  return { success: b.status === "REQUESTED" ? "تم الاعتذار عن الموعد وإبلاغ العميل بالسبب" : "تم إلغاء الموعد وإبلاغ العميل بالسبب" };
}

export async function markBookingDone(fd: FormData) {
  const user = await requireUser();
  if (!can(user, "clients", "EDIT")) return;
  const b = await load(fd);
  if (!b || b.status !== "CONFIRMED" || b.startsAt > new Date()) return;
  await db.clientBooking.update({ where: { id: b.id }, data: { status: "DONE" } });
  refresh(b.client.portalToken, b.clientId);
}
