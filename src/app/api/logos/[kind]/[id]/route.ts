// شعارات العملاء والشركات (لأصحاب صلاحية العملاء أو المعاملات)
import { can, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";

export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const user = await getCurrentUser();
  if (!user || !(can(user, "clients") || can(user, "requests"))) return new Response("غير مسموح", { status: 403 });
  const { kind, id } = await params;
  const row = kind === "client" ? await db.client.findUnique({ where: { id }, select: { logoKey: true } })
    : kind === "company" ? await db.company.findUnique({ where: { id }, select: { logoKey: true } }) : null;
  if (!row?.logoKey) return new Response("لا يوجد شعار", { status: 404 });
  const data = await readStoredFile(row.logoKey).catch(() => null);
  if (!data) return new Response("الملف غير موجود", { status: 404 });
  const type = row.logoKey.endsWith(".png") ? "image/png" : row.logoKey.endsWith(".webp") ? "image/webp" : "image/jpeg";
  return new Response(new Uint8Array(data), { headers: { "Content-Type": type, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=86400" } });
}
