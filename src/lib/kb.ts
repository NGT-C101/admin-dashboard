// قاعدة المعرفة الداخلية — منطق خالص (بلا قاعدة بيانات)
import type { KbStatus } from "@prisma/client";

export const kbNumber = (n: number) => `KB-${String(n).padStart(4, "0")}`;

export const STATUS_LABELS: Record<KbStatus, string> = {
  DRAFT: "مسودة",
  IN_REVIEW: "بانتظار المراجعة",
  PUBLISHED: "منشور",
  ARCHIVED: "مؤرشف",
};
export const STATUS_STYLES: Record<KbStatus, string> = {
  DRAFT: "bg-neutral-100 text-neutral-700 ring-neutral-200",
  IN_REVIEW: "bg-amber-50 text-amber-800 ring-amber-200",
  PUBLISHED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  ARCHIVED: "bg-neutral-100 text-neutral-500 ring-neutral-200",
};
export const REVIEW_OPTIONS = [0, 3, 6, 12] as const; // أشهر (0 = بلا مراجعة دورية)
export const REVIEW_LABELS: Record<number, string> = { 0: "بلا مراجعة دورية", 3: "كل 3 أشهر", 6: "كل 6 أشهر", 12: "كل سنة" };

// الوسوم: تُفصل بفاصلة عربية أو لاتينية أو سطر — بلا تكرار، حتى 10 وسوم بطول 30
export function parseTags(raw: string) {
  const out: string[] = [];
  for (const t of raw.split(/[,،\n]/)) {
    const v = t.trim().replace(/^#/, "").slice(0, 30);
    if (v && !out.some((o) => o.toLowerCase() === v.toLowerCase())) out.push(v);
    if (out.length === 10) break;
  }
  return out;
}

// موعد المراجعة التالي: بعد n أشهر من اليوم (آخر يوم في الشهر إن لم يوجد اليوم نفسه)
export function nextReview(today: Date, months: number | null | undefined): Date | null {
  if (!months) return null;
  const y = today.getUTCFullYear(), m = today.getUTCMonth() + months, d = today.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last)));
}

export type ReviewState = "none" | "ok" | "soon" | "due";
export function reviewState(due: Date | null, today: Date): ReviewState {
  if (!due) return "none";
  if (due <= today) return "due";
  return due.getTime() - today.getTime() <= 14 * 86_400_000 ? "soon" : "ok";
}

// نسبة «مفيد» (null عند أقل من 3 تقييمات لئلا تُضلّل)
export function helpfulPct(yes: number, no: number) {
  const n = yes + no;
  return n < 3 ? null : Math.round((yes / n) * 100);
}

// ===== تنسيق النص: صيغة مبسطة آمنة (تُعرض كعناصر React لا كـ HTML) =====
// ## عنوان — ### عنوان فرعي — «- » نقطة — «1. » خطوة مرقمة — «> » تنبيه — سطر فارغ = فقرة جديدة
export type Block =
  | { t: "h2" | "h3" | "p" | "note"; text: string }
  | { t: "ul" | "ol"; items: string[] };

export function parseBody(body: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => { if (para.length) { blocks.push({ t: "p", text: para.join("\n") }); para = []; } };
  for (const raw of body.replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd();
    const s = line.trim();
    let m: RegExpMatchArray | null;
    if (!s) { flush(); continue; }
    if ((m = s.match(/^###\s+(.+)/))) { flush(); blocks.push({ t: "h3", text: m[1] }); continue; }
    if ((m = s.match(/^##\s+(.+)/))) { flush(); blocks.push({ t: "h2", text: m[1] }); continue; }
    if ((m = s.match(/^>\s?(.*)/))) {
      flush();
      const last = blocks[blocks.length - 1];
      if (last?.t === "note") last.text += `\n${m[1]}`; else blocks.push({ t: "note", text: m[1] });
      continue;
    }
    const li = s.match(/^[-*•]\s+(.+)/), oi = s.match(/^(\d+|[٠-٩]+)[.)]\s+(.+)/);
    if (li || oi) {
      flush();
      const t = li ? "ul" : "ol", text = li ? li[1] : oi![2];
      const last = blocks[blocks.length - 1];
      if (last && last.t === t) last.items.push(text); else blocks.push({ t, items: [text] });
      continue;
    }
    para.push(s);
  }
  flush();
  return blocks;
}

// العناوين لجدول المحتويات
export const headingsOf = (blocks: Block[]) => blocks.flatMap((b, i) => (b.t === "h2" ? [{ i, text: b.text }] : []));

// مقتطف حول أول تطابق لكلمة البحث (لنتائج البحث)
export function snippet(body: string, q: string, len = 160) {
  const flat = body.replace(/^[#>\-*•\d.)\s]+/gm, "").replace(/\s+/g, " ").trim();
  if (!q) return flat.slice(0, len) + (flat.length > len ? "…" : "");
  const at = flat.toLowerCase().indexOf(q.toLowerCase());
  if (at < 0) return flat.slice(0, len) + (flat.length > len ? "…" : "");
  const start = Math.max(0, at - Math.floor(len / 3));
  return (start > 0 ? "…" : "") + flat.slice(start, start + len) + (start + len < flat.length ? "…" : "");
}
