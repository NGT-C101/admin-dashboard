// رسائل واتساب جاهزة بالفصحى للعلاقات العامة
import { BRAND } from "./brand";
import { whatsappLink } from "./clients";
import { formatDateTime } from "./format";

export function eventInviteWhatsapp(phone: string | null | undefined, d: { guest: string; title: string; startAt: Date; location?: string | null }) {
  const base = whatsappLink(phone);
  if (!base) return null;
  const lines = [
    "السلام عليكم ورحمة الله وبركاته،",
    /^(شركة|مؤسسة|مكتب|مصنع|مجموعة|جمعية)\s/.test(d.guest) ? `السادة/ ${d.guest} المحترمين،` : `الأستاذ/ة ${d.guest} المحترم/ة،`,
    `يسرّ ${BRAND.company} دعوتكم لحضور «${d.title}».`,
    `الموعد: ${formatDateTime(d.startAt)}`,
    ...(d.location ? [`المكان: ${d.location}`] : []),
    "نتشرف بتأكيد حضوركم بالرد على هذه الرسالة.",
    "",
    `مع تحيات فريق ${BRAND.company}`,
  ];
  return `${base}?text=${encodeURIComponent(lines.join("\n"))}`;
}
