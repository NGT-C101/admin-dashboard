// إشعار «ميسّر» بتغيّر حالة الدفع. لا نثق بمحتواه: نستخرج رقم الفاتورة فقط ثم نسأل المزوّد مباشرة بالمفتاح السري
import { db } from "@/lib/db";
import { onlinePayEnabled, syncOnlinePayment } from "@/lib/online-pay";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!onlinePayEnabled()) return new Response("غير متاح", { status: 404 });
  const raw = await req.text();
  if (raw.length > 64_000) return new Response("كبير", { status: 413 });
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(raw); } catch { return new Response("bad", { status: 400 }); }
  const secret = process.env.MOYASAR_WEBHOOK_SECRET;
  if (secret && body.secret_token !== secret) return new Response("غير مسموح", { status: 401 });
  const data = (body.data ?? {}) as Record<string, unknown>;
  const ids = [data.invoice_id, body.invoice_id, body.id].filter((v): v is string => typeof v === "string" && /^[\w-]{6,80}$/.test(v));
  if (ids.length) {
    const op = await db.onlinePayment.findFirst({ where: { providerId: { in: ids } }, select: { id: true } });
    if (op) await syncOnlinePayment(op.id);
  }
  return Response.json({ ok: true });
}
