// سجل المخاطر — منطق خالص: الدرجة والمستوى، المصفوفة 5×5، موعد المراجعة، اتجاه الخطر
import type { RiskCategory, RiskResponse, RiskStatus } from "@prisma/client";
import { DAY_MS } from "./time";

export const riskNumber = (n: number) => `RK-${String(n).padStart(4, "0")}`;

export const RISK_CATEGORY_LABELS: Record<RiskCategory, string> = {
  STRATEGIC: "استراتيجية", OPERATIONAL: "تشغيلية", FINANCIAL: "مالية", COMPLIANCE: "نظامية وامتثال",
  LEGAL: "قانونية وتعاقدية", PEOPLE: "الموارد البشرية", TECH: "التقنية وأمن المعلومات", REPUTATION: "السمعة والعملاء",
};
export const RISK_STATUS_LABELS: Record<RiskStatus, string> = { OPEN: "قائم", MITIGATING: "قيد المعالجة", ACCEPTED: "مقبول", CLOSED: "مُغلق" };
export const RISK_RESPONSE_LABELS: Record<RiskResponse, string> = { REDUCE: "تقليل", AVOID: "تجنّب", TRANSFER: "نقل (تأمين/عقد)", ACCEPT: "قبول" };
export const LIKELIHOOD_LABELS = ["", "نادر", "غير مرجّح", "محتمل", "مرجّح", "شبه مؤكد"];
export const IMPACT_LABELS = ["", "ضئيل", "بسيط", "متوسط", "كبير", "جسيم"];

export const validScale = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 5;
export const riskScore = (l: number, i: number) => l * i;

export type RiskLevel = "low" | "medium" | "high" | "critical";
export function riskLevel(score: number): RiskLevel {
  if (score >= 15) return "critical";
  if (score >= 10) return "high";
  if (score >= 5) return "medium";
  return "low";
}
export const LEVEL_LABELS: Record<RiskLevel, string> = { low: "منخفض", medium: "متوسط", high: "مرتفع", critical: "حرج" };
export const LEVEL_STYLES: Record<RiskLevel, string> = {
  low: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200", medium: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  high: "bg-orange-100 text-orange-800 ring-1 ring-orange-300", critical: "bg-rose-100 text-rose-800 ring-1 ring-rose-300",
};
// خلايا المصفوفة (خلفية أخف من الشارة)
export const CELL_STYLES: Record<RiskLevel, string> = { low: "bg-emerald-50", medium: "bg-amber-50", high: "bg-orange-100", critical: "bg-rose-100" };

/** المصفوفة: counts[l][i] لعدد المخاطر عند الاحتمال l والأثر i (1..5) */
export function riskMatrix(risks: { likelihood: number; impact: number }[]) {
  const m = Array.from({ length: 6 }, () => Array(6).fill(0) as number[]);
  for (const r of risks) if (validScale(r.likelihood) && validScale(r.impact)) m[r.likelihood][r.impact]++;
  return m;
}

export const nextReviewDate = (from: Date, days: number) => new Date(from.getTime() + Math.max(7, Math.min(365, days)) * DAY_MS);
export const reviewDue = (r: { status: string; nextReviewAt: Date }, today: Date) => r.status !== "CLOSED" && r.nextReviewAt <= today;

/** اتجاه الخطر من آخر مراجعتين: ارتفع / انخفض / ثابت */
export function riskTrend(reviews: { likelihood: number; impact: number; createdAt: Date }[]): "up" | "down" | "same" | null {
  if (reviews.length < 2) return null;
  const [a, b] = [...reviews].sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime());
  const d = riskScore(a.likelihood, a.impact) - riskScore(b.likelihood, b.impact);
  return d > 0 ? "up" : d < 0 ? "down" : "same";
}

/** المخاطر الأعلى أولاً، وعند التساوي الأقدم مراجعةً */
export const byScore = <T extends { likelihood: number; impact: number; nextReviewAt: Date }>(a: T, b: T) =>
  riskScore(b.likelihood, b.impact) - riskScore(a.likelihood, a.impact) || a.nextReviewAt.getTime() - b.nextReviewAt.getTime();
