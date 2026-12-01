// صورة توقيع مسجّل: للموقّع نفسه، أو لمن يملك صلاحية على القسم الذي يخصه الإقرار
import { can, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";

const SECTION: Record<string, string> = {
  CUSTODY: "admin-affairs", VIOLATION_REPLY: "employees", REVIEW_ACK: "employees", GOALS_AGREE: "employees", ANNOUNCEMENT_ACK: "employees", TX_ACCEPT: "requests",
};

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("غير مسموح", { status: 403 });
  const { id } = await params;
  const s = await db.signature.findUnique({ where: { id }, select: { userId: true, kind: true, imageKey: true } });
  if (!s) return new Response("غير موجود", { status: 404 });
  if (s.userId !== user.id && !can(user, "employees", "VIEW") && !can(user, SECTION[s.kind] ?? "employees", "VIEW")) return new Response("غير مسموح", { status: 403 });
  const data = await readStoredFile(s.imageKey).catch(() => null);
  if (!data) return new Response("غير موجود", { status: 404 });
  return new Response(new Uint8Array(data), { headers: { "Content-Type": "image/png", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=86400" } });
}
