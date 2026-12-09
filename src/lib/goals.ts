// الأهداف الشهرية: القيم المحققة (تلقائية من المنصة أو يدوية)، نسبة الإنجاز، ودخولها في تقييم الأداء (50%)
import "server-only";
import type { GoalMetric, GoalPlanStatus } from "@prisma/client";
import { type CurrentUser, can } from "./auth";
import { db } from "./db";
import { computeMetrics } from "./performance";
import { employeeCsat } from "./surveys";
import { DAY_MS, monthBounds } from "./time";

export const GOAL_WEIGHT_IN_REVIEW = 0.5;

export const METRIC_INFO: Record<GoalMetric, { label: string; unit: string; hint: string; auto: boolean }> = {
  MANUAL: { label: "هدف يدوي", unit: "", hint: "الموظف يحدّث القيمة المحققة (مثلاً: إنهاء دورة = 1، أو نسبة إنجاز مشروع)", auto: false },
  TX_COMPLETED: { label: "عدد المعاملات المنجزة", unit: "معاملة", hint: "المعاملات المسندة إليه التي وصلت مرحلة مكتملة خلال الشهر", auto: true },
  TX_ON_TIME_PCT: { label: "نسبة الإنجاز في الموعد", unit: "%", hint: "من المعاملات المنجزة خلال الشهر", auto: true },
  ATTENDANCE_PCT: { label: "نسبة الالتزام بالدوام", unit: "%", hint: "أيام الحضور والإجازات المعتمدة من أيام العمل", auto: true },
  TX_RATING_AVG: { label: "متوسط تقييم المعاملات", unit: "من 5", hint: "تقييمات المعاملات خلال الشهر", auto: true },
  QUOTES_ACCEPTED: { label: "عروض أسعار مقبولة", unit: "عرض", hint: "عروض الأسعار التي أنشأها وقبلها العميل خلال الشهر", auto: true },
  CLIENT_SATISFACTION: { label: "رضا العملاء", unit: "من 5", hint: "متوسط تقييم العملاء في استبيانات الرضا عن معاملاته خلال الشهر", auto: true },
};

export const PLAN_STATUS_LABELS: Record<GoalPlanStatus, string> = { DRAFT: "مسودة لدى المدير", SENT: "بانتظار موافقة الموظف", AGREED: "وافق عليها الموظف" };
export const PLAN_STATUS_STYLES: Record<GoalPlanStatus, string> = {
  DRAFT: "bg-neutral-100 text-neutral-700 ring-neutral-200",
  SENT: "bg-amber-50 text-amber-800 ring-amber-200",
  AGREED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};

// من يضع أهداف الموظف: مديره المباشر أو الموارد البشرية (تعديل) — وليس هو نفسه
export function canSetGoals(user: CurrentUser, e: { id: string; manager: { userId: string | null } | null }) {
  if (user.employeeId === e.id) return false;
  return (!!e.manager?.userId && e.manager.userId === user.id) || can(user, "employees", "EDIT");
}

type Emp = { id: string; hireDate: Date; userId: string | null };
type G = { id: string; metric: GoalMetric; target: unknown; weight: number; manualValue: unknown };

// القيم الفعلية لكل مؤشر تلقائي في شهر معيّن
export async function monthActuals(e: Emp, month: string) {
  const { start, end } = monthBounds(month);
  const last = new Date(end.getTime() - DAY_MS);
  const m = await computeMetrics(e, start, last);
  const [quotes, csat] = e.userId ? await Promise.all([
    db.quote.count({ where: { createdById: e.userId, status: "ACCEPTED", decidedAt: { gte: start, lt: end } } }),
    employeeCsat(e.userId, start, end),
  ]) : [0, null];
  return {
    TX_COMPLETED: e.userId ? m.completed : null,
    TX_ON_TIME_PCT: e.userId && m.completed ? Math.round((m.onTime / m.completed) * 100) : null,
    ATTENDANCE_PCT: m.commitment,
    TX_RATING_AVG: e.userId ? m.txRatingAvg ?? null : null,
    QUOTES_ACCEPTED: e.userId ? quotes : null,
    CLIENT_SATISFACTION: csat?.avg ?? null,
  } satisfies Partial<Record<GoalMetric, number | null>>;
}
export type Actuals = Awaited<ReturnType<typeof monthActuals>>;

export function goalActual(g: G, a: Actuals): number | null {
  if (g.metric === "MANUAL") return g.manualValue == null ? null : Number(g.manualValue);
  return a[g.metric] ?? null;
}
// نسبة إنجاز الهدف (0–1، لا تتجاوز 100%)
export function goalPct(g: G, actual: number | null) {
  const target = Number(g.target);
  if (actual == null || !(target > 0)) return 0;
  return Math.max(0, Math.min(1, actual / target));
}
// نسبة إنجاز الخطة: متوسط موزون
export function planPct(goals: G[], a: Actuals) {
  const total = goals.reduce((s, g) => s + Math.max(0, g.weight), 0);
  if (!total) return null;
  return goals.reduce((s, g) => s + Math.max(0, g.weight) * goalPct(g, goalActual(g, a)), 0) / total;
}

// للتقييم: متوسط إنجاز الخطط الشهرية داخل فترة التقييم (null إن لم توجد أهداف)
export async function periodGoalsPct(e: Emp, start: Date, end: Date) {
  const months: string[] = [];
  for (let d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1)); d <= end; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
    months.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  const plans = await db.goalPlan.findMany({ where: { employeeId: e.id, month: { in: months }, status: { not: "DRAFT" } }, include: { goals: true } });
  const pcts: number[] = [];
  for (const p of plans) {
    if (!p.goals.length) continue;
    const v = planPct(p.goals, await monthActuals(e, p.month));
    if (v != null) pcts.push(v);
  }
  return pcts.length ? { pct: pcts.reduce((a, b) => a + b, 0) / pcts.length, months: pcts.length } : null;
}

// الدرجة النهائية: 50% معايير (1–5) + 50% أهداف (0% = 1، 100% = 5)
export function combinedOverall(criteriaAvg: number, goalsPct: number | null) {
  if (goalsPct == null) return Math.round(criteriaAvg * 100) / 100;
  const goals5 = 1 + 4 * goalsPct;
  return Math.round(((1 - GOAL_WEIGHT_IN_REVIEW) * criteriaAvg + GOAL_WEIGHT_IN_REVIEW * goals5) * 100) / 100;
}

export const pctText = (p: number | null | undefined) => (p == null ? "—" : `${Math.round(p * 100)}%`);
export const pctColor = (p: number | null | undefined) => (p == null ? "#a49a8f" : p >= 0.9 ? "#059669" : p >= 0.7 ? "#0284c7" : p >= 0.5 ? "#d97706" : "#dc2626");
