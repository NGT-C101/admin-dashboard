"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError, optionalText } from "@/lib/forms";
import { LEAVE_TYPE_LABELS, annualBalance, canDecide, holidaySet, leaveApprovers, suggestCarryover, workingDays } from "@/lib/leave";
import { audit } from "@/lib/audit";
import { leaveCoverageImpact } from "@/lib/shift-server";
import { hmToMinutes, parseDateKey, riyadhToday } from "@/lib/time";
import { daysText } from "@/lib/clients";
import { formatDate } from "@/lib/format";
import { notify } from "@/lib/notifications";

const LEAVE_TYPES = ["ANNUAL", "SICK", "UNPAID", "MARRIAGE", "BEREAVEMENT", "PATERNITY", "MATERNITY", "HAJJ", "EXAM", "OTHER"] as const;
const dateStr = (msg: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg).transform(parseDateKey);

const leaveSchema = z.object({
  type: z.enum(LEAVE_TYPES, { message: "يرجى اختيار نوع الإجازة" }),
  startDate: dateStr("يرجى تحديد تاريخ البداية"),
  endDate: dateStr("يرجى تحديد تاريخ النهاية"),
  reason: optionalText,
}).refine((d) => d.endDate >= d.startDate, { message: "يجب ألا يسبق تاريخ النهاية تاريخ البداية" });

const permissionSchema = z.object({
  date: dateStr("يرجى تحديد التاريخ"),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "يرجى تحديد وقت البداية"),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, "يرجى تحديد وقت النهاية"),
  reason: optionalText,
}).refine((d) => hmToMinutes(d.endTime) > hmToMinutes(d.startTime), { message: "يجب أن يكون وقت النهاية بعد وقت البداية" });

function revalidateAll(employeeId: string) {
  revalidatePath("/me");
  revalidatePath("/employees/leaves");
  revalidatePath("/employees/attendance");
  revalidatePath(`/employees/profiles/${employeeId}`);
  revalidatePath("/");
}

// تقديم طلب: من الموظف نفسه، أو نيابةً عنه (لمن لديه صلاحية التعديل على الموظفين)
export async function submitRequest(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const onBehalf = String(formData.get("employeeId") ?? "");
  if (onBehalf && !can(user, "employees", "EDIT")) return { error: "ليست لديك صلاحية تقديم طلب نيابةً عن موظف" };
  const employeeId = onBehalf || user.employeeId;
  if (!employeeId) return { error: "لا يوجد ملف موظف مرتبط بحسابك" };
  const emp = await db.employee.findUnique({ where: { id: employeeId } });
  if (!emp || emp.status === "TERMINATED") return { error: "الموظف غير موجود أو انتهت خدمته" };

  const raw = Object.fromEntries(formData);
  if (formData.get("kind") === "PERMISSION") {
    const p = permissionSchema.safeParse(raw);
    if (!p.success) return { error: firstError(p.error) };
    await db.leaveRequest.create({
      data: {
        employeeId, kind: "PERMISSION", startDate: p.data.date, endDate: p.data.date, startTime: p.data.startTime, endTime: p.data.endTime,
        minutes: hmToMinutes(p.data.endTime) - hmToMinutes(p.data.startTime), reason: p.data.reason, createdById: user.id,
      },
    });
    await notify({
      to: await leaveApprovers(emp), actorId: user.id, kind: "LEAVE", href: "/employees/leaves",
      title: `طلب استئذان من ${emp.fullName} بانتظار قرارك`, body: `${formatDate(p.data.date)} من ${p.data.startTime} إلى ${p.data.endTime}${p.data.reason ? ` — ${p.data.reason}` : ""}`,
    });
    revalidateAll(employeeId);
    return { success: "تم تقديم طلب الاستئذان ✅" };
  }

  const l = leaveSchema.safeParse(raw);
  if (!l.success) return { error: firstError(l.error) };
  const days = workingDays(l.data.startDate, l.data.endDate, await holidaySet(l.data.startDate, l.data.endDate));
  if (days === 0) return { error: "الفترة المختارة لا تتضمن أيام عمل (عطلة أسبوعية أو رسمية)" };

  const overlap = await db.leaveRequest.findFirst({
    where: { employeeId, kind: "LEAVE", status: { in: ["PENDING", "APPROVED"] }, startDate: { lte: l.data.endDate }, endDate: { gte: l.data.startDate } },
  });
  if (overlap) return { error: "يوجد طلب إجازة آخر يتداخل مع هذه الفترة" };

  if (l.data.type === "ANNUAL") {
    const b = await annualBalance(emp);
    const available = b.remaining - b.pending;
    if (days > available) return { error: `الأيام المطلوبة (${daysText(days)}) تتجاوز الرصيد المتاح (${daysText(available)})` };
  }
  await db.leaveRequest.create({ data: { employeeId, kind: "LEAVE", ...l.data, days, createdById: user.id } });
  await notify({
    to: await leaveApprovers(emp), actorId: user.id, kind: "LEAVE", href: "/employees/leaves",
    title: `طلب ${LEAVE_TYPE_LABELS[l.data.type]} من ${emp.fullName} بانتظار قرارك`,
    body: `${daysText(days)} عمل: من ${formatDate(l.data.startDate)} إلى ${formatDate(l.data.endDate)}`,
  });
  revalidateAll(employeeId);
  return { success: `تم تقديم طلب الإجازة (${daysText(days)} عمل) ✅` };
}

export async function cancelRequest(formData: FormData) {
  const user = await requireUser();
  const req = await db.leaveRequest.findUnique({ where: { id: String(formData.get("id")) } });
  if (!req) return;
  const own = req.employeeId === user.employeeId && req.status === "PENDING";
  const admin = can(user, "employees", "MANAGE") && (req.status === "PENDING" || req.status === "APPROVED");
  if (!own && !admin) return;
  await db.leaveRequest.update({ where: { id: req.id }, data: { status: "CANCELLED" } });
  revalidateAll(req.employeeId);
}

export async function decideRequest(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const req = await db.leaveRequest.findUnique({
    where: { id: String(formData.get("id")) },
    include: { employee: { include: { manager: { select: { userId: true } } } } },
  });
  if (!req || req.status !== "PENDING") return { error: "الطلب غير متاح للقرار" };
  if (!canDecide(user, req)) return { error: "ليست لديك صلاحية البت في هذا الطلب" };
  if (req.kind === "PERMISSION" && !req.endTime) return { error: "الموظف لم يسجّل العودة من الإذن بعد" };
  const approve = formData.get("decision") === "approve";
  if (approve && req.kind === "LEAVE" && req.type === "ANNUAL") {
    const b = await annualBalance(req.employee);
    if (req.days > b.remaining) return { error: `لا يكفي الرصيد: المتبقي ${daysText(b.remaining)}` };
  }
  // اعتماد إجازة تُنقص وردية عن حدها الأدنى يحتاج تأكيداً صريحاً
  if (approve && req.kind === "LEAVE" && formData.get("ackCoverage") !== "on") {
    const short = (await leaveCoverageImpact([req])).get(req.id);
    if (short?.length) {
      const list = short.slice(0, 3).map((x) => `${x.shift.name} ${formatDate(x.day)} (${x.have} من ${x.need})`).join("، ");
      return { error: `اعتماد الإجازة يُنقص تغطية الورديات: ${list}${short.length > 3 ? ` و${short.length - 3} غيرها` : ""}. أشّر «أعتمد رغم نقص التغطية» للمتابعة.` };
    }
  }
  await db.leaveRequest.update({
    where: { id: req.id },
    data: { status: approve ? "APPROVED" : "REJECTED", decidedById: user.id, decidedAt: new Date(), decisionNote: String(formData.get("note") ?? "").trim() || null },
  });
  const note = String(formData.get("note") ?? "").trim();
  const what = req.kind === "PERMISSION" ? "الاستئذان" : req.type ? LEAVE_TYPE_LABELS[req.type] : "الإجازة";
  await notify({
    to: [req.employee.userId, req.createdById], actorId: user.id, kind: "LEAVE", href: "/me",
    title: `${approve ? "اعتُمد" : "رُفض"} طلب ${what} (${formatDate(req.startDate)})`, body: note || null,
  });
  revalidateAll(req.employeeId);
  return { success: approve ? "تم اعتماد الطلب ✅" : "تم رفض الطلب" };
}

export async function updateCarryover(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!can(user, "employees", "MANAGE")) return { error: "ليست لديك الصلاحية" };
  const id = String(formData.get("id"));
  const n = Number(formData.get("leaveCarryover"));
  if (!Number.isInteger(n) || n < 0 || n > 365) return { error: "يرجى إدخال عدد أيام صحيح" };
  // التعديل اليدوي يخص السنة الحالية إن كانت السنة قد أُغلقت من قبل
  const cur = await db.employee.findUnique({ where: { id }, select: { leaveCarryoverYear: true } });
  await db.employee.update({ where: { id }, data: { leaveCarryover: n, ...(cur?.leaveCarryoverYear != null && { leaveCarryoverYear: riyadhToday().getUTCFullYear() }) } });
  revalidateAll(id);
  return { success: "تم حفظ الرصيد المرحّل" };
}

// إغلاق سنة الإجازات: ترحيل المتبقي من السنة المنتهية لكل موظف إلى السنة الحالية (بحد أقصى)
export async function closeLeaveYear(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!can(user, "employees", "MANAGE")) return { error: "ليست لديك الصلاحية" };
  const thisYear = riyadhToday().getUTCFullYear();
  const year = Number(formData.get("year"));
  const cap = Number(formData.get("cap"));
  if (year !== thisYear - 1) return { error: "يمكن إغلاق السنة السابقة فقط" };
  if (!Number.isInteger(cap) || cap < 0 || cap > 365) return { error: "يرجى إدخال حد أقصى صحيح للترحيل" };
  const emps = await db.employee.findMany({
    where: { status: { not: "TERMINATED" }, hireDate: { lte: new Date(Date.UTC(year, 11, 31)) }, OR: [{ leaveCarryoverYear: null }, { leaveCarryoverYear: { lt: thisYear } }] },
    select: { id: true, hireDate: true, leaveCarryover: true, leaveCarryoverYear: true },
  });
  if (!emps.length) return { error: `سنة ${year} مغلقة بالفعل لكل الموظفين` };
  const plan = await Promise.all(emps.map(async (e) => ({ id: e.id, days: suggestCarryover((await annualBalance(e, year)).remaining, cap) })));
  await db.$transaction(plan.map((p) => db.employee.update({ where: { id: p.id }, data: { leaveCarryover: p.days, leaveCarryoverYear: thisYear } })));
  const total = plan.reduce((s, p) => s + p.days, 0);
  await audit({ action: "LEAVE_YEAR_CLOSED", userId: user.id, userName: user.name, model: "Employee", note: `إغلاق سنة الإجازات ${year}: عدد الموظفين ${plan.length}، والمرحّل ${total} يوماً (الحد ${cap})` });
  revalidatePath("/employees/leaves");
  return { success: `أُغلقت سنة ${year}: رُحّل ${daysText(total)} إلى ${thisYear} (عدد الموظفين ${plan.length})` };
}
