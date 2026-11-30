// المخالفات والجزاءات: اللائحة، التكرار خلال 180 يوماً، مهلة الرد، مبلغ الحسم، وما يُخصم في المسير
// مراجع نظام العمل (للعرض فقط، تُراجع مع المختص): لا جزاء قبل إبلاغ العامل كتابةً وسماع أقواله؛
// لا اتهام بمخالفة مضى على كشفها 30 يوماً؛ الغرامة عن المخالفة الواحدة لا تزيد على أجر 5 أيام،
// ولا يُقتطع للغرامات أكثر من أجر 5 أيام في الشهر؛ لا يُشدَّد الجزاء إذا مضى على المخالفة السابقة 180 يوماً.
import "server-only";
import type { Prisma, ViolationCategory, ViolationStatus } from "@prisma/client";
import { type CurrentUser, can } from "./auth";
import { db } from "./db";
import { holidaySet } from "./leave";
import { DAY_MS, dateKey, isWeekend } from "./time";

export const violationNumber = (n: number) => `VIO-${String(n).padStart(4, "0")}`;
export const REPLY_WORKING_DAYS = 3;
export const REPEAT_WINDOW_DAYS = 180;
export const REPORT_WINDOW_DAYS = 30;
export const MAX_DAYS_PER_VIOLATION = 5;
export const MAX_DAYS_PER_MONTH = 5;

export const CATEGORY_LABELS: Record<ViolationCategory, string> = { ATTENDANCE: "مواعيد العمل", WORK: "تنظيم العمل", CONDUCT: "سلوك العامل" };
export const VIOLATION_STATUS_LABELS: Record<ViolationStatus, string> = {
  PENDING_REPLY: "بانتظار رد الموظف",
  REPLIED: "بانتظار القرار",
  DECIDED: "صدر الجزاء",
  DISMISSED: "حُفظت دون جزاء",
  CANCELLED: "ملغاة",
};
export const VIOLATION_STATUS_STYLES: Record<ViolationStatus, string> = {
  PENDING_REPLY: "bg-amber-50 text-amber-800 ring-amber-200",
  REPLIED: "bg-sky-50 text-sky-700 ring-sky-200",
  DECIDED: "bg-red-50 text-red-700 ring-red-200",
  DISMISSED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  CANCELLED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};

export type StepKind = "NOTE" | "WARNING" | "DEDUCT_PERCENT" | "DEDUCT_DAYS" | "DEPRIVE" | "SUSPEND_DAYS" | "DISMISS_EOS" | "DISMISS";
export type Step = { kind: StepKind; value?: number };
export const STEP_KINDS: [StepKind, string][] = [
  ["NOTE", "تنبيه شفهي مُسجّل"], ["WARNING", "إنذار كتابي"], ["DEDUCT_PERCENT", "حسم نسبة من الأجر اليومي %"], ["DEDUCT_DAYS", "حسم أجر أيام"],
  ["DEPRIVE", "الحرمان من العلاوة أو الترقية"], ["SUSPEND_DAYS", "إيقاف عن العمل بدون أجر (أيام)"], ["DISMISS_EOS", "فصل مع المكافأة"], ["DISMISS", "فصل دون مكافأة (المادة 80)"],
];
const daysWord = (n: number) => (n === 1 ? "يوم واحد" : n === 2 ? "يومين" : n <= 10 ? `${n} أيام` : `${n} يوماً`);

export function stepText(s: Step) {
  switch (s.kind) {
    case "NOTE": return "تنبيه شفهي مُسجّل";
    case "WARNING": return "إنذار كتابي";
    case "DEDUCT_PERCENT": return `حسم ${s.value ?? 0}% من الأجر اليومي`;
    case "DEDUCT_DAYS": return `حسم أجر ${daysWord(s.value ?? 1)}`;
    case "DEPRIVE": return "الحرمان من العلاوة الدورية أو الترقية";
    case "SUSPEND_DAYS": return `إيقاف عن العمل بدون أجر ${daysWord(s.value ?? 1)}`;
    case "DISMISS_EOS": return "فصل من العمل مع صرف مكافأة نهاية الخدمة";
    case "DISMISS": return "فصل من العمل دون مكافأة (وفق المادة 80)";
  }
}
export const isMonetary = (k: string | null | undefined) => k === "DEDUCT_PERCENT" || k === "DEDUCT_DAYS" || k === "SUSPEND_DAYS";

export function parseSteps(json: unknown): Step[] {
  if (!Array.isArray(json)) return [];
  return json.filter((x): x is Step => !!x && typeof x === "object" && typeof (x as Step).kind === "string").slice(0, 4);
}

// الجزاء المقترح من اللائحة حسب رقم التكرار (الرابعة فما فوق = جزاء المرة الرابعة)
export function suggestedStep(typeSteps: unknown, occurrence: number): Step | null {
  const steps = parseSteps(typeSteps);
  return steps.length ? steps[Math.min(occurrence, steps.length) - 1] : null;
}

// مبلغ الحسم لجزاء معيّن (بحد أقصى أجر 5 أيام للمخالفة الواحدة)
export function deductionFor(step: Step, monthlyWage: number) {
  const daily = monthlyWage / 30;
  const days = step.kind === "DEDUCT_PERCENT" ? (step.value ?? 0) / 100 : step.kind === "DEDUCT_DAYS" || step.kind === "SUSPEND_DAYS" ? step.value ?? 0 : 0;
  const capped = Math.min(days, MAX_DAYS_PER_VIOLATION);
  return { amount: Math.round(capped * daily * 100) / 100, capped: days > MAX_DAYS_PER_VIOLATION };
}

// آخر موعد للرد: بعد 3 أيام عمل (دون الجمعة والسبت والعطلات الرسمية)
export async function replyDeadline(from: Date) {
  const hol = await holidaySet(from, new Date(from.getTime() + 30 * DAY_MS));
  let t = from.getTime(), n = 0;
  while (n < REPLY_WORKING_DAYS) {
    t += DAY_MS;
    const d = new Date(t);
    if (!isWeekend(d) && !hol.has(dateKey(d))) n++;
  }
  return new Date(t);
}

// رقم التكرار: المخالفات من النوع نفسه التي صدر فيها جزاء خلال 180 يوماً قبل هذه المخالفة + 1
export async function occurrenceOf(v: { id: string; employeeId: string; typeId: string; occurredAt: Date }) {
  const prior = await db.violation.count({
    where: {
      id: { not: v.id }, employeeId: v.employeeId, typeId: v.typeId, status: "DECIDED",
      occurredAt: { gte: new Date(v.occurredAt.getTime() - REPEAT_WINDOW_DAYS * DAY_MS), lte: v.occurredAt },
    },
  });
  return Math.min(prior + 1, 4);
}

// صلاحيات: التبليغ للمدير المباشر أو الموارد البشرية (تعديل)، والقرار للموارد البشرية (إدارة كاملة)
export const canDecideViolations = (user: CurrentUser) => can(user, "employees", "MANAGE");
export const canReportAny = (user: CurrentUser) => can(user, "employees", "EDIT");

// مخالفات تنتظر قرار المستخدم (الموارد البشرية): ردّ الموظف أو انتهت المهلة
export function decisionQueueWhere(today: Date): Prisma.ViolationWhereInput {
  return { OR: [{ status: "REPLIED" }, { status: "PENDING_REPLY", replyDeadline: { lt: today } }] };
}
export const mayDecideNow = (v: { status: ViolationStatus; replyDeadline: Date }, today: Date) =>
  v.status === "REPLIED" || (v.status === "PENDING_REPLY" && v.replyDeadline < today);

// ما بقي من حسم جزاء معيّن (يُستثنى المسير الحالي عند إعادة حسابه)
type WithDeductions = { deductionAmount: unknown; deductions: { amount: unknown; payslipId: string }[] };
export function penaltyRemaining(v: WithDeductions, exceptSlips: Set<string> = new Set()) {
  const done = v.deductions.filter((d) => !exceptSlips.has(d.payslipId)).reduce((s, d) => s + Number(d.amount), 0);
  return Math.max(0, Math.round((Number(v.deductionAmount ?? 0) - done) * 100) / 100);
}

export const VIOLATION_INCLUDE = {
  employee: { select: { id: true, fullName: true, jobTitle: true, orgDepartment: true, userId: true, nationalId: true, number: true, manager: { select: { userId: true, fullName: true } } } },
  type: true,
  reportedBy: { select: { name: true } },
  decidedBy: { select: { name: true } },
} satisfies Prisma.ViolationInclude;
