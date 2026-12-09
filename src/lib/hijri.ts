// تحويل التاريخ الهجري (أم القرى) إلى ميلادي — لملفات Excel التي تأتي بالهجري من المنصات الحكومية
const fmt = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" });

function hijriOf(d: Date) {
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { y: Number(String(p.year).replace(/\D/g, "")), m: Number(p.month), d: Number(p.day) };
}

export function hijriToGregorian(y: number, m: number, d: number): Date | null {
  if (m < 1 || m > 12 || d < 1 || d > 30 || y < 1300 || y > 1600) return null;
  // تقدير أولي ثم بحث حول التقدير
  const approx = Date.UTC(622, 6, 16) + ((y - 1) * 354.36707 + (m - 1) * 29.530588 + (d - 1)) * 86400000;
  for (let off = -45; off <= 45; off++) {
    const g = new Date(approx + off * 86400000);
    const h = hijriOf(g);
    if (h.y === y && h.m === m && h.d === d) return new Date(Date.UTC(g.getUTCFullYear(), g.getUTCMonth(), g.getUTCDate()));
  }
  return null;
}

// يقبل: 2027-03-15 · 15/03/2027 · 1448-09-10 · 10/09/1448 (هجري إذا كانت السنة بين 1300 و1600)
export function parseAnyDate(raw: string): Date | null | "invalid" {
  const s = raw.trim().replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/هـ?$/, "").trim();
  if (!s) return null;
  let y: number, m: number, d: number;
  let mm = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (mm) { y = +mm[1]; m = +mm[2]; d = +mm[3]; } else {
    mm = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (!mm) return "invalid";
    d = +mm[1]; m = +mm[2]; y = +mm[3];
  }
  if (y >= 1300 && y <= 1600) return hijriToGregorian(y, m, d) ?? "invalid";
  const g = new Date(Date.UTC(y, m - 1, d));
  return g.getUTCMonth() === m - 1 && y > 1900 && y < 2200 ? g : "invalid";
}
