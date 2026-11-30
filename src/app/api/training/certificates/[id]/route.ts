// ملف شهادة موظف: للموارد البشرية (عرض الموظفين) أو للموظف نفسه
import { can, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("غير مسموح", { status: 403 });
  const { id } = await params;
  const c = await db.employeeCertificate.findUnique({ where: { id }, select: { employeeId: true, storageKey: true, fileName: true, mimeType: true } });
  if (!c?.storageKey) return new Response("غير موجود", { status: 404 });
  if (!(can(user, "employees", "VIEW") || user.employeeId === c.employeeId)) return new Response("غير مسموح", { status: 403 });
  const data = await readStoredFile(c.storageKey).catch(() => null);
  if (!data) return new Response("الملف غير موجود على الخادم", { status: 404 });
  const download = new URL(req.url).searchParams.has("download");
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": c.mimeType ?? "application/octet-stream",
      "Content-Length": String(data.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(c.fileName ?? "certificate")}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
