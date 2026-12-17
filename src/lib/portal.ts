// رابط «بوابة العميل» العام (بلا تسجيل دخول، برمز سري): المعاملات والموافقات والفواتير والتراخيص والطلبات والمراسلة
import "server-only";
import { randomBytes } from "crypto";
import { whatsappLink } from "./clients";
import { db } from "./db";
import { DAY_MS } from "./time";

export const newPortalToken = () => randomBytes(16).toString("hex");
export const validPortalToken = (t: string) => /^[a-f0-9]{32}$/.test(t);

export async function portalUrl(token: string) {
  const { headers } = await import("next/headers");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}/portal/${token}`;
}

export function portalWhatsapp(phone: string | null | undefined, clientName: string, url: string, legalName?: string) {
  const base = whatsappLink(phone);
  if (!base) return null;
  const text = [
    `السلام عليكم ${clientName}،`,
    "يسعدنا أن نتيح لكم بوابتكم الخاصة لدينا: متابعة معاملاتكم والموافقة عليها ورفع المستندات، والفواتير والمستحقات وإرسال صورة التحويل، ومحفظة تراخيصكم، وطلب خدمة جديدة، ومراسلة فريقنا مباشرة:",
    url,
    "يُرجى عدم مشاركة الرابط مع غير المختصين لديكم.",
    legalName ? `مع تحيات ${legalName}` : "",
  ].filter(Boolean).join("\n");
  return `${base}?text=${encodeURIComponent(text)}`;
}

export const clientByPortalToken = (token: string) =>
  validPortalToken(token) ? db.client.findFirst({ where: { portalToken: token, archivedAt: null }, select: { id: true, name: true, phone: true, accountManagerId: true } }) : null;

export const PROOF_DAILY_LIMIT = 5;
export const proofNumber = (n: number) => `PRF-${String(n).padStart(4, "0")}`;

/** تحويل مسجل من الجهة الأخرى بنفس المبلغ والعميل خلال ±5 أيام: لتفادي تسجيل الدفعة مرتين */
export async function twinBankLine(clientId: string, amount: number, paidOn: Date) {
  return db.bankLine.findFirst({
    where: {
      clientId, status: "MATCHED", amount,
      date: { gte: new Date(paidOn.getTime() - 5 * DAY_MS), lte: new Date(paidOn.getTime() + 5 * DAY_MS) },
      payments: { none: { proofId: { not: null } } },
    },
    select: { id: true, date: true, description: true },
  });
}
