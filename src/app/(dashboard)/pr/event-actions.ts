"use server";

// الفعاليات والمؤتمرات: الفعالية، الفريق، المهام، الضيوف والدعوات، النتائج، الإلغاء
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { can, requireSection, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { type FormState, firstError } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { eventNumber } from "@/lib/pr";
import { savePrFiles } from "@/lib/pr-files";
import { num, optDate, optId, optRiyadhDateTime, reqText, riyadhDateTime, text } from "@/lib/pr-form";
import { deleteStoredFile } from "@/lib/storage";

const KINDS = ["HOSTED", "ATTENDED", "CONFERENCE", "EXHIBITION", "WORKSHOP", "SPONSORSHIP", "INTERNAL", "OTHER"] as const;
const GUEST = ["INVITED", "CONFIRMED", "ATTENDED", "DECLINED", "NO_SHOW"] as const;
const path = (id: string) => `/pr/events/${id}`;
function reval(id?: string) {
  revalidatePath("/pr/events");
  revalidatePath("/pr");
  if (id) revalidatePath(path(id));
}
const ids = (fd: FormData, k: string) => [...new Set(fd.getAll(k).map(String).filter(Boolean))];

// ===== الفعالية =====
const schema = z.object({
  title: reqText(3, 200, "يرجى كتابة اسم الفعالية"),
  kind: z.enum(KINDS),
  orgId: optId,
  location: text(300),
  startAt: riyadhDateTime("يرجى إدخال موعد بداية الفعالية"),
  endAt: optRiyadhDateTime,
  budget: num("الميزانية غير صحيحة", 100_000_000),
  objectives: text(3000),
  ownerId: optId,
});

export async function saveEvent(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("pr", "EDIT");
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  if (p.data.endAt && p.data.endAt < p.data.startAt) return { error: "موعد النهاية قبل موعد البداية" };
  const id = String(fd.get("id") ?? "");
  if (id) {
    const e = await db.prEvent.findUnique({ where: { id } });
    if (!e || e.status === "CANCELLED") return { error: "الفعالية غير متاحة" };
    await db.prEvent.update({ where: { id }, data: p.data });
    const err = await savePrFiles({ eventId: id }, fd, user.id);
    reval(id);
    return err ? { error: `حُفظت البيانات، لكن: ${err}` } : { success: "تم حفظ بيانات الفعالية" };
  }
  const team = (await db.user.findMany({ where: { id: { in: ids(fd, "team") }, active: true }, select: { id: true } })).map((u) => u.id);
  const e = await db.prEvent.create({
    data: { ...p.data, ownerId: p.data.ownerId ?? user.id, createdById: user.id, team: { create: team.map((userId) => ({ userId })) } },
  });
  await savePrFiles({ eventId: e.id }, fd, user.id);
  await notify({ to: [...team, e.ownerId], actorId: user.id, kind: "PR", href: path(e.id), title: `أُضفت إلى فريق الفعالية «${e.title}» (${eventNumber(e.number)})`, body: `الموعد: ${formatDateTime(e.startAt)}` });
  reval();
  redirect(path(e.id));
}

export async function addMembers(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("pr", "EDIT");
  const e = await db.prEvent.findUnique({ where: { id: String(fd.get("eventId")) }, include: { team: { select: { userId: true } } } });
  if (!e || e.status === "CANCELLED") return { error: "الفعالية غير متاحة" };
  const have = new Set(e.team.map((m) => m.userId));
  const add = (await db.user.findMany({ where: { id: { in: ids(fd, "team") }, active: true }, select: { id: true } })).map((u) => u.id).filter((x) => !have.has(x));
  if (!add.length) return { error: "اختر زميلاً واحداً على الأقل غير مضاف" };
  const role = String(fd.get("role") ?? "").trim().slice(0, 100) || null;
  await db.prEventMember.createMany({ data: add.map((userId) => ({ eventId: e.id, userId, role })) });
  await notify({ to: add, actorId: user.id, kind: "PR", href: path(e.id), title: `أُضفت إلى فريق الفعالية «${e.title}»`, body: `الموعد: ${formatDateTime(e.startAt)}` });
  reval(e.id);
  return { success: "تمت الإضافة إلى الفريق" };
}

export async function removeMember(fd: FormData) {
  await requireSection("pr", "EDIT");
  const m = await db.prEventMember.findUnique({ where: { id: String(fd.get("id")) } });
  if (!m) return;
  await db.prEventMember.delete({ where: { id: m.id } });
  reval(m.eventId);
}

// ===== المهام =====
const taskSchema = z.object({ eventId: z.string().min(1), title: reqText(2, 300, "يرجى كتابة المهمة"), assigneeId: optId, dueDate: optDate });

export async function addTask(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("pr", "EDIT");
  const p = taskSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const e = await db.prEvent.findUnique({ where: { id: p.data.eventId } });
  if (!e || e.status === "CANCELLED") return { error: "الفعالية غير متاحة" };
  await db.prEventTask.create({ data: p.data });
  await notify({ to: [p.data.assigneeId], actorId: user.id, kind: "PR", href: path(e.id), title: `مهمة جديدة في الفعالية «${e.title}»: ${p.data.title}` });
  reval(e.id);
  return { success: "تمت إضافة المهمة" };
}

// المهمة يُنجزها المسؤول عنها، أو من يعدّل العلاقات العامة
export async function toggleTask(fd: FormData) {
  const user = await requireUser();
  const t = await db.prEventTask.findUnique({ where: { id: String(fd.get("id")) } });
  if (!t || !(t.assigneeId === user.id || can(user, "pr", "EDIT"))) return;
  await db.prEventTask.update({ where: { id: t.id }, data: { doneAt: t.doneAt ? null : new Date() } });
  reval(t.eventId);
}

export async function deleteTask(fd: FormData) {
  await requireSection("pr", "EDIT");
  const t = await db.prEventTask.findUnique({ where: { id: String(fd.get("id")) } });
  if (!t) return;
  await db.prEventTask.delete({ where: { id: t.id } });
  reval(t.eventId);
}

// ===== الضيوف =====
const guestSchema = z.object({
  eventId: z.string().min(1), name: reqText(2, 150, "يرجى كتابة اسم الضيف"),
  organization: text(200), title: text(150), phone: text(40), note: text(500),
});

export async function addGuest(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("pr", "EDIT");
  const p = guestSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  await db.prEventGuest.create({ data: p.data });
  reval(p.data.eventId);
  return { success: "تمت إضافة الضيف" };
}

// دعوة عملاء من سجل العملاء دفعة واحدة
export async function inviteClients(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("pr", "EDIT");
  const eventId = String(fd.get("eventId"));
  const have = new Set((await db.prEventGuest.findMany({ where: { eventId, clientId: { not: null } }, select: { clientId: true } })).map((g) => g.clientId));
  const clients = (await db.client.findMany({
    where: { id: { in: ids(fd, "clientIds") }, archivedAt: null },
    select: { id: true, name: true, phone: true, companies: { take: 1, orderBy: { createdAt: "asc" }, select: { name: true } } },
  })).filter((c) => !have.has(c.id));
  if (!clients.length) return { error: "اختر عميلاً واحداً على الأقل غير مدعو" };
  await db.prEventGuest.createMany({ data: clients.map((c) => ({ eventId, clientId: c.id, name: c.name, phone: c.phone, organization: c.companies[0]?.name ?? null })) });
  reval(eventId);
  return { success: clients.length === 1 ? "تمت دعوة العميل" : `تمت دعوة ${clients.length} عملاء` };
}

export async function setGuestStatus(fd: FormData) {
  await requireSection("pr", "EDIT");
  const status = z.enum(GUEST).safeParse(fd.get("status"));
  const g = await db.prEventGuest.findUnique({ where: { id: String(fd.get("id")) } });
  if (!g || !status.success) return;
  await db.prEventGuest.update({ where: { id: g.id }, data: { status: status.data } });
  reval(g.eventId);
}

export async function deleteGuest(fd: FormData) {
  await requireSection("pr", "EDIT");
  const g = await db.prEventGuest.findUnique({ where: { id: String(fd.get("id")) } });
  if (!g) return;
  await db.prEventGuest.delete({ where: { id: g.id } });
  reval(g.eventId);
}

// ===== النتائج والإغلاق =====
const resultSchema = z.object({
  eventId: z.string().min(1),
  outcome: reqText(5, 5000, "يرجى كتابة نتائج الفعالية"),
  actualCost: num("التكلفة الفعلية غير صحيحة", 100_000_000),
  leads: num("عدد العملاء المحتملين غير صحيح", 100000, true),
  rating: z.string().optional().transform((v) => (v && /^[1-5]$/.test(v) ? Number(v) : null)),
});

export async function completeEvent(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("pr", "EDIT");
  const p = resultSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const e = await db.prEvent.findUnique({ where: { id: p.data.eventId } });
  if (!e || e.status === "CANCELLED") return { error: "الفعالية غير متاحة" };
  if (e.startAt > new Date()) return { error: "لم تبدأ الفعالية بعد" };
  const { eventId, ...data } = p.data;
  await db.prEvent.update({ where: { id: eventId }, data: { ...data, status: "DONE", completedAt: e.completedAt ?? new Date() } });
  const err = await savePrFiles({ eventId }, fd, user.id);
  reval(eventId);
  return err ? { error: `حُفظت النتائج، لكن: ${err}` } : { success: e.status === "DONE" ? "تم تحديث النتائج" : "تم تسجيل النتائج وإغلاق الفعالية" };
}

export async function cancelEvent(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("pr", "EDIT");
  const reason = String(fd.get("reason") ?? "").trim();
  if (reason.length < 3) return { error: "يرجى كتابة سبب الإلغاء" };
  const e = await db.prEvent.findUnique({ where: { id: String(fd.get("eventId")) }, include: { team: { select: { userId: true } } } });
  if (!e || e.status !== "PLANNED") return { error: "لا يمكن إلغاء هذه الفعالية" };
  await db.prEvent.update({ where: { id: e.id }, data: { status: "CANCELLED", cancelReason: reason.slice(0, 500) } });
  await notify({ to: [e.ownerId, ...e.team.map((m) => m.userId)], actorId: user.id, kind: "PR", href: path(e.id), title: `أُلغيت الفعالية «${e.title}»`, body: reason });
  reval(e.id);
  return { success: "تم إلغاء الفعالية" };
}

export async function deleteEvent(fd: FormData) {
  await requireSection("pr", "MANAGE");
  const e = await db.prEvent.findUnique({ where: { id: String(fd.get("eventId")) }, include: { files: true } });
  if (!e) return;
  await db.prEvent.delete({ where: { id: e.id } });
  for (const f of e.files) await deleteStoredFile(f.storageKey);
  reval();
  redirect("/pr/events");
}
