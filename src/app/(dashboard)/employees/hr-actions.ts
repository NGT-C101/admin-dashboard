"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { LifecycleKind } from "@prisma/client";
import { can, requireSection, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError, optionalMoney, optionalText } from "@/lib/forms";
import { totalWage } from "@/lib/hr";
import { DEFAULT_TASKS, HR_STATUS_LABELS, HR_TYPE_LABELS, hrNumber } from "@/lib/hr-requests";
import { notify, sectionUsers } from "@/lib/notifications";
import { deleteStoredFile, detectType, saveFile } from "@/lib/storage";

const profile = (id: string) => `/employees/profiles/${id}`;

// ===== صورة الموظف (الموارد البشرية فقط) =====
export async function uploadEmployeePhoto(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("employees", "EDIT");
  const id = String(fd.get("id"));
  const e = await db.employee.findUnique({ where: { id }, select: { id: true, photoKey: true } });
  if (!e) return { error: "الموظف غير موجود" };
  const file = fd.get("photo");
  if (!(file instanceof File) || file.size === 0) return { error: "يرجى اختيار صورة" };
  if (file.size > 3 * 1024 * 1024) return { error: "حجم الصورة كبير جداً" };
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = detectType(buf);
  if (!kind || kind.mime === "application/pdf") return { error: "يرجى اختيار صورة (JPG أو PNG أو WEBP)" };
  const key = await saveFile(buf, kind.ext);
  await db.employee.update({ where: { id }, data: { photoKey: key, photoUpdatedAt: new Date() } });
  if (e.photoKey) await deleteStoredFile(e.photoKey).catch(() => {});
  revalidatePath(profile(id));
  revalidatePath("/employees/profiles");
  revalidatePath("/directory");
  return { success: "تم حفظ الصورة" };
}

export async function removeEmployeePhoto(fd: FormData) {
  await requireSection("employees", "EDIT");
  const id = String(fd.get("id"));
  const e = await db.employee.findUnique({ where: { id }, select: { photoKey: true } });
  if (!e?.photoKey) return;
  await db.employee.update({ where: { id }, data: { photoKey: null, photoUpdatedAt: new Date() } });
  await deleteStoredFile(e.photoKey).catch(() => {});
  revalidatePath(profile(id));
  revalidatePath("/employees/profiles");
}

// إعادة إصدار رمز بطاقة الموظف (يُبطل البطاقات المطبوعة سابقاً)
export async function reissueCard(fd: FormData) {
  await requireSection("employees", "EDIT");
  const id = String(fd.get("id"));
  await db.employee.update({ where: { id }, data: { cardToken: randomBytes(12).toString("hex") } });
  revalidatePath(`${profile(id)}/card`);
}

// ===== طلبات الموارد البشرية =====
const requestSchema = z.object({
  type: z.enum(["SALARY_CERT", "EMPLOYMENT_CERT", "EXPERIENCE_CERT", "SALARY_ADVANCE", "DATA_UPDATE", "OTHER"], { message: "يرجى اختيار نوع الطلب" }),
  addressee: optionalText,
  amount: optionalMoney,
  installments: z.string().optional().transform((v) => (v ? Number(v) : null)),
  details: optionalText,
}).refine((d) => d.type !== "SALARY_ADVANCE" || (d.amount && Number(d.amount) > 0), { message: "يرجى إدخال مبلغ السلفة" })
  .refine((d) => d.type !== "SALARY_ADVANCE" || (d.installments && d.installments >= 1 && d.installments <= 24), { message: "عدد الأقساط من 1 إلى 24" })
  .refine((d) => !["DATA_UPDATE", "OTHER"].includes(d.type) || (d.details && d.details.length >= 5), { message: "يرجى توضيح الطلب" });

export async function submitHrRequest(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const onBehalf = String(fd.get("employeeId") ?? "");
  if (onBehalf && onBehalf !== user.employeeId && !can(user, "employees", "EDIT")) return { error: "ليست لديك صلاحية تقديم طلب نيابةً عن موظف" };
  const employeeId = onBehalf || user.employeeId;
  if (!employeeId) return { error: "لا يوجد ملف موظف مرتبط بحسابك" };
  const e = await db.employee.findUnique({ where: { id: employeeId }, select: { id: true, fullName: true, status: true } });
  if (!e) return { error: "الموظف غير موجود" };
  const p = requestSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const d = p.data;
  if (d.type !== "EXPERIENCE_CERT" && e.status === "TERMINATED") return { error: "الطلب متاح للموظفين على رأس العمل" };
  const r = await db.hrRequest.create({
    data: {
      employeeId, type: d.type, addressee: d.addressee, details: d.details, createdById: user.id,
      amount: d.type === "SALARY_ADVANCE" ? d.amount : null, installments: d.type === "SALARY_ADVANCE" ? d.installments : null,
    },
  });
  await notify({
    to: (await sectionUsers("employees", "EDIT")).filter((id) => id !== user.id), actorId: user.id, kind: "HR", href: "/employees/requests",
    title: `طلب ${HR_TYPE_LABELS[d.type]} من ${e.fullName} (${hrNumber(r.number)})`, body: d.addressee ? `موجّه إلى: ${d.addressee}` : d.details,
  });
  revalidatePath("/me");
  revalidatePath("/employees/requests");
  return { success: `تم إرسال الطلب ${hrNumber(r.number)}` };
}

export async function cancelHrRequest(fd: FormData) {
  const user = await requireUser();
  await db.hrRequest.updateMany({
    where: { id: String(fd.get("id")), status: "PENDING", OR: [{ createdById: user.id }, ...(user.employeeId ? [{ employeeId: user.employeeId }] : [])] },
    data: { status: "CANCELLED" },
  });
  revalidatePath("/me");
  revalidatePath("/employees/requests");
}

export async function handleHrRequest(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("employees", "EDIT");
  const r = await db.hrRequest.findUnique({
    where: { id: String(fd.get("id")) },
    include: { employee: { select: { userId: true, basicSalary: true, housingAllowance: true, transportAllowance: true, otherAllowances: true } } },
  });
  if (!r || ["COMPLETED", "REJECTED", "CANCELLED"].includes(r.status)) return { error: "الطلب غير متاح" };
  const status = String(fd.get("status"));
  if (!["IN_PROGRESS", "COMPLETED", "REJECTED"].includes(status)) return { error: "يرجى اختيار الإجراء" };
  const note = String(fd.get("note") ?? "").trim() || null;
  if (status === "REJECTED" && !note) return { error: "يرجى كتابة سبب الرفض" };
  const s = status as "IN_PROGRESS" | "COMPLETED" | "REJECTED";
  if (s === "COMPLETED" && r.type === "SALARY_CERT" && totalWage(r.employee) <= 0) {
    return { error: "لا يوجد راتب مسجّل لهذا الموظف؛ يرجى إدخال الراتب من ملفه أولاً ثم إصدار الخطاب" };
  }
  await db.hrRequest.update({
    where: { id: r.id },
    data: { status: s, note, handledById: user.id, handledAt: new Date(), ...(s === "COMPLETED" ? { issuedAt: new Date() } : {}) },
  });
  await notify({
    to: [r.employee.userId, r.createdById], actorId: user.id, kind: "HR", href: "/me",
    title: `طلبك ${hrNumber(r.number)} (${HR_TYPE_LABELS[r.type]}): ${HR_STATUS_LABELS[s]}`, body: note,
  });
  revalidatePath("/employees/requests");
  revalidatePath("/me");
  return { success: "تم تحديث الطلب" };
}

// ===== مهام التهيئة وإنهاء الخدمة =====
export async function startChecklist(fd: FormData) {
  await requireSection("employees", "EDIT");
  const id = String(fd.get("id"));
  const kind = fd.get("kind") === "OFFBOARDING" ? "OFFBOARDING" : "ONBOARDING" as LifecycleKind;
  if (await db.employeeTask.count({ where: { employeeId: id, kind } })) return;
  await db.employeeTask.createMany({ data: DEFAULT_TASKS[kind].map((title, order) => ({ employeeId: id, kind, title, order })) });
  revalidatePath(profile(id));
  revalidatePath("/employees/profiles");
}

export async function toggleTask(fd: FormData) {
  const user = await requireSection("employees", "EDIT");
  const t = await db.employeeTask.findUnique({ where: { id: String(fd.get("taskId")) } });
  if (!t) return;
  await db.employeeTask.update({ where: { id: t.id }, data: t.done ? { done: false, doneAt: null, doneById: null } : { done: true, doneAt: new Date(), doneById: user.id } });
  revalidatePath(profile(t.employeeId));
  revalidatePath("/employees/profiles");
}

export async function addTask(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("employees", "EDIT");
  const id = String(fd.get("id"));
  const kind = fd.get("kind") === "OFFBOARDING" ? "OFFBOARDING" : "ONBOARDING" as LifecycleKind;
  const title = String(fd.get("title") ?? "").trim();
  if (title.length < 3) return { error: "يرجى كتابة المهمة" };
  const max = await db.employeeTask.aggregate({ where: { employeeId: id, kind }, _max: { order: true } });
  await db.employeeTask.create({ data: { employeeId: id, kind, title: title.slice(0, 200), order: (max._max.order ?? -1) + 1 } });
  revalidatePath(profile(id));
  return { success: "تمت إضافة المهمة" };
}

export async function deleteTask(fd: FormData) {
  await requireSection("employees", "EDIT");
  const t = await db.employeeTask.findUnique({ where: { id: String(fd.get("taskId")) } });
  if (!t) return;
  await db.employeeTask.delete({ where: { id: t.id } });
  revalidatePath(profile(t.employeeId));
}
