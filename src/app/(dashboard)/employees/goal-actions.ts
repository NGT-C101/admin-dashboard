"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { recordSignature } from "@/lib/signature";
import { db } from "@/lib/db";
import { type FormState, firstError } from "@/lib/forms";
import { canSetGoals } from "@/lib/goals";
import { monthLabel } from "@/lib/time";
import { notify } from "@/lib/notifications";

const page = (employeeId: string, month: string) => `/employees/goals/${employeeId}?month=${month}`;
function reval(employeeId: string, month: string) {
  revalidatePath("/employees/goals");
  revalidatePath(`/employees/goals/${employeeId}`);
  revalidatePath("/me");
  void month;
}
const monthRe = /^\d{4}-\d{2}$/;

async function loadEmployee(id: string) {
  return db.employee.findUnique({ where: { id }, select: { id: true, fullName: true, userId: true, status: true, manager: { select: { userId: true } } } });
}

// ===== إضافة / تعديل هدف (المدير المباشر أو الموارد البشرية) =====
const goalSchema = z.object({
  employeeId: z.string(),
  month: z.string().regex(monthRe, "الشهر غير صحيح"),
  goalId: z.string().optional(),
  title: z.string().trim().min(3, "يرجى كتابة الهدف").max(300),
  metric: z.enum(["MANUAL", "TX_COMPLETED", "TX_ON_TIME_PCT", "ATTENDANCE_PCT", "TX_RATING_AVG", "QUOTES_ACCEPTED", "CLIENT_SATISFACTION"]),
  target: z.coerce.number({ message: "يرجى إدخال المستهدف" }).positive("المستهدف يجب أن يكون أكبر من صفر").max(1_000_000),
  weight: z.coerce.number().int().min(1, "الوزن من 1 إلى 10").max(10, "الوزن من 1 إلى 10").default(1),
});

export async function saveGoal(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const p = goalSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const d = p.data;
  const e = await loadEmployee(d.employeeId);
  if (!e || e.status === "TERMINATED") return { error: "الموظف غير موجود" };
  if (!canSetGoals(user, e)) return { error: "وضع الأهداف للمدير المباشر أو الموارد البشرية" };
  if ((d.metric === "TX_RATING_AVG" && d.target > 5) || ((d.metric === "TX_ON_TIME_PCT" || d.metric === "ATTENDANCE_PCT") && d.target > 100)) {
    return { error: "المستهدف أكبر من الحد الممكن لهذا المؤشر" };
  }
  const plan = await db.goalPlan.upsert({
    where: { employeeId_month: { employeeId: e.id, month: d.month } },
    update: {}, create: { employeeId: e.id, month: d.month, setById: user.id },
  });
  const data = { title: d.title, metric: d.metric, target: d.target, weight: d.weight };
  if (d.goalId) {
    const g = await db.goal.findUnique({ where: { id: d.goalId } });
    if (!g || g.planId !== plan.id) return { error: "الهدف غير موجود" };
    await db.goal.update({ where: { id: g.id }, data });
  } else {
    if ((await db.goal.count({ where: { planId: plan.id } })) >= 10) return { error: "الحد الأقصى 10 أهداف في الشهر" };
    await db.goal.create({ data: { ...data, planId: plan.id, order: await db.goal.count({ where: { planId: plan.id } }) } });
  }
  // أي تعديل بعد الموافقة يعيد الخطة لموافقة الموظف
  if (plan.status === "AGREED") {
    await db.goalPlan.update({ where: { id: plan.id }, data: { status: "SENT", agreedAt: null, sentAt: new Date() } });
    await notify({ to: [e.userId], actorId: user.id, kind: "HR", href: page(e.id, d.month), title: `تعديل على أهدافك لشهر ${monthLabel(d.month)} — يرجى الاطلاع والموافقة` });
  }
  reval(e.id, d.month);
  return { success: "تم حفظ الهدف" };
}

export async function deleteGoal(fd: FormData) {
  const user = await requireUser();
  const g = await db.goal.findUnique({ where: { id: String(fd.get("goalId")) }, include: { plan: true } });
  if (!g) return;
  const e = await loadEmployee(g.plan.employeeId);
  if (!e || !canSetGoals(user, e)) return;
  await db.goal.delete({ where: { id: g.id } });
  if (g.plan.status === "AGREED") await db.goalPlan.update({ where: { id: g.planId }, data: { status: "SENT", agreedAt: null } });
  reval(e.id, g.plan.month);
}

// نسخ أهداف الشهر السابق (المستهدفات نفسها، بدون القيم المحققة)
export async function copyPreviousGoals(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const employeeId = String(fd.get("employeeId")), month = String(fd.get("month"));
  if (!monthRe.test(month)) return { error: "الشهر غير صحيح" };
  const e = await loadEmployee(employeeId);
  if (!e || !canSetGoals(user, e)) return { error: "غير مسموح" };
  const prev = await db.goalPlan.findFirst({ where: { employeeId, month: { lt: month } }, orderBy: { month: "desc" }, include: { goals: { orderBy: { order: "asc" } } } });
  if (!prev?.goals.length) return { error: "لا توجد أهداف في شهر سابق لنسخها" };
  const plan = await db.goalPlan.upsert({ where: { employeeId_month: { employeeId, month } }, update: {}, create: { employeeId, month, setById: user.id } });
  if (await db.goal.count({ where: { planId: plan.id } })) return { error: "يوجد أهداف لهذا الشهر بالفعل" };
  await db.goal.createMany({ data: prev.goals.map((g, order) => ({ planId: plan.id, title: g.title, metric: g.metric, target: g.target, weight: g.weight, order })) });
  reval(employeeId, month);
  return { success: `تم نسخ ${prev.goals.length} أهداف من ${monthLabel(prev.month)}` };
}

// إرسال الخطة للموظف للموافقة
export async function sendGoalPlan(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const plan = await db.goalPlan.findUnique({ where: { id: String(fd.get("planId")) }, include: { _count: { select: { goals: true } } } });
  if (!plan) return { error: "الخطة غير موجودة" };
  const e = await loadEmployee(plan.employeeId);
  if (!e || !canSetGoals(user, e)) return { error: "غير مسموح" };
  if (!plan._count.goals) return { error: "أضف هدفاً واحداً على الأقل" };
  if (!e.userId) {
    // الموظف بلا حساب دخول: تُعتمد مباشرة
    await db.goalPlan.update({ where: { id: plan.id }, data: { status: "AGREED", sentAt: new Date(), agreedAt: new Date(), setById: user.id } });
    reval(e.id, plan.month);
    return { success: "اعتُمدت الأهداف (الموظف ليس لديه حساب دخول)" };
  }
  await db.goalPlan.update({ where: { id: plan.id }, data: { status: "SENT", sentAt: new Date(), setById: user.id } });
  await notify({ to: [e.userId], actorId: user.id, kind: "HR", href: page(e.id, plan.month), title: `أهدافك لشهر ${monthLabel(plan.month)} — يرجى الاطلاع والموافقة` });
  reval(e.id, plan.month);
  return { success: "أُرسلت الأهداف للموظف" };
}

// موافقة الموظف
export async function agreeGoalPlan(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const plan = await db.goalPlan.findUnique({ where: { id: String(fd.get("planId")) }, include: { goals: { orderBy: { order: "asc" } } } });
  if (!plan || plan.employeeId !== user.employeeId || plan.status !== "SENT") return { error: "غير متاح" };
  const comment = String(fd.get("comment") ?? "").trim() || null;
  const sig = await recordSignature(user, fd, {
    kind: "GOALS_AGREE", refId: plan.id, title: `أهداف ${monthLabel(plan.month)}`,
    statement: `اطلعت أنا ${user.name} على أهدافي لشهر ${monthLabel(plan.month)} وأوافق عليها:\n${plan.goals.map((g) => `- ${g.title} (المستهدف ${Number(g.target)}، الوزن ${g.weight})`).join("\n")}${comment ? `\nتعليقي: ${comment}` : ""}`,
  });
  if ("error" in sig) return { error: sig.error };
  await db.goalPlan.update({ where: { id: plan.id }, data: { status: "AGREED", agreedAt: new Date(), employeeComment: comment } });
  const emp = await db.employee.findUnique({ where: { id: plan.employeeId }, select: { fullName: true } });
  await notify({ to: [plan.setById], actorId: user.id, kind: "HR", href: page(plan.employeeId, plan.month), title: `وافق ${emp?.fullName ?? "الموظف"} على أهداف ${monthLabel(plan.month)}`, body: comment });
  reval(plan.employeeId, plan.month);
  return { success: "تمت الموافقة على الأهداف ✅" };
}

// تحديث القيمة المحققة لهدف يدوي (الموظف أو من يضع الأهداف)
export async function updateGoalProgress(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const g = await db.goal.findUnique({ where: { id: String(fd.get("goalId")) }, include: { plan: true } });
  if (!g || g.metric !== "MANUAL") return { error: "الهدف غير متاح" };
  const e = await loadEmployee(g.plan.employeeId);
  if (!e || (e.id !== user.employeeId && !canSetGoals(user, e))) return { error: "غير مسموح" };
  const raw = String(fd.get("value") ?? "").replace(/[,٬\s]/g, "");
  const value = Number(raw);
  if (raw === "" || !(value >= 0)) return { error: "يرجى إدخال القيمة المحققة" };
  await db.goal.update({ where: { id: g.id }, data: { manualValue: value, progressNote: String(fd.get("note") ?? "").trim().slice(0, 500) || null } });
  reval(e.id, g.plan.month);
  return { success: "تم تحديث الإنجاز" };
}
