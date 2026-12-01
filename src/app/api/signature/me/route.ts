// صورة توقيعي الحالي (لصاحبه فقط)
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("غير مسموح", { status: 403 });
  const u = await db.user.findUnique({ where: { id: user.id }, select: { signatureKey: true } });
  if (!u?.signatureKey) return new Response("غير موجود", { status: 404 });
  const data = await readStoredFile(u.signatureKey).catch(() => null);
  if (!data) return new Response("غير موجود", { status: 404 });
  return new Response(new Uint8Array(data), { headers: { "Content-Type": "image/png", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
}
