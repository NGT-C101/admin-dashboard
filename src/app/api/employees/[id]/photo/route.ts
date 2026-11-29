// صورة الموظف: لأي مستخدم مسجّل الدخول (تظهر في دليل الموظفين)
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("غير مسموح", { status: 403 });
  const { id } = await params;
  const e = await db.employee.findUnique({ where: { id }, select: { photoKey: true } });
  if (!e?.photoKey) return new Response("لا توجد صورة", { status: 404 });
  const data = await readStoredFile(e.photoKey).catch(() => null);
  if (!data) return new Response("الملف غير موجود", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": e.photoKey.endsWith(".png") ? "image/png" : e.photoKey.endsWith(".webp") ? "image/webp" : "image/jpeg",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=86400", // الرابط يتغير مع كل صورة جديدة (?v=)
    },
  });
}
