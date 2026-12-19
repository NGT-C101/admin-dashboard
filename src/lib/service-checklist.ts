// قائمة الفحص قبل التقديم: بنود ثابتة لكل خدمة (تُرقّى من ملاحظات الجهة المتكررة) وتأشيرها في كل معاملة
export const CHECK_MAX_ITEMS = 25;
export const CHECK_MAX_LEN = 200;

export type CheckMark = { by: string; at: string };
export type Checks = Record<string, CheckMark>;

// تطبيع النص للمقارنة (همزات، تاء مربوطة، علامات ترقيم، مسافات)
export const normItem = (s: string) =>
  s.replace(/[.،,:؛;!؟?"«»()\-–—]/g, " ").replace(/[إأآ]/g, "ا").replace(/ة(?=\s|$)/g, "ه").replace(/ى(?=\s|$)/g, "ي").replace(/\s+/g, " ").trim();

// بنود القائمة من نص (سطر لكل بند) بلا تكرار
export function parseChecklist(text: string) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const t = raw.replace(/^[\s\-•*\d.)]+/, "").trim().slice(0, CHECK_MAX_LEN);
    const k = normItem(t);
    if (!k || seen.has(k)) continue;
    seen.add(k); out.push(t);
    if (out.length >= CHECK_MAX_ITEMS) break;
  }
  return out;
}

export function readChecks(v: unknown): Checks {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Checks = {};
  for (const [k, m] of Object.entries(v as Record<string, unknown>)) {
    if (m && typeof m === "object" && typeof (m as CheckMark).by === "string" && typeof (m as CheckMark).at === "string") out[k] = m as CheckMark;
  }
  return out;
}

// هل البند مؤشَّر؟ (المقارنة بعد التطبيع حتى لا يضيع التأشير عند تعديل بسيط في الصياغة)
export function markOf(checks: Checks, item: string) {
  const k = normItem(item);
  for (const [x, m] of Object.entries(checks)) if (normItem(x) === k) return m;
  return null;
}

export function toggleCheck(checks: Checks, item: string, by: string, at: Date): Checks {
  const k = normItem(item);
  const next: Checks = {};
  let had = false;
  for (const [x, m] of Object.entries(checks)) { if (normItem(x) === k) had = true; else next[x] = m; }
  if (!had) next[item] = { by, at: at.toISOString() };
  return next;
}

// البنود الثابتة غير المؤشَّرة (شرط دخول المرحلة)
export const missingChecks = (curated: string[], checks: Checks) => curated.filter((i) => !markOf(checks, i));

// الملاحظات المتكررة غير الموجودة في القائمة الثابتة (اقتراحات)
export function extraNotes<T extends { reason: string }>(curated: string[], frequent: T[]) {
  const have = new Set(curated.map(normItem));
  return frequent.filter((f) => !have.has(normItem(f.reason)));
}

// أثر القائمة: ملاحظات الجهة لكل 10 معاملات في فترتين متتاليتين
export function notesRate(notes: number, txs: number) {
  return txs ? Math.round((notes / txs) * 100) / 10 : null;
}
