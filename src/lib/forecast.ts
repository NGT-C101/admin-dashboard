// توقع الإيرادات (منطق خالص قابل للاختبار): الإيراد قبل الضريبة لكل شهر قادم من أربعة مكونات
// مؤكد (عقود وباقات سارية) + تجديدات عقود متوقعة + صفقات مرجّحة + إيراد المعاملات المعتاد (متوسط حديث × موسمية)
import type { DealStage } from "@prisma/client";

export const FORECAST_MONTHS = 12;
export type PartKey = "actual" | "contracted" | "renewals" | "pipeline" | "runRate";
export const PART_LABELS: Record<PartKey, string> = {
  actual: "المحقق حتى الآن",
  contracted: "مؤكد من العقود والباقات",
  renewals: "تجديدات عقود متوقعة",
  pipeline: "صفقات مرجّحة",
  runRate: "إيراد المعاملات المعتاد",
};
export const PART_HINTS: Record<PartKey, string> = {
  actual: "فواتير صادرة هذا الشهر (بعد خصم الإشعارات الدائنة)",
  contracted: "الباقات الشهرية والعقود السنوية السارية التي لم تُفوتر فترتها بعد",
  renewals: "عقود تنتهي دون تجديد تلقائي × نسبة التجديد",
  pipeline: "الصفقات المفتوحة × احتمال الكسب لمرحلتها، في شهر الإغلاق المتوقع",
  runRate: "متوسط إيراد المعاملات غير التعاقدية في الأشهر الأخيرة × موسمية الشهر",
};
// ترتيب ثابت للمكونات وألوانها (لا تتغير بتغير الفلتر)
export const PART_ORDER: PartKey[] = ["actual", "contracted", "renewals", "pipeline", "runRate"];
export const PART_COLORS: Record<PartKey, string> = {
  // ترتيب لوحة الألوان المعتمدة (مُتحقق منها لعمى الألوان)؛ الأرقام تظهر في الجدول والتلميح لا بلون العمود
  actual: "#257de0", contracted: "#f47230", renewals: "#00b894", pipeline: "#f2a600", runRate: "#ee7fac",
};

export type Scenario = "low" | "base" | "high";
export const SCENARIO_LABELS: Record<Scenario, string> = { low: "متحفظ", base: "أساسي", high: "متفائل" };

export type ForecastSettings = { runRateMonths: 3 | 6 | 12; renewalRate: number | null; seasonality: boolean };
export const DEFAULT_SETTINGS: ForecastSettings = { runRateMonths: 6, renewalRate: null, seasonality: true };
export const DEFAULT_RENEWAL_RATE = 0.7;

const r2 = (v: number) => Math.round(v * 100) / 100;
export const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
export const addMonthKey = (m: string, k: number) => {
  const [y, mo] = m.split("-").map(Number);
  return monthKey(new Date(Date.UTC(y, mo - 1 + k, 1)));
};
export const monthsFrom = (m: string, n: number) => Array.from({ length: n }, (_, k) => addMonthKey(m, k));
const monthStart = (m: string) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo - 1, 1)); };

export function parseSettings(raw: string | null | undefined): ForecastSettings {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<ForecastSettings>) : {};
    const rr = [3, 6, 12].includes(Number(v.runRateMonths)) ? (Number(v.runRateMonths) as 3 | 6 | 12) : DEFAULT_SETTINGS.runRateMonths;
    const rate = v.renewalRate === null || v.renewalRate === undefined ? null : Number(v.renewalRate);
    return { runRateMonths: rr, renewalRate: rate !== null && rate >= 0 && rate <= 1 ? rate : null, seasonality: v.seasonality !== false };
  } catch { return { ...DEFAULT_SETTINGS }; }
}

type ContractLike = { type: "MONTHLY" | "ANNUAL" | "ONE_TIME"; startDate: Date; endDate: Date | null; autoRenew: boolean };

/** الفترة المفوترة لعقد في شهر معين (YYYY-MM للباقة، YYYY للسنوي)، أو null إن لم يستحق فيه */
export function contractPeriodIn(c: ContractLike, m: string): string | null {
  const s = monthStart(m), next = monthStart(addMonthKey(m, 1));
  if (c.type === "ONE_TIME" || c.startDate >= next) return null;
  if (c.endDate && !c.autoRenew && c.endDate < s) return null;
  if (c.type === "MONTHLY") return m;
  return c.startDate.getUTCMonth() === s.getUTCMonth() ? m.slice(0, 4) : null; // السنوي: في شهر ذكرى البدء
}

/** شهر التجديد المتوقع لعقد ينتهي: الباقة تستمر من الشهر التالي لانتهائها، والسنوي في ذكراه التالية */
export function renewalMonths(c: ContractLike & { endDate: Date }, months: string[]): string[] {
  const after = monthKey(new Date(Date.UTC(c.endDate.getUTCFullYear(), c.endDate.getUTCMonth() + 1, 1)));
  if (c.type === "MONTHLY") return months.filter((m) => m >= after);
  if (c.type === "ANNUAL") return months.filter((m) => m >= after && Number(m.slice(5)) - 1 === c.startDate.getUTCMonth());
  return [];
}

/** نسبة التجديد التاريخية؛ null إن كانت العينة أقل من 3 عقود */
export function renewalRateFrom(ended: number, renewed: number): number | null {
  return ended >= 3 ? Math.min(1, renewed / ended) : null;
}

const DEFAULT_CLOSE_DAYS: Record<DealStage, number> = { NEW: 90, CONTACTED: 60, PROPOSAL: 30, NEGOTIATION: 14, WON: 0, LOST: 0 };
/** شهر الإغلاق المتوقع للصفقة: تاريخها المتوقع، أو تقدير حسب المرحلة؛ وما فات موعده ينزاح للشهر التالي */
export function dealMonth(expectedClose: Date | null, stage: DealStage, today: Date): string {
  const cur = monthKey(today);
  if (!expectedClose) return monthKey(new Date(today.getTime() + DEFAULT_CLOSE_DAYS[stage] * 86400000));
  if (expectedClose < today) return addMonthKey(cur, 1);
  return monthKey(expectedClose);
}

/** متوسط مرجّح بالحداثة (الأحدث وزنه أكبر) — القيم مرتبة من الأقدم للأحدث */
export function recencyAverage(values: number[]): number {
  if (!values.length) return 0;
  let s = 0, w = 0;
  values.forEach((v, i) => { s += v * (i + 1); w += i + 1; });
  return r2(s / w);
}

/** معامل الموسمية لشهر: إيراده في السنة الماضية ÷ متوسط آخر 12 شهراً، محصور بين 0.7 و1.3 (1 إن لم يكن لكل شهر منها إيراد) */
export function seasonFactor(history: Map<string, number>, m: string, lastFull: string): number {
  const last12 = monthsFrom(addMonthKey(lastFull, -11), 12);
  if (!last12.every((k) => (history.get(k) ?? 0) > 0)) return 1; // شهر بلا إيراد يعني تاريخاً غير كافٍ
  const avg = last12.reduce((s, k) => s + (history.get(k) ?? 0), 0) / 12;
  const same = history.get(addMonthKey(m, -12));
  if (!avg || same === undefined) return 1;
  return Math.round(Math.min(1.3, Math.max(0.7, same / avg)) * 100) / 100;
}

export type MonthParts = Record<PartKey, number>;
export type Full = { renewals: number; pipeline: number }; // القيمة الكاملة قبل الترجيح (سقف المتفائل)

/** السيناريوهات: المتحفظ يخصم من غير المؤكد، والمتفائل يزيده دون تجاوز قيمته الكاملة */
export function scenarios(p: MonthParts, full: Full) {
  const sure = p.actual + p.contracted;
  return {
    low: r2(sure + p.renewals * 0.7 + p.pipeline * 0.5 + p.runRate * 0.85),
    base: r2(sure + p.renewals + p.pipeline + p.runRate),
    high: r2(sure + Math.min(full.renewals, p.renewals * 1.2) + Math.min(full.pipeline, p.pipeline * 1.4) + p.runRate * 1.15),
  };
}

/** دقة التوقع: 100% ناقص نسبة الخطأ المطلق إلى الفعلي (لا تقل عن صفر) */
export function accuracyPct(forecast: number, actual: number): number | null {
  if (actual <= 0 && forecast <= 0) return null;
  const err = Math.abs(actual - forecast) / Math.max(Math.abs(actual), 1);
  return Math.max(0, Math.round((1 - err) * 100));
}

/** حالة الشهر مقابل المستهدف */
export function targetGap(base: number, target: number | null) {
  if (!target || target <= 0) return null;
  const pct = Math.round((base / target) * 100);
  return { pct, state: pct >= 100 ? "above" : pct >= 85 ? "near" : "below" } as const;
}
export const GAP_LABELS = { above: "يتجاوز المستهدف", near: "قريب من المستهدف", below: "أقل من المستهدف" } as const;
export const GAP_STYLES = {
  above: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  near: "bg-amber-50 text-amber-800 ring-amber-200",
  below: "bg-rose-50 text-rose-700 ring-rose-200",
} as const;
