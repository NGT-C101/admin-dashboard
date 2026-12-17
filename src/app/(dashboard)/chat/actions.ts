"use server";

// المحادثة الداخلية: إرسال وحذف الرسائل، بدء محادثة ثنائية، المجموعات (إنشاء، إضافة أعضاء، مغادرة، كتم)
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { CHAT_MAX, type ChatMsg, directKey, membership, pushChat, toMsg } from "@/lib/chat";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";

const SEND_PER_MIN = 30;

export async function sendChatMessage(roomId: string, raw: string): Promise<{ msg?: ChatMsg; error?: string }> {
  const me = await requireUser();
  const body = String(raw ?? "").replace(/\r\n/g, "\n").trim();
  if (!body) return { error: "اكتب الرسالة أولاً" };
  if (body.length > CHAT_MAX) return { error: `الرسالة أطول من ${CHAT_MAX} حرف` };
  if (!(await membership(roomId, me.id))) return { error: "لست عضواً في هذه المحادثة" };
  const recent = await db.chatMessage.count({ where: { userId: me.id, createdAt: { gte: new Date(Date.now() - 60_000) } } });
  if (recent >= SEND_PER_MIN) return { error: "أرسلت رسائل كثيرة خلال دقيقة — انتظر قليلاً" };
  const now = new Date();
  const [m] = await db.$transaction([
    db.chatMessage.create({ data: { roomId, userId: me.id, body, createdAt: now }, include: { user: { select: { name: true } } } }),
    db.chatRoom.update({ where: { id: roomId }, data: { lastMessageAt: now } }),
    db.chatMember.update({ where: { roomId_userId: { roomId, userId: me.id } }, data: { lastReadAt: now } }),
  ]);
  void pushChat(roomId, me.id, now).catch((e) => console.error("chat push failed", e));
  return { msg: toMsg(m, me.id) };
}

export async function deleteChatMessage(id: string): Promise<{ ok?: boolean; error?: string }> {
  const me = await requireUser();
  const m = await db.chatMessage.findUnique({ where: { id }, select: { userId: true, deletedAt: true } });
  if (!m || m.userId !== me.id) return { error: "لا يمكنك حذف هذه الرسالة" };
  if (!m.deletedAt) await db.chatMessage.update({ where: { id }, data: { deletedAt: new Date(), body: "" } }); // يُمحى النص فعلياً
  return { ok: true };
}

// محادثة ثنائية (واحدة لكل موظفَين): تُفتح الموجودة أو تُنشأ
export async function startDirect(fd: FormData) {
  const me = await requireUser();
  const other = await db.user.findFirst({ where: { id: String(fd.get("userId") ?? ""), active: true }, select: { id: true } });
  if (!other || other.id === me.id) redirect("/chat");
  const key = directKey(me.id, other.id);
  const room = await db.chatRoom.upsert({
    where: { directKey: key }, update: {},
    create: { kind: "DIRECT", directKey: key, createdById: me.id, members: { create: [{ userId: me.id }, { userId: other.id }] } },
    select: { id: true },
  });
  redirect(`/chat?r=${room.id}`);
}

export async function createGroup(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  if (name.length < 2) return { error: "يرجى كتابة اسم المجموعة" };
  const ids = [...new Set(fd.getAll("members").map(String))].filter((id) => id !== me.id).slice(0, 100);
  if (!ids.length) return { error: "اختر عضواً واحداً على الأقل" };
  const users = await db.user.findMany({ where: { id: { in: ids }, active: true }, select: { id: true } });
  const room = await db.chatRoom.create({
    data: { kind: "GROUP", name, createdById: me.id, members: { create: [{ userId: me.id }, ...users.map((u) => ({ userId: u.id }))] } },
    select: { id: true },
  });
  redirect(`/chat?r=${room.id}`);
}

export async function addGroupMembers(fd: FormData) {
  const me = await requireUser();
  const roomId = String(fd.get("roomId") ?? "");
  const room = await db.chatRoom.findUnique({ where: { id: roomId }, select: { kind: true } });
  if (!room || room.kind !== "GROUP" || !(await membership(roomId, me.id))) return;
  const ids = [...new Set(fd.getAll("members").map(String))].slice(0, 100);
  const users = await db.user.findMany({ where: { id: { in: ids }, active: true }, select: { id: true } });
  if (users.length) await db.chatMember.createMany({ data: users.map((u) => ({ roomId, userId: u.id })), skipDuplicates: true });
  revalidatePath("/chat");
}

export async function leaveGroup(fd: FormData) {
  const me = await requireUser();
  const roomId = String(fd.get("roomId") ?? "");
  const room = await db.chatRoom.findUnique({ where: { id: roomId }, select: { kind: true } });
  if (!room || room.kind !== "GROUP") return;
  await db.chatMember.deleteMany({ where: { roomId, userId: me.id } });
  if ((await db.chatMember.count({ where: { roomId } })) === 0) await db.chatRoom.delete({ where: { id: roomId } }); // مجموعة بلا أعضاء تُحذف
  redirect("/chat");
}

export async function toggleChatMute(fd: FormData) {
  const me = await requireUser();
  const roomId = String(fd.get("roomId") ?? "");
  const m = await membership(roomId, me.id);
  if (!m) return;
  await db.chatMember.update({ where: { roomId_userId: { roomId, userId: me.id } }, data: { muted: !m.muted } });
  revalidatePath("/chat");
}
