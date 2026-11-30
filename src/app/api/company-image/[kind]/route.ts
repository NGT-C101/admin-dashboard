// صورة توقيع ممثل المنشأة أو ختمها: لمن يعدّ العقود ويطبعها (تعديل على العملاء) ومدير النظام
import { can, getCurrentUser } from "@/lib/auth";
import { getCompanyProfile } from "@/lib/company";
import { detectType, readStoredFile } from "@/lib/storage";

export async function GET(_req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const user = await getCurrentUser();
  if (!user || !can(user, "clients", "EDIT")) return new Response("غير مسموح", { status: 403 });
  const { kind } = await params;
  const p = await getCompanyProfile();
  const key = kind === "stamp" ? p.stampKey : kind === "signature" ? p.signatureKey : "";
  if (!key) return new Response("غير موجود", { status: 404 });
  const data = await readStoredFile(key).catch(() => null);
  if (!data) return new Response("غير موجود", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": detectType(data)?.mime ?? "image/png", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" },
  });
}
