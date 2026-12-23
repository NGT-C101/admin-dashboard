// المدينة ← منطقة المملكة (لخريطة توزيع العملاء). يقبل العربية والإنجليزية، ويتسامح مع «ال» والهمزات.
import type { RegionKey } from "@/components/vis/Charts2";

const CITY: [RegionKey, string[]][] = [
  ["riyadh", ["الرياض", "الخرج", "الدرعية", "المجمعة", "الزلفي", "الدوادمي", "وادي الدواسر", "شقراء", "عفيف", "القويعية", "riyadh", "kharj", "diriyah"]],
  ["makkah", ["مكة", "مكة المكرمة", "جدة", "الطائف", "رابغ", "القنفذة", "الليث", "makkah", "mecca", "jeddah", "jiddah", "taif"]],
  ["madinah", ["المدينة", "المدينة المنورة", "ينبع", "العلا", "بدر", "madinah", "medina", "yanbu", "alula"]],
  ["eastern", ["الدمام", "الخبر", "الظهران", "الأحساء", "الاحساء", "الهفوف", "المبرز", "الجبيل", "القطيف", "حفر الباطن", "الخفجي", "رأس تنورة", "بقيق", "dammam", "khobar", "dhahran", "ahsa", "hofuf", "jubail", "qatif", "hafar"]],
  ["qassim", ["بريدة", "عنيزة", "الرس", "القصيم", "البكيرية", "buraidah", "buraydah", "unaizah", "qassim"]],
  ["asir", ["أبها", "ابها", "خميس مشيط", "بيشة", "محايل", "النماص", "عسير", "abha", "khamis", "bisha", "asir"]],
  ["tabuk", ["تبوك", "الوجه", "ضباء", "تيماء", "نيوم", "tabuk", "neom"]],
  ["hail", ["حائل", "حايل", "hail", "ha'il"]],
  ["north", ["عرعر", "رفحاء", "طريف", "الحدود الشمالية", "arar", "rafha", "turaif"]],
  ["jazan", ["جازان", "جيزان", "صبيا", "أبو عريش", "jazan", "jizan", "sabya"]],
  ["najran", ["نجران", "شرورة", "najran", "sharurah"]],
  ["baha", ["الباحة", "بلجرشي", "المندق", "baha", "albaha"]],
  ["jouf", ["سكاكا", "الجوف", "دومة الجندل", "القريات", "sakaka", "jouf", "qurayyat"]],
];

const norm = (s: string) => s.trim().toLowerCase().replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/^al[-\s]?/, "").replace(/\s+/g, " ");
const MAP = new Map<string, RegionKey>();
for (const [r, names] of CITY) for (const n of names) { MAP.set(norm(n), r); MAP.set(norm(n).replace(/^ال/, ""), r); }

export function regionOfCity(city?: string | null): RegionKey | null {
  if (!city) return null;
  const n = norm(city);
  return MAP.get(n) ?? MAP.get(n.replace(/^ال/, "")) ?? null;
}
