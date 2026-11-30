// التدريب والشهادات: التسميات، حالة الشهادة، إعدادات التذكير، والملخصات (للملف وتقييم الأداء)
import "server-only";
import type { TraineeStatus, TrainingKind, TrainingStatus } from "@prisma/client";
import { type CurrentUser, can } from "./auth";
import { db } from "./db";
import { DAY_MS, riyadhToday } from "./time";

export const courseNumber = (n: number) => `TRN-${String(n).padStart(4, "0")}`;
export const certNumber = (n: number) => `CRT-${String(n).padStart(4, "0")}`;

// التسجيل والتعديل للموارد البشرية فقط (قرار المالك)
export const canManageTraining = (user: CurrentUser) => can(user, "employees", "EDIT");

export const KIND_LABELS: Record<TrainingKind, string> = {
  INTERNAL: "داخلية (تنظمها الشركة)",
  EXTERNAL: "لدى جهة خارجية",
  ONLINE: "عن بُعد",
};
export const KIND_SHORT: Record<TrainingKind, string> = { INTERNAL: "داخلية", EXTERNAL: "خارجية", ONLINE: "عن بُعد" };

export const TRAINING_CATEGORIES = [
  "الأنظمة والمنصات الحكومية", "خدمة العملاء", "المهارات الإدارية والقيادية", "المالية والمحاسبة",
  "الموارد البشرية ونظام العمل", "الحاسب والتقنية", "اللغات", "السلامة المهنية", "أخرى",
];

// حالة الدورة المعروضة: المخططة تصبح «جارية» بين تاريخي البداية والنهاية، و«بانتظار رصد النتائج» بعد النهاية
export type CourseView = "UPCOMING" | "RUNNING" | "AWAITING" | "COMPLETED" | "CANCELLED";
export function courseView(c: { status: TrainingStatus; startDate: Date; endDate: Date | null }, today = riyadhToday()): CourseView {
  if (c.status === "COMPLETED") return "COMPLETED";
  if (c.status === "CANCELLED") return "CANCELLED";
  const end = c.endDate ?? c.startDate;
  if (today < c.startDate) return "UPCOMING";
  if (today <= end) return "RUNNING";
  return "AWAITING";
}
export const COURSE_VIEW_LABELS: Record<CourseView, string> = {
  UPCOMING: "قادمة",
  RUNNING: "جارية الآن",
  AWAITING: "انتهت — بانتظار رصد النتائج",
  COMPLETED: "مكتملة",
  CANCELLED: "ملغاة",
};
export const COURSE_VIEW_STYLES: Record<CourseView, string> = {
  UPCOMING: "bg-sky-50 text-sky-700 ring-sky-200",
  RUNNING: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  AWAITING: "bg-amber-50 text-amber-800 ring-amber-200",
  COMPLETED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  CANCELLED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};

export const TRAINEE_LABELS: Record<TraineeStatus, string> = {
  ENROLLED: "مسجّل",
  COMPLETED: "أتمّ الدورة",
  ABSENT: "لم يُتمّ",
  WITHDRAWN: "انسحب",
};
export const TRAINEE_STYLES: Record<TraineeStatus, string> = {
  ENROLLED: "bg-sky-50 text-sky-700 ring-sky-200",
  COMPLETED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  ABSENT: "bg-red-50 text-red-700 ring-red-200",
  WITHDRAWN: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};

// ===== إعدادات التذكير بانتهاء الشهادات (AppMeta) =====
const KEY = "training-settings";
export type TrainingSettings = { remindDays: number[] };
export const DEFAULT_REMIND_DAYS = [60, 30, 7];

export async function getTrainingSettings(): Promise<TrainingSettings> {
  const row = await db.appMeta.findUnique({ where: { key: KEY } });
  try {
    const v = row ? (JSON.parse(row.value) as Partial<TrainingSettings>) : {};
    const days = (v.remindDays ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 365);
    return { remindDays: days.length ? [...new Set(days)].sort((a, b) => b - a) : DEFAULT_REMIND_DAYS };
  } catch {
    return { remindDays: DEFAULT_REMIND_DAYS };
  }
}
export async function saveTrainingSettings(s: TrainingSettings) {
  const value = JSON.stringify(s);
  await db.appMeta.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}
export const alertHorizon = (s: TrainingSettings) => Math.max(...s.remindDays);

// ===== حالة الشهادة =====
export type CertState = "valid" | "soon" | "expired" | "permanent";
export function certState(expiresAt: Date | null, horizonDays: number, today = riyadhToday()): CertState {
  if (!expiresAt) return "permanent";
  if (expiresAt < today) return "expired";
  if (expiresAt.getTime() - today.getTime() <= horizonDays * DAY_MS) return "soon";
  return "valid";
}
export const CERT_STATE_LABELS: Record<CertState, string> = { valid: "سارية", soon: "تنتهي قريباً", expired: "منتهية", permanent: "لا تنتهي" };
export const CERT_STATE_STYLES: Record<CertState, string> = {
  valid: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  soon: "bg-amber-50 text-amber-800 ring-amber-200",
  expired: "bg-red-50 text-red-700 ring-red-200",
  permanent: "bg-sky-50 text-sky-700 ring-sky-200",
};

// تاريخ الانتهاء من تاريخ الإصدار + عدد الأشهر
export function addMonthsToDate(d: Date, months: number) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, d.getUTCDate()));
  // 31 يناير + شهر → آخر يوم في فبراير
  if (x.getUTCDate() !== d.getUTCDate()) x.setUTCDate(0);
  return x;
}

export const hoursText = (h: number) => {
  const v = Math.round(h * 10) / 10;
  const s = Number.isInteger(v) ? String(v) : v.toFixed(1);
  return v === 1 ? "ساعة واحدة" : v === 2 ? "ساعتان" : v > 2 && v <= 10 && Number.isInteger(v) ? `${s} ساعات` : `${s} ساعة`;
};

// ===== ملخص تدريب موظف خلال فترة (للعرض في تقييم الأداء والملف) =====
export async function trainingSummary(employeeId: string, from: Date, to: Date) {
  const [done, certs] = await Promise.all([
    db.trainingEnrollment.findMany({
      where: { employeeId, status: "COMPLETED", course: { status: "COMPLETED", OR: [{ endDate: { gte: from, lte: to } }, { endDate: null, startDate: { gte: from, lte: to } }] } },
      select: { score: true, course: { select: { id: true, title: true, hours: true } } },
    }),
    db.employeeCertificate.findMany({
      where: { employeeId, issuedAt: { gte: from, lte: to } },
      select: { id: true, name: true, enrollmentId: true, hours: true },
    }),
  ]);
  // ساعات الدورات + ساعات الشهادات المسجلة يدوياً (غير الصادرة من دورة حتى لا تُحسب مرتين)
  const hours = done.reduce((s, d) => s + Number(d.course.hours ?? 0), 0) + certs.filter((c) => !c.enrollmentId).reduce((s, c) => s + Number(c.hours ?? 0), 0);
  const scores = done.map((d) => d.score).filter((x): x is number => x !== null);
  return {
    courses: done.length,
    hours,
    certificates: certs.length,
    avgScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    titles: done.map((d) => d.course.title),
  };
}
