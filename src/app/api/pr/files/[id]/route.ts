// مرفق من مرفقات العلاقات العامة: لمن لديه صلاحية عرض القسم، أو لمن تُفتح له الفعالية أو المادة
import { can, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canOpenContent, canOpenEvent } from "@/lib/pr-access";
import { readStoredFile } from "@/lib/storage";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("غير مسموح", { status: 403 });
  const { id } = await params;
  const f = await db.prFile.findUnique({ where: { id } });
  if (!f) return new Response("غير موجود", { status: 404 });
  const allowed = can(user, "pr") || (f.eventId && (await canOpenEvent(user, f.eventId))) || (f.contentId && (await canOpenContent(user, f.contentId)));
  if (!allowed) return new Response("غير مسموح", { status: 403 });
  const data = await readStoredFile(f.storageKey).catch(() => null);
  if (!data) return new Response("الملف غير موجود على الخادم", { status: 404 });
  const download = new URL(req.url).searchParams.has("download");
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": f.mimeType,
      "Content-Length": String(data.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(f.fileName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
