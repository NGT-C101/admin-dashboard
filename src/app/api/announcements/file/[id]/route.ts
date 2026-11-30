// مرفق إعلان: لمن يرى الإعلان فقط
import { getCurrentUser } from "@/lib/auth";
import { userDepartment, visibleWhere } from "@/lib/announcements";
import { db } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("غير مسموح", { status: 403 });
  const { id } = await params;
  const f = await db.announcementFile.findUnique({ where: { id } });
  if (!f) return new Response("غير موجود", { status: 404 });
  const ok = await db.announcement.count({ where: { AND: [{ id: f.announcementId }, visibleWhere(user, await userDepartment(user), { includeScheduled: true })] } });
  if (!ok) return new Response("غير مسموح", { status: 403 });
  const data = await readStoredFile(f.storageKey).catch(() => null);
  if (!data) return new Response("الملف غير موجود على الخادم", { status: 404 });
  const download = new URL(req.url).searchParams.has("download");
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": f.mimeType, "Content-Length": String(data.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(f.fileName)}`,
      "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
    },
  });
}
