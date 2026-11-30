"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  ADVANCE_INCLUDE, MAX_INSTALLMENTS, OPEN_ADVANCE, advanceNumber, canApproveAdvance, isManagerFor, mayDecideOwn, r2, refreshAdvanceStatus, remainingOf, splitInstallment,
} from "@/lib/advances";
import { can, requireSection, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatSAR } from "@/lib/format";
import { type FormState, firstError } from "@/lib/forms";
import { totalWage } from "@/lib/hr";
import { notify, sectionUsers } from "@/lib/notifications";
import { currentMonthKey } from "@/lib/time";

const money = z.string().trim().transform((v) => Number(v.replace(/[,٬\s]/g, ""))).pipe(z.number({ message: "يرجى إدخال مبلغ صحيح" }).positive("يرجى إدخال مبلغ صحيح").max(10_000_000));
const count = z.coerce.number({ message: "يرجى إدخال عدد الأقساط" }).int().min(1, `عدد الأقساط من 1 إلى ${MAX_INSTALLMENTS}`).max(MAX_INSTALLMENTS, `عدد الأقساط من 1 إلى ${MAX_INSTALLMENTS}`);
const month = z.string().regex(/^\d{4}-\d{2}$/, "يرجى اختيار شهر بداية الخصم");

function reval(id?: string) {
  revalidatePath("/employees/advances");
  if (id) revalidatePath(`/employees/advances/${id}`);
  revalidatePath("/me");
}
const link = (id: string) => `/employees/advances/${id}`;
const load = (id: string) => db.salaryAdvance.findUnique({ where: { id }, include: ADVANCE_INCLUDE });

// ===== طلب سلفة (الموظف من «خدماتي»، أو الموارد البشرية نيابةً عنه) =====
const requestSchema = z.object({ amount: money, installments: count, reason: z.string().trim().max(500).optional() });

export async function requestAdvance(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const onBehalf = String(fd.get("employeeId") ?? "");
  if (onBehalf && onBehalf !== user.employeeId && !can(user, "employees", "MANAGE")) return { error: "ليست لديك صلاحية تقديم طلب نيابةً عن موظف" };
  const employeeId = onBehalf || user.employeeId;
  if (!employeeId) return { error: "لا يوجد ملف موظف مرتبط بحسابك" };
  const p = requestSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const e = await db.employee.findUnique({
    where: { id: employeeId },
    select: { id: true, fullName: true, status: true, userId: true, basicSalary: true, housingAllowance: true, transportAllowance: true, otherAllowances: true, manager: { select: { userId: true } } },
  });
  if (!e || e.status === "TERMINATED") return { error: "الطلب متاح للموظفين على رأس العمل" };
  if (await db.salaryAdvance.count({ where: { employeeId, status: { in: OPEN_ADVANCE } } })) {
    return { error: "لا يمكن طلب سلفة جديدة قبل سداد السلفة الحالية أو البت في الطلب السابق" };
  }
  const wage = totalWage(e);
  if (wage > 0 && p.data.amount > wage) return { error: `الحد الأقصى للسلفة إجمالي راتب شهر واحد (${formatSAR(wage)})` };

  const mgr = e.manager?.userId && e.manager.userId !== e.userId ? e.manager.userId : null;
  const a = await db.salaryAdvance.create({
    data: {
      employeeId, requestedById: user.id, requestedAmount: p.data.amount, amount: p.data.amount, installments: p.data.installments,
      reason: p.data.reason || null, status: mgr && mgr !== user.id ? "PENDING_MANAGER" : "PENDING_HR",
    },
  });
  const title = `طلب سلفة ${advanceNumber(a.number)} من ${e.fullName}: ${formatSAR(p.data.amount)} على ${p.data.installments} قسط`;
  if (a.status === "PENDING_MANAGER") await notify({ to: [mgr], actorId: user.id, kind: "HR", title, body: p.data.reason, href: link(a.id) });
  else await notify({ to: await sectionUsers("employees", "MANAGE"), actorId: user.id, kind: "HR", title, body: p.data.reason, href: link(a.id) });
  reval();
  return { success: `تم إرسال طلب السلفة ${advanceNumber(a.number)}${a.status === "PENDING_MANAGER" ? " إلى مديرك المباشر" : " إلى الموارد البشرية"}` };
}

export async function cancelAdvance(fd: FormData) {
  const user = await requireUser();
  const a = await load(String(fd.get("id")));
  if (!a || !["PENDING_MANAGER", "PENDING_HR"].includes(a.status)) return;
  const own = a.requestedById === user.id || a.employeeId === user.employeeId;
  if (!own && !canApproveAdvance(user)) return;
  await db.salaryAdvance.update({ where: { id: a.id }, data: { status: "CANCELLED" } });
  reval(a.id);
}

// ===== قرار المدير المباشر =====
export async function managerDecision(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const a = await load(String(fd.get("id")));
  if (!a || a.status !== "PENDING_MANAGER") return { error: "الطلب غير متاح" };
  if (!isManagerFor(user, a) || !mayDecideOwn(user, a.employeeId)) return { error: "القرار للمدير المباشر للموظف" };
  const ok = fd.get("decision") === "approve";
  const note = String(fd.get("note") ?? "").trim();
  if (!ok && !note) return { error: "يرجى كتابة سبب الرفض" };
  await db.salaryAdvance.update({
    where: { id: a.id },
    data: ok ? { status: "PENDING_HR", managerDecidedById: user.id, managerDecidedAt: new Date() }
      : { status: "REJECTED", managerDecidedById: user.id, managerDecidedAt: new Date(), rejectReason: note },
  });
  const n = advanceNumber(a.number);
  if (ok) await notify({ to: await sectionUsers("employees", "MANAGE"), actorId: user.id, kind: "HR", href: link(a.id), title: `سلفة ${n} لـ ${a.employee.fullName}: وافق المدير المباشر — بانتظار اعتمادكم` });
  else await notify({ to: [a.employee.userId, a.requestedById], actorId: user.id, kind: "HR", href: "/me", title: `رُفض طلب السلفة ${n}`, body: note });
  reval(a.id);
  return { success: ok ? "تمت الموافقة وأُحيل الطلب إلى الموارد البشرية" : "تم رفض الطلب" };
}

// ===== اعتماد الموارد البشرية (المبلغ، الأقساط، شهر البداية) =====
const approveSchema = z.object({ amount: money, installments: count, startMonth: month, exceptionNote: z.string().trim().max(300).optional() });

export async function hrDecision(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("employees", "MANAGE");
  const a = await db.salaryAdvance.findUnique({
    where: { id: String(fd.get("id")) },
    include: { ...ADVANCE_INCLUDE, employee: { select: { ...ADVANCE_INCLUDE.employee.select, basicSalary: true, housingAllowance: true, transportAllowance: true, otherAllowances: true } } },
  });
  if (!a || !["PENDING_HR", "PENDING_MANAGER"].includes(a.status)) return { error: "الطلب غير متاح" };
  if (!mayDecideOwn(user, a.employeeId)) return { error: "لا يمكنك اعتماد سلفتك بنفسك" };
  const n = advanceNumber(a.number);
  if (fd.get("decision") === "reject") {
    const note = String(fd.get("note") ?? "").trim();
    if (!note) return { error: "يرجى كتابة سبب الرفض" };
    await db.salaryAdvance.update({ where: { id: a.id }, data: { status: "REJECTED", rejectReason: note, approvedById: user.id, approvedAt: new Date() } });
    await notify({ to: [a.employee.userId, a.requestedById], actorId: user.id, kind: "HR", href: "/me", title: `رُفض طلب السلفة ${n}`, body: note });
    reval(a.id);
    return { success: "تم رفض الطلب" };
  }
  const p = approveSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  if (p.data.startMonth < currentMonthKey()) return { error: "لا يمكن أن يبدأ الخصم في شهر مضى" };
  const approvedRun = await db.payrollRun.findFirst({ where: { month: p.data.startMonth, status: { not: "DRAFT" } } });
  if (approvedRun) return { error: "مسير رواتب هذا الشهر معتمد؛ اختر الشهر التالي لبداية الخصم" };
  const wage = totalWage(a.employee);
  if (wage > 0 && p.data.amount > wage && !p.data.exceptionNote) return { error: `المبلغ يتجاوز راتب شهر (${formatSAR(wage)}) — اكتب سبب الاستثناء` };
  const inst = splitInstallment(p.data.amount, p.data.installments);
  await db.salaryAdvance.update({
    where: { id: a.id },
    data: {
      status: "ACTIVE", amount: p.data.amount, installments: p.data.installments, installmentAmount: inst, startMonth: p.data.startMonth,
      exceptionNote: p.data.exceptionNote || null, approvedById: user.id, approvedAt: new Date(),
    },
  });
  await notify({
    to: [a.employee.userId, a.requestedById], actorId: user.id, kind: "HR", href: "/me",
    title: `اعتُمدت السلفة ${n}: ${formatSAR(p.data.amount)}`, body: `${p.data.installments} قسط × ${formatSAR(inst)} — يبدأ الخصم من راتب ${p.data.startMonth}`,
  });
  reval(a.id);
  return { success: "تم اعتماد السلفة وستُخصم الأقساط تلقائياً من مسير الرواتب" };
}

// ===== تسجيل سلفة مباشرة (سلف قائمة قبل المنصة أو مصروفة فعلاً) =====
const recordSchema = z.object({
  employeeId: z.string().min(1, "يرجى اختيار الموظف"), amount: money, installments: count, startMonth: month,
  paidBefore: z.string().optional().transform((v) => (v ? Number(v.replace(/[,٬\s]/g, "")) : 0)).pipe(z.number().min(0, "المبلغ المسدد غير صحيح")),
  reason: z.string().trim().max(500).optional(),
});

export async function recordAdvance(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("employees", "MANAGE");
  const p = recordSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const d = p.data;
  if (d.paidBefore >= d.amount) return { error: "المبلغ المسدد سابقاً يجب أن يكون أقل من مبلغ السلفة" };
  if (!mayDecideOwn(user, d.employeeId)) return { error: "لا يمكنك تسجيل سلفة لنفسك" };
  const e = await db.employee.findUnique({ where: { id: d.employeeId }, select: { id: true, fullName: true, userId: true, status: true } });
  if (!e || e.status === "TERMINATED") return { error: "الموظف غير موجود أو منتهية خدمته" };
  if (await db.salaryAdvance.count({ where: { employeeId: e.id, status: { in: OPEN_ADVANCE } } })) return { error: "لدى الموظف سلفة مفتوحة بالفعل" };
  if (await db.payrollRun.findFirst({ where: { month: d.startMonth, status: { not: "DRAFT" } } })) return { error: "مسير رواتب هذا الشهر معتمد؛ اختر الشهر التالي" };
  const left = r2(d.amount - d.paidBefore);
  const a = await db.salaryAdvance.create({
    data: {
      employeeId: e.id, requestedById: user.id, requestedAmount: d.amount, amount: d.amount, installments: d.installments,
      installmentAmount: splitInstallment(left, d.installments), startMonth: d.startMonth, reason: d.reason || null,
      status: "ACTIVE", approvedById: user.id, approvedAt: new Date(),
      ...(d.paidBefore > 0 && { repayments: { create: { amount: d.paidBefore, kind: "OPENING", note: "مسدد قبل التسجيل في المنصة", createdById: user.id } } }),
    },
  });
  await notify({ to: [e.userId], actorId: user.id, kind: "HR", href: "/me", title: `سُجّلت عليك سلفة ${advanceNumber(a.number)}: المتبقي ${formatSAR(left)}`, body: `تُخصم على ${d.installments} قسط من راتب ${d.startMonth}` });
  reval(a.id);
  return { success: `تم تسجيل السلفة ${advanceNumber(a.number)}` };
}

// ===== إجراءات على السلفة الجارية (الموارد البشرية) =====
async function activeFor(fd: FormData) {
  const user = await requireSection("employees", "MANAGE");
  const a = await load(String(fd.get("id")));
  if (!a || a.status !== "ACTIVE") return { user, a: null };
  return { user, a };
}

// تأجيل قسط شهر (أو إلغاء التأجيل)
export async function toggleSkipMonth(_prev: FormState, fd: FormData): Promise<FormState> {
  const { a } = await activeFor(fd);
  if (!a) return { error: "السلفة غير جارية" };
  const m = String(fd.get("month") ?? "");
  if (!/^\d{4}-\d{2}$/.test(m) || m < currentMonthKey()) return { error: "اختر شهراً حالياً أو قادماً" };
  if (await db.payrollRun.findFirst({ where: { month: m, status: { not: "DRAFT" } } })) return { error: "مسير رواتب هذا الشهر معتمد" };
  const skip = a.skipMonths.includes(m) ? a.skipMonths.filter((x) => x !== m) : [...a.skipMonths, m].sort();
  await db.salaryAdvance.update({ where: { id: a.id }, data: { skipMonths: skip } });
  reval(a.id);
  return { success: a.skipMonths.includes(m) ? "تم إلغاء التأجيل" : "تم تأجيل قسط هذا الشهر — أعد حساب المسير إن كان مسودة" };
}

// إعادة جدولة المتبقي على عدد أقساط جديد
export async function rescheduleAdvance(_prev: FormState, fd: FormData): Promise<FormState> {
  const { a } = await activeFor(fd);
  if (!a) return { error: "السلفة غير جارية" };
  const p = z.object({ installments: count }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const left = remainingOf(a);
  await db.salaryAdvance.update({ where: { id: a.id }, data: { installmentAmount: splitInstallment(left, p.data.installments) } });
  reval(a.id);
  return { success: `القسط الجديد ${formatSAR(splitInstallment(left, p.data.installments))} شهرياً` };
}

// سداد مباشر، أو تسوية من مستحقات نهاية الخدمة
export async function recordRepayment(_prev: FormState, fd: FormData): Promise<FormState> {
  const { user, a } = await activeFor(fd);
  if (!a) return { error: "السلفة غير جارية" };
  const kind = fd.get("kind") === "SETTLEMENT" ? "SETTLEMENT" : "CASH";
  const left = remainingOf(a);
  const amount = kind === "SETTLEMENT" ? left : Number(String(fd.get("amount") ?? "").replace(/[,٬\s]/g, ""));
  if (!(amount > 0) || amount > left + 0.004) return { error: `المبلغ يجب أن يكون بين 0 و${formatSAR(left)}` };
  if (kind === "SETTLEMENT" && a.employee.status !== "TERMINATED") return { error: "التسوية من المستحقات بعد تسجيل انتهاء الخدمة فقط" };
  const note = String(fd.get("note") ?? "").trim() || null;
  await db.$transaction(async (tx) => {
    await tx.advanceRepayment.create({ data: { advanceId: a.id, amount: r2(amount), kind, note, createdById: user.id } });
    await refreshAdvanceStatus(tx, [a.id]);
  });
  reval(a.id);
  revalidatePath(`/employees/profiles/${a.employeeId}`);
  return { success: kind === "SETTLEMENT" ? "تمت تسوية المتبقي من مستحقات نهاية الخدمة" : "تم تسجيل السداد" };
}

// إلغاء سلفة معتمدة لم يُسدد منها شيء (مثلاً لم تُصرف)
export async function cancelActiveAdvance(fd: FormData) {
  const { a } = await activeFor(fd);
  if (!a || a.repayments.length) return;
  await db.salaryAdvance.update({ where: { id: a.id }, data: { status: "CANCELLED" } });
  reval(a.id);
}

