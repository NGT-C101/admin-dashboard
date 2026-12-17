// الرسائل الجديدة في محادثة (منذ آخر استعلام) + تعليمها مقروءة — يستدعيها المتصفح كل بضع ثوانٍ أثناء فتح المحادثة
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { membership, toMsg } from "@/lib/chat";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ roomId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { roomId } = await params;
  if (!(await membership(roomId, user.id))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const raw = new URL(req.url).searchParams.get("after");
  const after = raw && !Number.isNaN(Date.parse(raw)) ? new Date(raw) : new Date(Date.now() - 60_000);
  const now = new Date();
  const [fresh, deleted] = await Promise.all([
    db.chatMessage.findMany({ where: { roomId, createdAt: { gt: after } }, orderBy: { createdAt: "asc" }, take: 200, include: { user: { select: { name: true } } } }),
    db.chatMessage.findMany({ where: { roomId, deletedAt: { gt: new Date(after.getTime() - 60_000) } }, select: { id: true } }),
  ]);
  await db.chatMember.update({ where: { roomId_userId: { roomId, userId: user.id } }, data: { lastReadAt: now } });
  return NextResponse.json(
    { messages: fresh.map((m) => toMsg(m, user.id)), deleted: deleted.map((d) => d.id), now: now.toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
