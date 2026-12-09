// رابط «تابع معاملتك» العام
import { randomBytes } from "crypto";
import { whatsappLink } from "./clients";
import { txNumber } from "./format";

export const newTrackToken = () => randomBytes(16).toString("hex");
export const validTrackToken = (t: string) => /^[a-f0-9]{32}$/.test(t);

export async function trackUrl(token: string) {
  const { headers } = await import("next/headers");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}/track/${token}`;
}

export function trackWhatsapp(phone: string | null | undefined, d: { clientName: string; url: string; title: string; number: number }) {
  const base = whatsappLink(phone);
  if (!base) return null;
  const text = [
    `السلام عليكم ${d.clientName}،`,
    `يمكنكم متابعة حالة معاملة «${d.title}» (${txNumber(d.number)}) أولاً بأول عبر الرابط التالي:`,
    d.url,
    "مع تحيات فريق NGT للاستشارات الإدارية",
  ].join("\n");
  return `${base}?text=${encodeURIComponent(text)}`;
}
