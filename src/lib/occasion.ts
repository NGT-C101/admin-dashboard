// مناسبات المملكة: لمسة بصرية خفيفة تتغير وحدها في المنصة (اليوم الوطني، يوم التأسيس، رمضان، العيدان)
// ملف عادي بلا server-only حتى يُختبر بسهولة.
const TZ = "Asia/Riyadh";
const greg = new Intl.DateTimeFormat("en-u-ca-gregory-nu-latn", { year: "numeric", month: "numeric", day: "numeric", timeZone: TZ });
const hij = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { year: "numeric", month: "numeric", day: "numeric", timeZone: TZ });

function parts(f: Intl.DateTimeFormat, d: Date) {
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { y: Number(String(p.year).replace(/\D/g, "")), m: Number(p.month), d: Number(p.day) };
}

export type OccasionKey = "national" | "founding" | "ramadan" | "eid-fitr" | "eid-adha";
export type Occasion = { key: OccasionKey; label: string };

export function currentOccasion(now = new Date()): Occasion | null {
  const g = parts(greg, now);
  const h = parts(hij, now);
  if (g.m === 9 && g.d >= 20 && g.d <= 24) return { key: "national", label: `اليوم الوطني السعودي ${g.y - 1930}` };
  if (g.m === 2 && g.d >= 20 && g.d <= 23) return { key: "founding", label: "يوم التأسيس" };
  if (h.m === 10 && h.d <= 4) return { key: "eid-fitr", label: "عيد فطر سعيد" };
  if (h.m === 12 && h.d >= 9 && h.d <= 13) return { key: "eid-adha", label: "عيد أضحى مبارك" };
  if (h.m === 9) return { key: "ramadan", label: "رمضان مبارك" };
  return null;
}
