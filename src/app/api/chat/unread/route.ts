// عدد رسائل المحادثة غير المقروءة (لزر المحادثة في الترويسة)
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { chatUnread } from "@/lib/chat";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ unread: 0 }, { status: 401 });
  return NextResponse.json({ unread: await chatUnread(user.id) }, { headers: { "Cache-Control": "no-store" } });
}
