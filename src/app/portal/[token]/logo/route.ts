// بوابة العميل: شعار العميل نفسه (أو شعار أول منشأة له) لترحيب الصفحة الرئيسية
import { portalClient, portalLogoKey } from "@/lib/client-portal";
import { readStoredFile } from "@/lib/storage";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const client = await portalClient(token);
  if (!client) return new Response("Not found", { status: 404 });
  const key = await portalLogoKey(client.id);
  const data = key ? await readStoredFile(key).catch(() => null) : null;
  if (!key || !data) return new Response("Not found", { status: 404 });
  const type = key.endsWith(".png") ? "image/png" : key.endsWith(".webp") ? "image/webp" : "image/jpeg";
  return new Response(new Uint8Array(data), { headers: { "Content-Type": type, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600" } });
}

