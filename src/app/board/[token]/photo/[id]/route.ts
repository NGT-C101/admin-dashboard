// صورة الموظف لشاشة المكتب (برمز الشاشة الصحيح فقط، وعند تفعيل عرض الصور)
import { db } from "@/lib/db";
import { getBoardSettings } from "@/lib/board";
import { readStoredFile } from "@/lib/storage";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const s = await getBoardSettings();
  if (!s.token || !s.showPhotos || token !== s.token || !/^[a-z0-9]{20,40}$/.test(id)) return new Response("غير موجود", { status: 404 });
  const e = await db.employee.findFirst({ where: { id, status: { not: "TERMINATED" } }, select: { photoKey: true } });
  const data = e?.photoKey ? await readStoredFile(e.photoKey).catch(() => null) : null;
  if (!data) return new Response("غير موجود", { status: 404 });
  return new Response(new Uint8Array(data), { headers: { "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600" } });
}
