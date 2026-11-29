// صورة الموظف لصفحة التحقق العامة من بطاقة الموظف (برمز البطاقة فقط)
import { db } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{24}$/.test(token)) return new Response("غير موجود", { status: 404 });
  const e = await db.employee.findUnique({ where: { cardToken: token }, select: { photoKey: true } });
  const data = e?.photoKey ? await readStoredFile(e.photoKey).catch(() => null) : null;
  if (!data) return new Response("غير موجود", { status: 404 });
  return new Response(new Uint8Array(data), { headers: { "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" } });
}
