// أدوات المعاملات المشتركة (آمنة للاستيراد من أي مكان)
import { BRAND } from "./brand";
import { whatsappLink } from "./clients";
import { formatSAR } from "./format";

// الفلتر المحفوظ: نحتفظ بمعاملات قائمة المعاملات المعروفة فقط
const FILTER_KEYS = ["q", "stage", "entity", "service", "assignee", "status", "priority", "client", "from", "to"];
export function cleanFilterQuery(raw: string) {
  const src = new URLSearchParams(raw.replace(/^\?/, ""));
  const out = new URLSearchParams();
  for (const k of FILTER_KEYS) {
    const v = src.get(k)?.trim().slice(0, 200);
    if (v) out.set(k, v);
  }
  return out.toString();
}

// «2 س 15 د»
export function durationAr(min: number) {
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} د`;
  return m ? `${h} س ${m} د` : `${h} س`;
}

export const APPROVAL_STATUS = {
  PENDING: ["بانتظار العميل", "bg-amber-50 text-amber-800 ring-amber-200"],
  APPROVED: ["وافق العميل", "bg-emerald-50 text-emerald-700 ring-emerald-200"],
  REJECTED: ["رفض العميل", "bg-rose-50 text-rose-700 ring-rose-200"],
  CANCELLED: ["ملغى", "bg-neutral-100 text-neutral-600 ring-neutral-200"],
} as const;

// رسالة واتساب لطلب موافقة العميل
export function approvalWhatsapp(phone: string | null | undefined, d: { clientName: string; txNo: string; txTitle: string; title: string; amount: Parameters<typeof formatSAR>[0]; link: string }) {
  const base = whatsappLink(phone);
  if (!base) return null;
  const text = [
    "السلام عليكم ورحمة الله وبركاته،",
    `عميلنا العزيز ${d.clientName}،`,
    `بخصوص معاملة «${d.txTitle}» رقم ${d.txNo}، نرجو التكرم بالاطلاع والموافقة على:`,
    `${d.title}${d.amount != null ? ` — ${formatSAR(d.amount)}` : ""}`,
    "",
    "يمكنكم الموافقة أو الاعتذار إلكترونياً من الرابط:",
    d.link,
    "",
    `مع تحيات فريق ${BRAND.company}`,
  ].join("\n");
  return `${base}?text=${encodeURIComponent(text)}`;
}
