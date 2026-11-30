// السلف على الراتب: الحدود، المستحق، الأقساط، ومن يبت في الطلب
import "server-only";
import type { AdvanceStatus, Prisma, RepaymentKind } from "@prisma/client";
import { type CurrentUser, can } from "./auth";
import { db } from "./db";
import { currentMonthKey } from "./time";

export const advanceNumber = (n: number) => `ADV-${String(n).padStart(4, "0")}`;
export const MAX_INSTALLMENTS = 24;
export const OPEN_ADVANCE: AdvanceStatus[] = ["PENDING_MANAGER", "PENDING_HR", "ACTIVE"];

export const ADVANCE_STATUS_LABELS: Record<AdvanceStatus, string> = {
  PENDING_MANAGER: "بانتظار المدير المباشر",
  PENDING_HR: "بانتظار الموارد البشرية",
  ACTIVE: "جارٍ السداد",
  SETTLED: "مسددة بالكامل",
  REJECTED: "مرفوضة",
  CANCELLED: "ملغاة",
};
export const ADVANCE_STATUS_STYLES: Record<AdvanceStatus, string> = {
  PENDING_MANAGER: "bg-amber-50 text-amber-800 ring-amber-200",
  PENDING_HR: "bg-amber-50 text-amber-800 ring-amber-200",
  ACTIVE: "bg-sky-50 text-sky-700 ring-sky-200",
  SETTLED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REJECTED: "bg-red-50 text-red-700 ring-red-200",
  CANCELLED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};
export const REPAYMENT_LABELS: Record<RepaymentKind, string> = {
  PAYROLL: "قسط من مسير الرواتب",
  CASH: "سداد مباشر (نقداً / تحويل)",
  SETTLEMENT: "خصم من مستحقات نهاية الخدمة",
  OPENING: "مسدد قبل التسجيل في المنصة",
};

const num = (v: { toString(): string } | null | undefined) => (v ? Number(v.toString()) : 0);
export const r2 = (n: number) => Math.round(n * 100) / 100;

// «2026-12» ← «2026-11» + 1
export function addMonths(month: string, k: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + k, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
export const nextMonth = () => addMonths(currentMonthKey(), 1);

type WithRepayments = { amount: unknown; repayments: { amount: unknown; payslipId?: string | null }[] };
export const paidOf = (a: WithRepayments, exceptSlips: Set<string> = new Set()) =>
  r2(a.repayments.filter((p) => !p.payslipId || !exceptSlips.has(p.payslipId)).reduce((s, p) => s + num(p.amount as never), 0));
export const remainingOf = (a: WithRepayments, exceptSlips?: Set<string>) => r2(Math.max(0, num(a.amount as never) - paidOf(a, exceptSlips)));

// قسط شهر معيّن لسلفة جارية (0 قبل أول شهر أو في شهر مؤجل)، ولا يتجاوز المتبقي
export function installmentFor(a: { startMonth: string | null; skipMonths: string[]; installmentAmount: unknown } & WithRepayments, month: string, exceptSlips?: Set<string>) {
  if (!a.startMonth || month < a.startMonth || a.skipMonths.includes(month)) return 0;
  return r2(Math.min(num(a.installmentAmount as never), remainingOf(a, exceptSlips)));
}

// جدول الأقساط المتوقعة القادمة (للعرض فقط)
export function projectedSchedule(a: { startMonth: string | null; skipMonths: string[]; installmentAmount: unknown } & WithRepayments, fromMonth: string) {
  const out: { month: string; amount: number }[] = [];
  let left = remainingOf(a);
  const inst = num(a.installmentAmount as never);
  if (!a.startMonth || inst <= 0) return out;
  let m = fromMonth > a.startMonth ? fromMonth : a.startMonth;
  for (let i = 0; left > 0.004 && i < 60; i++, m = addMonths(m, 1)) {
    if (a.skipMonths.includes(m)) continue;
    const x = r2(Math.min(inst, left));
    out.push({ month: m, amount: x });
    left = r2(left - x);
  }
  return out;
}

// شهر البداية الافتراضي: الشهر القادم (أو الذي بعده إن كان مسيره معتمداً)
export async function defaultStartMonth() {
  const m = nextMonth();
  const run = await db.payrollRun.findFirst({ where: { month: m, status: { not: "DRAFT" } } });
  return run ? addMonths(m, 1) : m;
}

export const splitInstallment = (amount: number, n: number) => r2(Math.ceil((amount / n) * 100) / 100);

// من يعتمد نهائياً: الإدارة الكاملة على الموظفين (ومدير النظام)
export const canApproveAdvance = (user: CurrentUser) => can(user, "employees", "MANAGE");

// هل المستخدم هو المدير المباشر لصاحب السلفة؟
export const isManagerFor = (user: CurrentUser, a: { employee: { manager: { userId: string | null } | null } }) =>
  !!a.employee.manager?.userId && a.employee.manager.userId === user.id;

// السلف التي تنتظر قرار المستخدم
export function advanceQueueWhere(user: CurrentUser): Prisma.SalaryAdvanceWhereInput {
  const notMine: Prisma.SalaryAdvanceWhereInput = user.employeeId ? { employeeId: { not: user.employeeId } } : {};
  const or: Prisma.SalaryAdvanceWhereInput[] = [{ status: "PENDING_MANAGER", employee: { manager: { userId: user.id } } }];
  if (canApproveAdvance(user)) or.push({ status: { in: ["PENDING_HR", "PENDING_MANAGER"] } });
  return { AND: [notMine, { OR: or }] };
}
// مدير النظام يستطيع البت في سلفته (حتى لا تتعطل منشأة بمدير واحد)
export const mayDecideOwn = (user: CurrentUser, employeeId: string) => user.employeeId !== employeeId || user.isAdmin;

// السلفة المفتوحة للموظف (طلب أو جارية)
export const openAdvanceOf = (employeeId: string) =>
  db.salaryAdvance.findFirst({ where: { employeeId, status: { in: OPEN_ADVANCE } }, include: { repayments: true } });

// إجمالي المتبقي على الموظف من السلف الجارية
export async function outstandingFor(employeeId: string) {
  const list = await db.salaryAdvance.findMany({ where: { employeeId, status: "ACTIVE" }, include: { repayments: true } });
  return { list, total: r2(list.reduce((s, a) => s + remainingOf(a), 0)) };
}

// بعد أي سداد أو تراجع: الحالة = مسددة إذا لم يبقَ شيء، وإلا جارية
export async function refreshAdvanceStatus(tx: Prisma.TransactionClient, advanceIds: string[]) {
  for (const id of new Set(advanceIds)) {
    const a = await tx.salaryAdvance.findUnique({ where: { id }, include: { repayments: true } });
    if (!a || !["ACTIVE", "SETTLED"].includes(a.status)) continue;
    const left = remainingOf(a);
    if (left <= 0.004 && a.status === "ACTIVE") await tx.salaryAdvance.update({ where: { id }, data: { status: "SETTLED", settledAt: new Date() } });
    if (left > 0.004 && a.status === "SETTLED") await tx.salaryAdvance.update({ where: { id }, data: { status: "ACTIVE", settledAt: null } });
  }
}

export const ADVANCE_INCLUDE = {
  employee: { select: { id: true, fullName: true, jobTitle: true, userId: true, status: true, photoKey: true, manager: { select: { userId: true, fullName: true } } } },
  repayments: { orderBy: { createdAt: "asc" as const }, include: { createdBy: { select: { name: true } } } },
  requestedBy: { select: { name: true } },
  managerDecidedBy: { select: { name: true } },
  approvedBy: { select: { name: true } },
} satisfies Prisma.SalaryAdvanceInclude;
