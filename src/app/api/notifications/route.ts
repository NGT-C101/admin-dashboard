import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { listNotifications, unreadCount } from "@/lib/notifications";

// آخر الإشعارات وعدد غير المقروء (لجرس الإشعارات)
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ unread: 0, items: [] }, { status: 401 });
  const [unread, items] = await Promise.all([unreadCount(user.id), listNotifications(user.id, { take: 8 })]);
  return NextResponse.json({
    unread,
    items: items.map((n) => ({
      id: n.id, kind: n.kind, title: n.title, body: n.body, href: n.href,
      read: !!n.readAt, at: n.createdAt.toISOString(), actor: n.actor?.name ?? null,
    })),
  }, { headers: { "Cache-Control": "no-store" } });
}
