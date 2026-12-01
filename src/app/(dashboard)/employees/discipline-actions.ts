"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSection, requireUser } from "@/lib/auth";
import { recordSignature } from "@/lib/signature";
import { db } from "@/lib/db";
import {
  REPORT_WINDOW_DAYS, type Step, type StepKind, STEP_KINDS, VIOLATION_INCLUDE, canReportAny, deductionFor, isMonetary,
  mayDecideNow, occurrenceOf, replyDeadline, stepText, violationNumber,
} from "@/lib/discipline";
import { formatSAR } from "@/lib/format";
import { type FormState, firstError } from "@/lib/forms";
import { totalWage } from "@/lib/hr";
import { notify, sectionUsers } from "@/lib/notifications";
import { DAY_MS, currentMonthKey, parseDateKey, riyadhToday } from "@/lib/time";

const link = (id: string) => `/employees/discipline/${id}`;
function reval(id?: string) {
  revalidatePath("/employees/discipline");
  if (id) revalidatePath(link(id));
  revalidatePath("/me");
}
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "يرجى إدخال التاريخ").transform((v) => parseDateKey(v));
const nextMonthKey = () => {
  const [y, m] = currentMonthKey().split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

// ===== تبليغ عن مخالفة (المدير المباشر أو الموارد البشرية) =====
const reportSchema = z.object({
  employeeId: z.string().min(1, "يرجى اختيار الموظف"),
  typeId: z.string().min(1, "يرجى اختيار المخالفة"),
  occurredAt: day,
  discoveredAt: day,
  description: z.string().trim().min(10, "يرجى وصف المخالفة بوضوح (10 أحرف على الأقل)").max(2000),
});

export async function reportViolation(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const p = reportSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const d = p.data;
  const e = await db.employee.findUnique({ where: { id: d.employeeId }, select: { id: true, fullName: true, userId: true, status: true, manager: { select: { userId: true } } } });
  if (!e || e.status === "TERMINATED") return { error: "الموظف غير موجود أو منتهية خدمته" };
  const isManager = !!e.manager?.userId && e.manager.userId === user.id;
  if (!canReportAny(user) && !isManager) return { error: "التبليغ للمدير المباشر للموظف أو الموارد البشرية" };
  if (e.id === user.employeeId) return { error: "لا يمكنك التبليغ عن نفسك" };
  const today = riyadhToday();
  if (d.occurredAt > today || d.discoveredAt > today) return { error: "لا يمكن أن يكون التاريخ في المستقبل" };
  if (d.discoveredAt < d.occurredAt) return { error: "تاريخ اكتشاف المخالفة لا يسبق تاريخ وقوعها" };
  if (today.getTime() - d.discoveredAt.getTime() > REPORT_WINDOW_DAYS * DAY_MS) {
    return { error: `لا يجوز اتهام الموظف بمخالفة مضى على اكتشافها أكثر من ${REPORT_WINDOW_DAYS} يوماً` };
  }
  const type = await db.violationType.findUnique({ where: { id: d.typeId } });
  if (!type || !type.active) return { error: "المخالفة غير موجودة في اللائحة" };

  const v = await db.violation.create({
    data: { ...d, reportedById: user.id, replyDeadline: await replyDeadline(today) },
  });
  const n = violationNumber(v.number);
  await notify({
    to: [e.userId], actorId: user.id, kind: "HR", href: link(v.id),
    title: `مطلوب ردك على مخالفة ${n}: ${type.name}`, body: "يمكنك كتابة إفادتك خلال 3 أيام عمل قبل اتخاذ أي قرار.",
  });
  await notify({ to: (await sectionUsers("employees", "MANAGE")).filter((id) => id !== e.userId), actorId: user.id, kind: "HR", href: link(v.id), title: `مخالفة جديدة ${n} على ${e.fullName}: ${type.name}` });
  reval();
  redirect(link(v.id));
}

// ===== رد الموظف (إفادته) =====
export async function replyViolation(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const v = await db.violation.findUnique({ where: { id: String(fd.get("id")) }, include: VIOLATION_INCLUDE });
  if (!v || v.status !== "PENDING_REPLY") return { error: "لم يعد الرد متاحاً" };
  if (v.employeeId !== user.employeeId) return { error: "الرد لصاحب المخالفة فقط" };
  const reply = String(fd.get("reply") ?? "").trim();
  if (reply.length < 5) return { error: "يرجى كتابة إفادتك" };
  const s = await recordSignature(user, fd, {
    kind: "VIOLATION_REPLY", refId: v.id, title: `إفادة على المخالفة ${violationNumber(v.number)} — ${v.type.name}`,
    statement: `إفادتي أنا ${v.employee.fullName} على المخالفة ${violationNumber(v.number)} («${v.type.name}»):\n${reply.slice(0, 4000)}`,
  });
  if ("error" in s) return { error: s.error };
  await db.violation.update({ where: { id: v.id }, data: { reply: reply.slice(0, 4000), repliedAt: new Date(), status: "REPLIED" } });
  await notify({ to: await sectionUsers("employees", "MANAGE"), actorId: user.id, kind: "HR", href: link(v.id), title: `ردّ ${v.employee.fullName} على المخالفة ${violationNumber(v.number)} — بانتظار القرار` });
  reval(v.id);
  return { success: "تم إرسال ردك ✅" };
}

// رد ورقي (للموظف بلا حساب أو إن سلّم إفادته مكتوبة)
export async function recordPaperReply(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("employees", "EDIT");
  const v = await db.violation.findUnique({ where: { id: String(fd.get("id")) } });
  if (!v || v.status !== "PENDING_REPLY") return { error: "لم يعد الرد متاحاً" };
  const reply = String(fd.get("reply") ?? "").trim();
  if (reply.length < 5) return { error: "يرجى كتابة ملخص إفادة الموظف" };
  await db.violation.update({ where: { id: v.id }, data: { reply: reply.slice(0, 4000), repliedAt: new Date(), replyPaper: true, status: "REPLIED" } });
  reval(v.id);
  return { success: "تم تسجيل الإفادة الورقية" };
}

// ===== قرار الموارد البشرية =====
const decideSchema = z.object({
  id: z.string(),
  decision: z.enum(["penalty", "dismiss"]),
  kind: z.string().optional(),
  value: z.string().optional(),
  note: z.string().trim().max(1000).optional(),
});

export async function decideViolation(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("employees", "MANAGE");
  const p = decideSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const v = await db.violation.findUnique({
    where: { id: p.data.id },
    include: { ...VIOLATION_INCLUDE, employee: { select: { ...VIOLATION_INCLUDE.employee.select, basicSalary: true, housingAllowance: true, transportAllowance: true, otherAllowances: true } } },
  });
  if (!v) return { error: "المخالفة غير موجودة" };
  const today = riyadhToday();
  if (!mayDecideNow(v, today)) return { error: "لا يصدر القرار قبل رد الموظف أو انتهاء مهلة الرد" };
  if (v.employeeId === user.employeeId && !user.isAdmin) return { error: "لا يمكنك البت في مخالفة عليك" };
  const n = violationNumber(v.number);
  const note = p.data.note || null;

  if (p.data.decision === "dismiss") {
    if (!note) return { error: "يرجى كتابة سبب حفظ المخالفة" };
    await db.violation.update({ where: { id: v.id }, data: { status: "DISMISSED", decidedById: user.id, decidedAt: new Date(), decisionNote: note } });
    await notify({ to: [v.employee.userId], actorId: user.id, kind: "HR", href: link(v.id), title: `حُفظت المخالفة ${n} دون جزاء` });
    reval(v.id);
    return { success: "تم حفظ المخالفة دون جزاء" };
  }

  const kind = (p.data.kind ?? "") as StepKind;
  if (!STEP_KINDS.some(([k]) => k === kind)) return { error: "يرجى اختيار الجزاء" };
  const value = p.data.value ? Number(p.data.value) : undefined;
  if ((kind === "DEDUCT_PERCENT" || kind === "DEDUCT_DAYS" || kind === "SUSPEND_DAYS") && !(value && value > 0)) return { error: "يرجى إدخال قيمة الجزاء" };
  const step: Step = { kind, value };
  const occurrence = await occurrenceOf(v);
  const wage = totalWage(v.employee);
  if (isMonetary(kind) && wage <= 0) return { error: "لا يوجد راتب مسجّل للموظف لحساب الحسم — أدخله من ملفه أولاً" };
  const { amount, capped } = isMonetary(kind) ? deductionFor(step, wage) : { amount: 0, capped: false };
  const text = stepText(step) + (capped ? " (خُفّض إلى أجر 5 أيام وهو الحد الأقصى للمخالفة الواحدة)" : "");
  await db.violation.update({
    where: { id: v.id },
    data: {
      status: "DECIDED", occurrence, penaltyKind: kind, penaltyValue: value ?? null, penaltyText: text,
      deductionAmount: amount > 0 ? amount : null, deductFrom: amount > 0 ? nextMonthKey() : null,
      decidedById: user.id, decidedAt: new Date(), decisionNote: note,
    },
  });
  await notify({
    to: [v.employee.userId], actorId: user.id, kind: "HR", href: link(v.id),
    title: `صدر قرار جزاء في المخالفة ${n}: ${stepText(step)}`, body: amount > 0 ? `يُخصم ${formatSAR(amount)} من الراتب ابتداءً من الشهر القادم` : null,
  });
  reval(v.id);
  revalidatePath(`/employees/profiles/${v.employeeId}`);
  return { success: amount > 0 ? `صدر الجزاء — يُخصم ${formatSAR(amount)} تلقائياً من مسير الشهر القادم` : "صدر الجزاء" };
}

export async function cancelViolation(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("employees", "MANAGE");
  const v = await db.violation.findUnique({ where: { id: String(fd.get("id")) }, include: { deductions: true, employee: { select: { userId: true } } } });
  if (!v || v.status === "CANCELLED") return { error: "المخالفة غير متاحة" };
  if (v.deductions.length) return { error: "خُصم جزء من هذا الجزاء في مسير معتمد؛ أرجع المسير لمسودة أولاً" };
  const note = String(fd.get("note") ?? "").trim();
  if (!note) return { error: "يرجى كتابة سبب الإلغاء" };
  await db.violation.update({ where: { id: v.id }, data: { status: "CANCELLED", decisionNote: note, decidedById: user.id, decidedAt: new Date() } });
  await notify({ to: [v.employee.userId], actorId: user.id, kind: "HR", href: link(v.id), title: `أُلغيت المخالفة ${violationNumber(v.number)}` });
  reval(v.id);
  return { success: "تم إلغاء المخالفة" };
}

// ===== تعديل لائحة الجزاءات =====
const typeSchema = z.object({
  id: z.string().optional(),
  category: z.enum(["ATTENDANCE", "WORK", "CONDUCT"]),
  name: z.string().trim().min(5, "يرجى كتابة المخالفة").max(300),
  order: z.coerce.number().int().min(0).default(0),
  active: z.string().optional().transform((v) => v !== "off"),
});

export async function saveViolationType(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("employees", "MANAGE");
  const p = typeSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const steps: Step[] = [];
  for (let i = 1; i <= 4; i++) {
    const kind = String(fd.get(`k${i}`) ?? "") as StepKind;
    if (!kind) continue;
    if (!STEP_KINDS.some(([k]) => k === kind)) return { error: "جزاء غير صحيح" };
    const raw = String(fd.get(`v${i}`) ?? "").trim();
    const value = raw ? Number(raw) : undefined;
    if ((kind === "DEDUCT_PERCENT" || kind === "DEDUCT_DAYS" || kind === "SUSPEND_DAYS") && !(value && value > 0)) return { error: `يرجى إدخال قيمة جزاء المرة ${i}` };
    steps.push({ kind, ...(value ? { value } : {}) });
  }
  if (!steps.length) return { error: "يرجى تحديد جزاء المرة الأولى على الأقل" };
  const { id, ...data } = p.data;
  if (id) await db.violationType.update({ where: { id }, data: { ...data, steps } });
  else await db.violationType.create({ data: { ...data, steps } });
  revalidatePath("/employees/discipline");
  return { success: "تم الحفظ" };
}

