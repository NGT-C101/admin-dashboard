// حسابات أداء الخدمة وتسعيرها ومدتها المعيارية من الواقع، وتوزيع سعر الباقة على خدماتها (دوال صافية قابلة للاختبار)
import { DAY_MS } from "@/lib/time";

export const SLA_MIN_SAMPLE = 5; // أقل عدد معاملات منجزة لاقتراح مدة معيارية
export const PRICE_MIN_SAMPLE = 3; // أقل عدد معاملات منجزة لتقييم الهامش
export const DEFAULT_TARGET_MARGIN = 40; // هامش الربح المستهدف الافتراضي (%)

export function quantile(sorted: number[], q: number) {
  if (!sorted.length) return 0;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

// المدة المقترحة: 80% من المعاملات المنجزة انتهت خلالها (مقرّبة لأعلى)، ولا تقترح شيئاً بعينة صغيرة
export function suggestSla(days: number[], current: number | null) {
  const v = [...days].sort((a, b) => a - b);
  if (v.length < SLA_MIN_SAMPLE) return null;
  const suggested = Math.min(365, Math.max(1, Math.ceil(quantile(v, 0.8))));
  const median = Math.round(quantile(v, 0.5));
  // نقترح التعديل فقط لو الفرق ملموس (يومان أو 20% من المدة الحالية)
  const differs = current == null || Math.abs(suggested - current) >= Math.max(2, Math.round(current * 0.2));
  return { n: v.length, median, suggested, differs, onTime: current ? onTimePct(v, current) : null };
}

// نسبة المعاملات المنجزة خلال المدة المعيارية
export function onTimePct(days: number[], sla: number) {
  if (!days.length) return null;
  return Math.round((days.filter((d) => d <= sla).length / days.length) * 100);
}

// تقريب السعر لأقرب 50 ريالاً لأعلى
export const roundPrice = (n: number) => Math.ceil(n / 50) * 50;

export type PriceAdvice = { status: "loss" | "thin" | "ok" | "unknown"; margin: number | null; suggested: number | null };
// تقييم التسعير: متوسط الأتعاب الفعلية مقابل متوسط التكلفة، والسعر الذي يحقق الهامش المستهدف
export function priceAdvice(o: { n: number; avgFee: number; avgCost: number; target: number }): PriceAdvice {
  if (o.n < PRICE_MIN_SAMPLE || o.avgFee <= 0) return { status: "unknown", margin: null, suggested: null };
  const margin = Math.round(((o.avgFee - o.avgCost) / o.avgFee) * 100);
  const t = Math.min(90, Math.max(0, o.target)) / 100;
  const suggested = o.avgCost > 0 ? roundPrice(o.avgCost / (1 - t)) : null;
  const status = margin < 0 ? "loss" : margin < o.target ? "thin" : "ok";
  return { status, margin, suggested: status === "ok" ? null : suggested };
}

export const PRICE_STATUS: Record<PriceAdvice["status"], { label: string; cls: string }> = {
  loss: { label: "خاسرة", cls: "bg-rose-50 text-rose-800" },
  thin: { label: "هامش ضعيف", cls: "bg-amber-50 text-amber-800" },
  ok: { label: "مربحة", cls: "bg-emerald-50 text-emerald-800" },
  unknown: { label: "بيانات غير كافية", cls: "bg-neutral-100 text-neutral-600" },
};

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
// عدد المعاملات لكل شهر في آخر N شهراً (بتوقيت الرياض)، الأقدم أولاً
export function monthlyCounts(dates: Date[], months: number, now: Date) {
  const riy = (d: Date) => new Date(d.getTime() + 3 * 3600_000);
  const n = riy(now);
  const out: { key: string; short: string; label: string; n: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - i, 1));
    out.push({ key: `${d.getUTCFullYear()}-${d.getUTCMonth()}`, short: AR_MONTHS[d.getUTCMonth()], label: `${AR_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`, n: 0 });
  }
  const idx = new Map(out.map((m, i) => [m.key, i]));
  for (const x of dates) {
    const r = riy(x);
    const i = idx.get(`${r.getUTCFullYear()}-${r.getUTCMonth()}`);
    if (i != null) out[i].n++;
  }
  return out;
}

// المدة الفعلية لكل خطوة في مسار الخدمة: من إنجاز الخطوة السابقة (أو فتح المعاملة) حتى إنجازها، الوسيط لكل ترتيب
export function stepActuals(txs: { createdAt: Date; steps: { order: number; title: string; days: number | null; doneAt: Date | null }[] }[]) {
  const by = new Map<number, { title: string; planned: number | null; d: number[] }>();
  for (const t of txs) {
    const steps = [...t.steps].sort((a, b) => a.order - b.order);
    let prev = t.createdAt.getTime();
    for (const s of steps) {
      if (!s.doneAt) break; // بعد أول خطوة غير منجزة لا يصح القياس
      const d = Math.max(0, (s.doneAt.getTime() - prev) / DAY_MS);
      prev = Math.max(prev, s.doneAt.getTime());
      const g = by.get(s.order) ?? { title: s.title, planned: s.days, d: [] };
      g.d.push(d);
      by.set(s.order, g);
    }
  }
  return [...by].sort((a, b) => a[0] - b[0]).map(([order, g]) => {
    const v = g.d.sort((a, b) => a - b);
    const median = Math.round(quantile(v, 0.5) * 10) / 10;
    return { order, title: g.title, planned: g.planned, median, n: v.length, slow: g.planned != null && median > g.planned * 1.25 + 0.5 };
  });
}

// توزيع سعر الباقة على خدماتها بنسبة أتعابها المعتادة، والفرق الناتج عن التقريب على آخر بند
export function splitPrice(total: number, weights: (number | null)[]) {
  if (!weights.length) return [];
  // الخدمة بلا سعر معتاد تأخذ متوسط أسعار باقي الخدمات (وبالتساوي لو لا توجد أسعار أصلاً)
  const known = weights.filter((x): x is number => !!x && x > 0);
  const avg = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;
  const base = weights.map((x) => (x && x > 0 ? x : avg));
  const bs = base.reduce((a, b) => a + b, 0);
  const parts = base.map((x) => Math.floor(((total * x) / bs) * 100) / 100);
  const rest = Math.round((total - parts.reduce((a, b) => a + b, 0)) * 100) / 100;
  parts[parts.length - 1] = Math.round((parts[parts.length - 1] + rest) * 100) / 100;
  return parts;
}

// خصم الباقة مقابل مجموع الأتعاب المعتادة لخدماتها
export function bundleSaving(price: number, stdSum: number) {
  if (stdSum <= 0) return null;
  const pct = Math.round(((stdSum - price) / stdSum) * 100);
  return { amount: Math.round((stdSum - price) * 100) / 100, pct };
}

// دمج عدّي الجديد والمكتمل لكل شهر بصيغة الرسم الشهري
export function monthlyMoves(created: Date[], done: Date[], months: number, now: Date) {
  const a = monthlyCounts(created, months, now), b = monthlyCounts(done, months, now);
  return a.map((m, i) => ({ key: m.key, short: m.short, label: m.label, created: m.n, done: b[i].n }));
}

export const BUNDLE_MAX_ITEMS = 12; // أقصى عدد خدمات في الباقة
