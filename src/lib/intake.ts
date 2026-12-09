// رابط «اطلب خدمة» العام لكل عميل: يقدّم منه طلبات خدمة إلكترونية تتحول إلى معاملات بضغطة
import { randomBytes } from "crypto";
import type { IntakeStatus } from "@prisma/client";
import { whatsappLink } from "./clients";

export const newRequestToken = () => randomBytes(16).toString("hex");
export const validRequestToken = (t: string) => /^[a-f0-9]{32}$/.test(t);
export const INTAKE_DAILY_LIMIT = 5;
export const INTAKE_MAX_FILES = 3;
export const intakeNumber = (n: number) => `REQ-${String(n).padStart(4, "0")}`;

export const INTAKE_STATUS: Record<IntakeStatus, { label: string; cls: string }> = {
  NEW: { label: "جديد — قيد المراجعة", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  CONVERTED: { label: "قُبل وبدأ العمل عليه", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  REJECTED: { label: "اعتذار", cls: "bg-rose-50 text-rose-700 ring-rose-200" },
};

export async function requestUrl(token: string) {
  const { headers } = await import("next/headers");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}/request/${token}`;
}

export function requestWhatsapp(phone: string | null | undefined, clientName: string, url: string) {
  const base = whatsappLink(phone);
  if (!base) return null;
  const text = [
    `السلام عليكم ${clientName}،`,
    "يسعدنا خدمتكم. يمكنكم من الآن طلب أي خدمة جديدة إلكترونياً وإرفاق المستندات عبر الرابط الخاص بكم:",
    url,
    "وستصلكم متابعة الطلب أولاً بأول. مع تحيات فريق NGT للاستشارات الإدارية",
  ].join("\n");
  return `${base}?text=${encodeURIComponent(text)}`;
}
