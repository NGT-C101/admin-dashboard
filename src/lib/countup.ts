// عدّ الأرقام الكبيرة: تحليل نص الرقم مع الحفاظ على تنسيقه (الفواصل، الكسور، الأرقام العربية، العملة)
const NUM = /[\d٠-٩][\d٠-٩,٬]*(?:[.٫][\d٠-٩]+)?/;
const MARKS = /[\u200e\u200f\u061c]/g;
const toLatin = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[,٬]/g, "").replace("٫", ".");

export type NumParts = { before: string; after: string; value: number; decimals: number; grouped: boolean; arabic: boolean };

/** رقم «صافٍ» يصلح للعدّ: رقم واحد ومعه عملة أو نسبة فقط (لا تواريخ ولا أوقات ولا نصوص) */
export function splitNumber(text: string): NumParts | null {
  const m = NUM.exec(text);
  if (!m) return null;
  const before = text.slice(0, m.index), after = text.slice(m.index + m[0].length);
  if (!/^[\s+\-−▲▼]*$/.test(before.replace(MARKS, ""))) return null;
  if (!/^\s*(%|٪|ر\.?\s?س\.?|SAR|﷼)?\s*$/.test(after.replace(MARKS, ""))) return null;
  const value = Number(toLatin(m[0]));
  if (!Number.isFinite(value) || value === 0) return null;
  const decimals = /[.٫]([\d٠-٩]+)$/.exec(m[0])?.[1].length ?? 0;
  return { before, after, value, decimals, grouped: /[,٬]/.test(m[0]), arabic: /[٠-٩]/.test(m[0]) };
}

export function formatLike(n: number, p: NumParts) {
  let s = n.toLocaleString("en-US", { minimumFractionDigits: p.decimals, maximumFractionDigits: p.decimals, useGrouping: p.grouped });
  if (p.arabic) s = s.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d))).replace(/,/g, "٬").replace(".", "٫");
  return p.before + s + p.after;
}
