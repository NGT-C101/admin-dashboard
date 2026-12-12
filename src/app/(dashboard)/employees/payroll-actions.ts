"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { installmentFor, refreshAdvanceStatus } from "@/lib/advances";
import { MAX_DAYS_PER_MONTH, penaltyRemaining } from "@/lib/discipline";
import { totalWage } from "@/lib/hr";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError, optionalMoney, optionalText } from "@/lib/forms";
import { computeSlip, eligibleWhere, getPayrollSettings, savePayrollSettings, totals } from "@/lib/payroll";
import { getSchedule } from "@/lib/schedule";

const reval = (id?: string) => { revalidatePath("/employees/payroll"); if (id) revalidatePath(`/employees/payroll/${id}`); revalidatePath("/me"); };

async function generate(runId: string, month: string, keepManual: boolean) {
  const [s, schedule, emps, old, advances, penalties, awards] = await Promise.all([
    getPayrollSettings(), getSchedule(),
    db.employee.findMany({ where: eligibleWhere(month) }),
    db.payslip.findMany({ where: { runId } }),
    db.salaryAdvance.findMany({ where: { status: "ACTIVE", startMonth: { lte: month } }, include: { repayments: true } }),
    db.violation.findMany({ where: { status: "DECIDED", deductionAmount: { gt: 0 }, deductFrom: { lte: month } }, include: { deductions: true } }),
    db.incentiveAward.findMany({ where: { month }, select: { employeeId: true, amount: true } }),
  ]);
  const incentiveOf = new Map(awards.map((a) => [a.employeeId, Number(a.amount)]));
  const prev = new Map(old.map((p) => [p.employeeId, p]));
  // أقساط السلف الجارية لهذا الشهر (لا تُحتسب أقساط هذا المسير نفسه كمسددة)
  const thisRun = new Set(old.map((p) => p.id));
  const advanceDue = new Map<string, number>();
  for (const a of advances) advanceDue.set(a.employeeId, (advanceDue.get(a.employeeId) ?? 0) + installmentFor(a, month, thisRun));
  // جزاءات الحسم: المتبقي منها، بحد أقصى أجر 5 أيام في الشهر (والباقي يُرحَّل للشهر التالي)
  const penaltyDue = new Map<string, number>();
  for (const v of penalties) penaltyDue.set(v.employeeId, (penaltyDue.get(v.employeeId) ?? 0) + penaltyRemaining(v, thisRun));
  await db.$transaction(async (tx) => {
    await tx.payslip.deleteMany({ where: { runId, employeeId: { notIn: emps.map((e) => e.id) } } });
    for (const e of emps) {
      const auto = await computeSlip(e, month, s, schedule);
      const p = keepManual ? prev.get(e.id) : undefined;
      // العمل الإضافي من الطلبات المعتمدة يُحدَّث تلقائياً، وإلا يبقى المبلغ اليدوي السابق
      const manual = { overtime: auto.overtimeMinutes > 0 ? auto.overtime : p?.overtime ?? 0, bonus: p?.bonus ?? 0, otherDeduction: p?.otherDeduction ?? 0, otherDeductionNote: p?.otherDeductionNote ?? null, note: p?.note ?? null };
      const advanceDeduction = Math.round((advanceDue.get(e.id) ?? 0) * 100) / 100;
      const penaltyCap = Math.round((totalWage(e) / 30) * MAX_DAYS_PER_MONTH * 100) / 100;
      const penaltyDeduction = Math.min(Math.round((penaltyDue.get(e.id) ?? 0) * 100) / 100, penaltyCap);
      const incentive = incentiveOf.get(e.id) ?? 0; // الحوافز المعتمدة للشهر (صفحة «حوافز الموظفين»)
      const data = { ...auto, ...manual, incentive, advanceDeduction, penaltyDeduction, ...totals({ ...auto, ...manual, incentive, advanceDeduction, penaltyDeduction }) };
      await tx.payslip.upsert({ where: { runId_employeeId: { runId, employeeId: e.id } }, update: data, create: { runId, employeeId: e.id, ...data } });
    }
  }, { timeout: 60000 });
}

export async function createRun(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireSection("employees", "MANAGE");
  const month = String(formData.get("month") ?? "");
  if (!/^\d{4}-\d{2}$/.test(month)) return { error: "يرجى اختيار الشهر" };
  if (await db.payrollRun.findUnique({ where: { month } })) return { error: "يوجد مسير رواتب لهذا الشهر مسبقاً" };
  const run = await db.payrollRun.create({ data: { month, createdById: user.id } });
  await generate(run.id, month, false);
  redirect(`/employees/payroll/${run.id}`);
}

// إعادة الحساب (بعد تعديل حضور أو راتب) مع الاحتفاظ بالإضافي والمكافآت والخصومات اليدوية
export async function recalcRun(formData: FormData) {
  await requireSection("employees", "MANAGE");
  const run = await db.payrollRun.findUnique({ where: { id: String(formData.get("id")) } });
  if (!run || run.status !== "DRAFT") return;
  await generate(run.id, run.month, true);
  reval(run.id);
}

const slipSchema = z.object({
  id: z.string(),
  overtime: optionalMoney, bonus: optionalMoney, otherDeduction: optionalMoney,
  otherDeductionNote: optionalText, note: optionalText,
});

export async function updateSlip(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSection("employees", "MANAGE");
  const p = slipSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: firstError(p.error) };
  const slip = await db.payslip.findUnique({ where: { id: p.data.id }, include: { run: true } });
  if (!slip || slip.run.status !== "DRAFT") return { error: "المسير معتمد ولا يمكن تعديله" };
  const manual = { overtime: p.data.overtime ?? "0", bonus: p.data.bonus ?? "0", otherDeduction: p.data.otherDeduction ?? "0", otherDeductionNote: p.data.otherDeductionNote, note: p.data.note };
  await db.payslip.update({ where: { id: slip.id }, data: { ...manual, ...totals({ ...slip, ...manual }) } });
  reval(slip.runId);
  return { success: "تم الحفظ" };
}

export async function setRunStatus(formData: FormData) {
  const user = await requireSection("employees", "MANAGE");
  const run = await db.payrollRun.findUnique({ where: { id: String(formData.get("id")) } });
  const to = String(formData.get("status"));
  if (!run) return;
  const allowed: Record<string, string[]> = { DRAFT: ["APPROVED"], APPROVED: ["PAID", "DRAFT"], PAID: [] };
  if (!allowed[run.status].includes(to)) return;
  await db.$transaction(async (tx) => {
    await tx.payrollRun.update({
      where: { id: run.id },
      data: to === "APPROVED" ? { status: "APPROVED", approvedById: user.id, approvedAt: new Date() }
        : to === "PAID" ? { status: "PAID", paidAt: new Date() } : { status: "DRAFT", approvedById: null, approvedAt: null },
    });
    // اعتماد المسير = تسجيل أقساط السلف المخصومة؛ إرجاعه لمسودة = إلغاؤها
    if (to === "APPROVED") {
      await recordAdvanceInstallments(tx, run.id, run.month, user.id);
      await recordPenaltyDeductions(tx, run.id, run.month);
    }
    if (to === "DRAFT") {
      const reps = await tx.advanceRepayment.findMany({ where: { payslip: { runId: run.id } }, select: { advanceId: true } });
      await tx.advanceRepayment.deleteMany({ where: { payslip: { runId: run.id } } });
      await refreshAdvanceStatus(tx, reps.map((r) => r.advanceId));
      await tx.violationDeduction.deleteMany({ where: { payslip: { runId: run.id } } });
    }
  });
  reval(run.id);
}

async function recordAdvanceInstallments(tx: Prisma.TransactionClient, runId: string, month: string, userId: string) {
  const slips = await tx.payslip.findMany({ where: { runId, advanceDeduction: { gt: 0 } }, select: { id: true, employeeId: true, advanceDeduction: true } });
  const touched: string[] = [];
  for (const slip of slips) {
    let left = Number(slip.advanceDeduction);
    const advances = await tx.salaryAdvance.findMany({ where: { employeeId: slip.employeeId, status: "ACTIVE" }, include: { repayments: true }, orderBy: { approvedAt: "asc" } });
    for (const a of advances) {
      const due = Math.min(left, installmentFor(a, month));
      if (due <= 0) continue;
      await tx.advanceRepayment.create({ data: { advanceId: a.id, amount: due, kind: "PAYROLL", month, payslipId: slip.id, createdById: userId } });
      touched.push(a.id);
      left = Math.round((left - due) * 100) / 100;
      if (left <= 0) break;
    }
  }
  await refreshAdvanceStatus(tx, touched);
}

// اعتماد المسير: توزيع خصم الجزاءات على المخالفات (الأقدم أولاً)
async function recordPenaltyDeductions(tx: Prisma.TransactionClient, runId: string, month: string) {
  const slips = await tx.payslip.findMany({ where: { runId, penaltyDeduction: { gt: 0 } }, select: { id: true, employeeId: true, penaltyDeduction: true } });
  for (const slip of slips) {
    let left = Number(slip.penaltyDeduction);
    const vs = await tx.violation.findMany({ where: { employeeId: slip.employeeId, status: "DECIDED", deductionAmount: { gt: 0 }, deductFrom: { lte: month } }, include: { deductions: true }, orderBy: { decidedAt: "asc" } });
    for (const v of vs) {
      const due = Math.min(left, penaltyRemaining(v));
      if (due <= 0) continue;
      await tx.violationDeduction.create({ data: { violationId: v.id, payslipId: slip.id, month, amount: due } });
      left = Math.round((left - due) * 100) / 100;
      if (left <= 0) break;
    }
  }
}

export async function deleteRun(formData: FormData) {
  await requireSection("employees", "MANAGE");
  const run = await db.payrollRun.findUnique({ where: { id: String(formData.get("id")) } });
  if (!run || run.status !== "DRAFT") return;
  await db.payrollRun.delete({ where: { id: run.id } });
  reval();
  redirect("/employees/payroll");
}

const settingsSchema = z.object({
  gosiSaudiRate: z.coerce.number().min(0).max(30), gosiNonSaudiRate: z.coerce.number().min(0).max(30), gosiCap: z.coerce.number().min(0),
  deductAbsence: z.string().optional().transform((v) => v === "on"), deductLate: z.string().optional().transform((v) => v === "on"),
  payOvertime: z.string().optional().transform((v) => v === "on"),
});
export async function updatePayrollSettings(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSection("employees", "MANAGE");
  const p = settingsSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: "يرجى إدخال نسب صحيحة" };
  await savePayrollSettings(p.data);
  reval();
  return { success: "تم حفظ الإعدادات — أعد حساب المسيرات المسودة لتطبيقها" };
}
