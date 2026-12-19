// بوابة العميل: عرض أو تحميل النسخة المعتمدة من ترخيص منشأته فقط (المطابقة لبطاقة في محفظة التراخيص)
import { db } from "@/lib/db";
import { portalClient, portalWallets } from "@/lib/client-portal";
import { readStoredFile } from "@/lib/storage";
import { riyadhToday } from "@/lib/time";

export async function GET(req: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const client = await portalClient(token);
  if (!client || !/^c[a-z0-9]{20,30}$/.test(id)) return new Response("Not found", { status: 404 });
  const wallets = await portalWallets(client.companies.map((c) => c.id), riyadhToday());
  const doc = wallets.flatMap((x) => x.w.cards).find((c) => c.doc?.id === id)?.doc;
  if (!doc) return new Response("Not found", { status: 404 });
  const row = await db.document.findUnique({ where: { id: doc.id }, select: { storageKey: true } });
  const data = row ? await readStoredFile(row.storageKey).catch(() => null) : null;
  if (!data) return new Response("Not found", { status: 404 });
  // العرض داخل المتصفح لملفات PDF والصور فقط، وغيرها تحميل
  const safe = /^(application\/pdf|image\/(jpeg|png|webp))$/.test(doc.mimeType);
  const download = !safe || new URL(req.url).searchParams.has("download");
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": safe ? doc.mimeType : "application/octet-stream",
      "Content-Length": String(data.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
