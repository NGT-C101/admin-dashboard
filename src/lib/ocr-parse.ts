// استخراج الأرقام والتواريخ من نص صورة المستند (إقامة أو سجل تجاري) — بدون أي جهة خارجية
import { parseAnyDate } from "./hijri";

export type OcrKind = "iqama" | "cr";
export type OcrResult = { numbers: string[]; dates: { iso: string; hijri: boolean; raw: string }[]; expiry: string | null };

const latin = (s: string) => s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776));

export function parseOcrText(text: string, kind: OcrKind, today = new Date()): OcrResult {
  const t = latin(text).replace(/[|\\]/g, "/");
  // الأرقام: 10 خانات (الإقامة تبدأ بـ 2، الهوية بـ 1، والسجل بـ 1 أو 2 أو 4 أو 7)، مع تجاهل المسافات داخل الرقم
  const nums = new Set<string>();
  for (const m of t.matchAll(/(?<!\d)(\d[\d ]{8,20}\d)(?!\d)/g)) {
    const d = m[1].replace(/ /g, "");
    if (d.length !== 10) continue;
    if (kind === "iqama" && !/^[12]/.test(d)) continue;
    if (kind === "cr" && !/^[1247]/.test(d)) continue;
    nums.add(d);
  }
  // التواريخ: يوم/شهر/سنة أو سنة/شهر/يوم بأي فاصل — الهجري (14xx) يُحوَّل لميلادي
  const dates = new Map<string, { iso: string; hijri: boolean; raw: string }>();
  for (const m of t.matchAll(/(?<!\d)(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})(?!\d)/g)) {
    const r = parseAnyDate(m[1]);
    if (!(r instanceof Date)) continue;
    const iso = r.toISOString().slice(0, 10);
    if (!dates.has(iso)) dates.set(iso, { iso, hijri: /(^|[-/.])1[34]\d\d([-/.]|$)/.test(m[1]), raw: m[1] });
  }
  const list = [...dates.values()].sort((a, b) => a.iso.localeCompare(b.iso));
  // تاريخ الانتهاء المرجّح: أبعد تاريخ في المستقبل (أو أحدث تاريخ لو كلها ماضية)
  const todayIso = today.toISOString().slice(0, 10);
  const future = list.filter((d) => d.iso >= todayIso);
  const expiry = (future.at(-1) ?? list.at(-1))?.iso ?? null;
  return { numbers: [...nums], dates: list, expiry };
}
