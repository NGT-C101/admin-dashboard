// المحادثة الداخلية للفريق: الغرف، العضوية، غير المقروء، والإشعار العام على الجوال
import "server-only";
import { db } from "@/lib/db";
import { sendPush } from "@/lib/push";

export const CHAT_MAX = 2000; // أقصى طول للرسالة
export const CHAT_PAGE = 60; // الرسائل المعروضة عند فتح المحادثة
const PUSH_GAP_MS = 10 * 60_000; // إشعار جوال واحد لكل محادثة كل 10 دقائق على الأكثر

export const directKey = (a: string, b: string) => [a, b].sort().join(":");

/** عضوية المستخدم في الغرفة (null = ليس عضواً) */
export function membership(roomId: string, userId: string) {
  return db.chatMember.findUnique({ where: { roomId_userId: { roomId, userId } }, select: { roomId: true, lastReadAt: true, muted: true } });
}

/** عدد الرسائل غير المقروءة لكل غرفة (من غير المستخدم نفسه) */
export async function unreadByRoom(userId: string) {
  const rows = await db.$queryRaw<{ roomId: string; n: bigint }[]>`
    SELECT m."roomId", COUNT(*)::bigint AS n
    FROM "ChatMessage" m
    JOIN "ChatMember" cm ON cm."roomId" = m."roomId" AND cm."userId" = ${userId}
    WHERE m."createdAt" > cm."lastReadAt" AND m."userId" <> ${userId} AND m."deletedAt" IS NULL
    GROUP BY m."roomId"`;
  return new Map(rows.map((r) => [r.roomId, Number(r.n)]));
}

/** إجمالي غير المقروء (لزر المحادثة في الترويسة) */
export async function chatUnread(userId: string) {
  let n = 0;
  for (const v of (await unreadByRoom(userId)).values()) n += v;
  return n;
}

/** غرف المستخدم مرتّبة بآخر نشاط، مع آخر رسالة وغير المقروء */
export async function myRooms(userId: string) {
  const [rooms, unread] = await Promise.all([
    db.chatRoom.findMany({
      where: { members: { some: { userId } } },
      orderBy: { lastMessageAt: "desc" },
      take: 100,
      select: {
        id: true, kind: true, name: true, lastMessageAt: true,
        members: { select: { userId: true, user: { select: { name: true, active: true } } } },
        messages: { orderBy: { createdAt: "desc" }, take: 1, select: { body: true, deletedAt: true, userId: true, user: { select: { name: true } } } },
      },
    }),
    unreadByRoom(userId),
  ]);
  return rooms.map((r) => {
    const others = r.members.filter((m) => m.userId !== userId);
    const title = r.kind === "GROUP" ? (r.name ?? "مجموعة") : (others[0]?.user.name ?? "محادثة");
    const last = r.messages[0];
    return {
      id: r.id, kind: r.kind, title, lastMessageAt: r.lastMessageAt, unread: unread.get(r.id) ?? 0,
      members: r.members.length, inactive: r.kind === "DIRECT" && others[0] && !others[0].user.active,
      preview: last ? `${last.userId === userId ? "أنت: " : r.kind === "GROUP" ? `${last.user.name}: ` : ""}${last.deletedAt ? "حُذفت هذه الرسالة" : last.body}` : "لا توجد رسائل بعد",
    };
  });
}

export type ChatMsg = { id: string; userId: string; name: string; body: string | null; at: string; mine: boolean };
export function toMsg(m: { id: string; userId: string; body: string; createdAt: Date; deletedAt: Date | null; user: { name: string } }, me: string): ChatMsg {
  return { id: m.id, userId: m.userId, name: m.user.name, body: m.deletedAt ? null : m.body, at: m.createdAt.toISOString(), mine: m.userId === me };
}

/** إشعار جوال عام لأعضاء الغرفة الذين لم يقرؤوا بعد (بلا نص الرسالة ولا اسم المرسل) */
export async function pushChat(roomId: string, senderId: string, at = new Date()) {
  const due = await db.chatMember.findMany({
    where: { roomId, userId: { not: senderId }, muted: false, user: { active: true }, OR: [{ lastPushAt: null }, { lastPushAt: { lt: new Date(at.getTime() - PUSH_GAP_MS) } }] },
    select: { userId: true, lastReadAt: true },
  });
  // من فتح المحادثة خلال آخر دقيقة يراها الآن — لا داعي لإشعاره
  const ids = due.filter((m) => at.getTime() - m.lastReadAt.getTime() > 60_000).map((m) => m.userId);
  if (!ids.length) return;
  await db.chatMember.updateMany({ where: { roomId, userId: { in: ids } }, data: { lastPushAt: at } });
  await sendPush(ids, "CHAT", `/chat?r=${roomId}`);
}
