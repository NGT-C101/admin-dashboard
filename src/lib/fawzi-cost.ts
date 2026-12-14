// تقدير تكلفة فوزي بأسعار النموذج الأساسي (دولار لكل مليون رمز): إدخال 4، مقروء من الذاكرة المؤقتة 0.4، إخراج 20
export const costUsd = (i: number, c: number, o: number) => (i * 4 + c * 0.4 + o * 20) / 1e6;
export const costSar = (i: number, c: number, o: number) => costUsd(i, c, o) * 3.75;

/** بداية الشهر الحالي بتوقيت الرياض (UTC+3) */
export function riyadhMonthStart(now = Date.now()) {
  const d = new Date(now + 3 * 3600_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 3 * 3600_000);
}
