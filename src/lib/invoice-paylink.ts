import "server-only";
// رابط سداد فاتورة واحدة (يُطبع QR على الفاتورة): موقّع بسر السيرفر، يفتح صفحة سداد هذه الفاتورة فقط
// — لا يكشف بوابة العميل ولا أي بيانات أخرى، فلا ضرر لو وصلت الفاتورة لمحاسب أو جهة أخرى
import { createHmac, timingSafeEqual } from "node:crypto";

export function paySig(invoiceId: string) {
  const s = process.env.SESSION_SECRET;
  if (!s) return null;
  return createHmac("sha256", s).update(`ngt-payi:${invoiceId}`).digest("base64url").slice(0, 24);
}

export function validPaySig(invoiceId: string, sig: string) {
  const good = paySig(invoiceId);
  if (!good || !/^[A-Za-z0-9_-]{24}$/.test(sig) || !/^c[a-z0-9]{20,30}$/.test(invoiceId)) return false;
  return timingSafeEqual(Buffer.from(good), Buffer.from(sig));
}

export async function siteOrigin() {
  const { headers } = await import("next/headers");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

export async function invoicePayUrl(invoiceId: string) {
  const sig = paySig(invoiceId);
  return sig ? `${await siteOrigin()}/payi/${invoiceId}/${sig}` : null;
}
