"use server";

import { outstandingFor } from "@/lib/advances";
import { formatSAR } from "@/lib/format";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { can, requireAdmin, requireSection } from "@/lib/auth";
import { OPEN_CUSTODY, assetNumber } from "@/lib/assets";
import { db } from "@/lib/db";
import { type FormState, firstError, optionalDate, optionalMoney, optionalText, uniqueError } from "@/lib/forms";
import { isValidSaudiIban, normalizeIban } from "@/lib/hr";
import { parsePermissions, savePermissions } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notifications";
import { OPEN_TX } from "@/lib/client-ops";
import { applyEmployeeSectionPerms } from "@/lib/section-perms";
import { offboardingBlockers, offboardingStatus, tickOffboardingSteps } from "@/lib/offboarding";

const emailOk = (v: string | null) => v === null || z.string().email().safeParse(v).success;

const baseSchema = z.object({
  fullName: z.string().trim().min(3, "يرجى إدخال الاسم الكامل"),
  fullNameEn: optionalText,
  gender: z.enum(["MALE", "FEMALE"]).or(z.literal("")).transform((v) => (v === "" ? null : v)).optional(),
  birthDate: optionalDate,
  maritalStatus: optionalText,
  nationality: optionalText,
  // رقم الهوية/الإقامة/الجواز: يُقبل بأي صيغة (طلب المالك) — يبقى منع التكرار فقط
  nationalId: optionalText,
  idExpiry: optionalDate,
  passportNumber: optionalText,
  passportExpiry: optionalDate,
  phone: optionalText,
  personalEmail: optionalText.refine(emailOk, { message: "البريد الشخصي غير صحيح" }),
  city: optionalText,
  address: optionalText,
  emergencyName: optionalText,
  emergencyRelation: optionalText,
  emergencyPhone: optionalText,
  jobTitle: z.string().trim().min(2, "يرجى إدخال المسمى الوظيفي"),
  orgDepartment: optionalText,
  orgUnitId: optionalText,
  managerId: optionalText,
  employmentType: z.enum(["FULL_TIME", "PART_TIME", "TEMPORARY", "TRAINEE"]),
  hireDate: z.string().min(1, "يرجى تحديد تاريخ الالتحاق").transform((v) => new Date(v)),
  probationEnd: optionalDate,
  contractEnd: optionalDate,
  workLocation: optionalText,
  notes: optionalText,
});

const salarySchema = z.object({
  basicSalary: optionalMoney,
  housingAllowance: optionalMoney,
  transportAllowance: optionalMoney,
  otherAllowances: optionalMoney,
  bankName: optionalText,
  iban: optionalText.transform((v) => (v ? normalizeIban(v) : v)).refine((v) => v === null || isValidSaudiIban(v), {
    message: "رقم الآيبان غير صحيح (يجب أن يبدأ بـ SA ويتكون من 24 خانة)",
  }),
  gosiRegistered: z.string().optional().transform((v) => v === "on"),
});

const loginSchema = z.object({
  loginEmail: z.string().trim().toLowerCase().email("البريد الإلكتروني لحساب الدخول غير صحيح"),
  loginPassword: z.string().min(10, "يجب ألا تقل كلمة المرور المؤقتة عن 10 أحرف"),
});

const UNIQUE = { nationalId: "رقم الهوية / الإقامة", email: "البريد الإلكتروني", userId: "حساب الدخول" };

// الإدارة المختارة لازم تكون داخل القسم المختار — الإدارة هي اللي بتحدد القسم
async function syncOrg<T extends { orgDepartment: string | null; orgUnitId: string | null }>(d: T): Promise<T> {
  if (!d.orgUnitId) return d;
  const unit = await db.orgUnit.findUnique({ where: { id: d.orgUnitId }, select: { section: { select: { name: true } } } });
  return unit ? { ...d, orgDepartment: unit.section.name } : { ...d, orgUnitId: null };
}

// المدير المباشر مينفعش يكون الموظف نفسه أو حد تحته في الهيكل
async function managerCreatesCycle(employeeId: string, managerId: string | null) {
  let cur = managerId;
  for (let i = 0; cur && i < 50; i++) {
    if (cur === employeeId) return true;
    cur = (await db.employee.findUnique({ where: { id: cur }, select: { managerId: true } }))?.managerId ?? null;
  }
  return false;
}

export async function createEmployee(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireSection("employees", "EDIT");
  const raw = Object.fromEntries(formData);
  const base = baseSchema.safeParse(raw);
  if (!base.success) return { error: firstError(base.error) };
  const salary = can(user, "employees", "MANAGE") ? salarySchema.safeParse(raw) : null;
  if (salary && !salary.success) return { error: firstError(salary.error) };

  const wantsLogin = user.isAdmin && formData.get("createLogin") === "on";
  const login = wantsLogin ? loginSchema.safeParse(raw) : null;
  if (login && !login.success) return { error: firstError(login.error) };
  if (login?.success && (await db.user.findUnique({ where: { email: login.data.loginEmail } }))) {
    return { error: "البريد الإلكتروني لحساب الدخول مستخدم مسبقاً" };
  }

  let id = "";
  try {
    await db.$transaction(async (tx) => {
      let userId: string | null = null;
      if (login?.success) {
        const u = await tx.user.create({
          data: {
            name: base.data.fullName, email: login.data.loginEmail,
            passwordHash: await bcrypt.hash(login.data.loginPassword, 10), mustChangePassword: true,
          },
        });
        await savePermissions(tx, u.id, parsePermissions(formData));
        userId = u.id;
      }
      const e = await tx.employee.create({ data: { ...(await syncOrg(base.data)), ...(salary?.success ? salary.data : {}), userId } });
      id = e.id;
    });
  } catch (e) {
    return { error: uniqueError(e, UNIQUE) ?? "حدث خطأ، يرجى المحاولة مرة أخرى" };
  }
  await applyEmployeeSectionPerms(id); // صلاحيات قسمه الافتراضية
  redirect(`/employees/profiles/${id}`);
}

export async function updateEmployee(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSection("employees", "EDIT");
  const id = String(formData.get("id"));
  const raw = Object.fromEntries(formData);
  const base = baseSchema.safeParse(raw);
  if (!base.success) return { error: firstError(base.error) };
  if (await managerCreatesCycle(id, base.data.managerId)) return { error: "لا يمكن أن يكون المدير المباشر هو الموظف نفسه أو أحد مرؤوسيه" };
  try {
    const before = await db.employee.findUnique({ where: { id }, select: { orgUnitId: true } });
    const emp = await db.employee.update({ where: { id }, data: await syncOrg(base.data) });
    if (emp.userId) await db.user.update({ where: { id: emp.userId }, data: { name: emp.fullName } });
    if (emp.orgUnitId && emp.orgUnitId !== before?.orgUnitId) await applyEmployeeSectionPerms(id); // انتقل إلى إدارة جديدة
  } catch (e) {
    return { error: uniqueError(e, UNIQUE) ?? "حدث خطأ، يرجى المحاولة مرة أخرى" };
  }
  revalidatePath(`/employees/profiles/${id}`);
  return { success: "تم حفظ التعديلات" };
}

export async function updateSalary(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSection("employees", "MANAGE");
  const id = String(formData.get("id"));
  const parsed = salarySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  await db.employee.update({ where: { id }, data: parsed.data });
  revalidatePath(`/employees/profiles/${id}`);
  return { success: "تم حفظ بيانات الراتب" };
}

export async function setEmployeeStatus(formData: FormData) {
  await requireSection("employees", "EDIT");
  const id = String(formData.get("id"));
  const status = String(formData.get("status"));
  if (!["ACTIVE", "ON_LEAVE", "SUSPENDED"].includes(status)) return;
  const emp = await db.employee.findUnique({ where: { id } });
  if (!emp || emp.status === "TERMINATED") return;
  await db.employee.update({ where: { id }, data: { status: status as never } });
  revalidatePath(`/employees/profiles/${id}`);
  revalidatePath("/employees/profiles");
}

const terminateSchema = z.object({
  terminationDate: z.string().min(1, "يرجى تحديد تاريخ انتهاء الخدمة").transform((v) => new Date(v)),
  terminationReason: z.enum(["RESIGNATION", "TERMINATION", "CONTRACT_END"], { message: "يرجى تحديد سبب انتهاء الخدمة" }),
});

// إنهاء الخدمة: حساب الدخول بيتوقف تلقائياً
export async function terminateEmployee(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireSection("employees", "MANAGE");
  const id = String(formData.get("id"));
  const parsed = terminateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  // إخلاء الطرف: لا تُنهى الخدمة والموظف ما زال يحمل عُهداً أو معاملات أو عملاء أو مرؤوسين
  const open = await db.custody.findMany({ where: { employeeId: id, ...OPEN_CUSTODY }, include: { asset: { select: { name: true, number: true } } } });
  if (open.length) {
    return { error: `لا يمكن إنهاء الخدمة قبل استلام العُهد التي لدى الموظف: ${open.map((c) => `${c.asset.name} (${assetNumber(c.asset.number)})`).join("، ")}. سجّل إعادتها من الشؤون الإدارية ← الأصول والعُهد.` };
  }
  const blockers = offboardingBlockers(await offboardingStatus(id));
  if (blockers.length) return { error: `لا يمكن إنهاء الخدمة قبل تسليم العمل: ${blockers.join("، ")}. استخدم زر «تسليم العمل» في قائمة إخلاء الطرف أعلاه.` };
  const emp = await db.employee.update({ where: { id }, data: { ...parsed.data, status: "TERMINATED" } });
  if (emp.userId) await db.user.update({ where: { id: emp.userId }, data: { active: false } });
  await tickOffboardingSteps(id, ["custody", "handover", ...(emp.userId ? (["login"] as const) : [])], me.id);
  revalidatePath(`/employees/profiles/${id}`);
  revalidatePath("/employees/profiles");
  const { total } = await outstandingFor(id);
  if (total > 0) return { success: `تم تسجيل انتهاء الخدمة وإيقاف حساب الدخول. ⚠️ على الموظف سلفة متبقية ${formatSAR(total)} تُخصم من مستحقاته — سجّل التسوية من صفحة السلفة بعد الصرف.` };
  return { success: "تم تسجيل انتهاء الخدمة وإيقاف حساب الدخول" };
}

// تسليم عمل الموظف المغادر: المعاملات المفتوحة والعملاء إلى زميل، والمرؤوسون إلى مديره المباشر
export async function handoverEmployeeWork(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireSection("employees", "MANAGE");
  const id = String(formData.get("id"));
  const toId = String(formData.get("toUserId") ?? "");
  const emp = await db.employee.findUnique({ where: { id }, select: { fullName: true, userId: true, managerId: true, status: true } });
  if (!emp || emp.status === "TERMINATED") return { error: "الموظف غير موجود أو انتهت خدمته" };
  const s = await offboardingStatus(id);
  if (!s.openTx && !s.clients && !s.reports) return { success: "لا يوجد عمل لتسليمه" };
  if ((s.openTx || s.clients) && (!toId || toId === emp.userId)) return { error: "يرجى اختيار الزميل الذي يتسلّم العمل" };
  const to = toId ? await db.user.findFirst({ where: { id: toId, active: true }, select: { id: true, name: true } }) : null;
  if ((s.openTx || s.clients) && !to) return { error: "الزميل المختار غير متاح" };
  if (s.reports && !emp.managerId) return { error: "لا يوجد مدير مباشر لهذا الموظف لنقل مرؤوسيه إليه. حدّد مديراً مباشراً له أولاً أو انقل المرؤوسين يدوياً." };
  const [tx, clients, reports] = await db.$transaction([
    db.transaction.updateMany({ where: { assigneeId: emp.userId ?? "-", ...OPEN_TX }, data: { assigneeId: to?.id ?? undefined } }),
    db.client.updateMany({ where: { accountManagerId: emp.userId ?? "-" }, data: { accountManagerId: to?.id ?? undefined } }),
    db.employee.updateMany({ where: { managerId: id, status: { not: "TERMINATED" } }, data: { managerId: emp.managerId ?? undefined } }),
  ]);
  await tickOffboardingSteps(id, ["handover"], me.id);
  await audit({ action: "UPDATE", userId: me.id, userName: me.name, model: "Employee", recordId: id, note: `تسليم العمل قبل إنهاء الخدمة: ${tx.count} معاملة، ${clients.count} عميل، ${reports.count} مرؤوس` });
  if (to && (tx.count || clients.count)) {
    await notify({
      to: [to.id], actorId: me.id, kind: "TRANSACTION", href: "/requests/today",
      title: `تسلّمت عمل ${emp.fullName}`,
      body: [tx.count ? `${tx.count} معاملة مفتوحة` : "", clients.count ? `${clients.count} عميل أصبحت مسؤولاً عنه` : ""].filter(Boolean).join("، "),
    });
  }
  revalidatePath(`/employees/profiles/${id}`);
  revalidatePath("/requests/today");
  return { success: `تم التسليم: ${tx.count} معاملة، ${clients.count} عميل، ${reports.count} مرؤوس${to ? ` إلى ${to.name}` : ""}` };
}

export async function reinstateEmployee(formData: FormData) {
  await requireSection("employees", "MANAGE");
  const id = String(formData.get("id"));
  const emp = await db.employee.update({ where: { id }, data: { status: "ACTIVE", terminationDate: null, terminationReason: null } });
  if (emp.userId) await db.user.update({ where: { id: emp.userId }, data: { active: true } });
  revalidatePath(`/employees/profiles/${id}`);
  revalidatePath("/employees/profiles");
}

// منح حساب دخول لموظف مسجّل بالفعل (لمدير النظام فقط)
export async function grantLogin(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const id = String(formData.get("id"));
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const emp = await db.employee.findUnique({ where: { id } });
  if (!emp) return { error: "غير موجود" };
  if (emp.userId) return { error: "لدى الموظف حساب دخول بالفعل" };
  if (await db.user.findUnique({ where: { email: parsed.data.loginEmail } })) return { error: "البريد الإلكتروني مستخدم مسبقاً" };
  await db.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: { name: emp.fullName, email: parsed.data.loginEmail, passwordHash: await bcrypt.hash(parsed.data.loginPassword, 10), mustChangePassword: true },
    });
    await savePermissions(tx, u.id, parsePermissions(formData));
    await tx.employee.update({ where: { id }, data: { userId: u.id } });
  });
  await applyEmployeeSectionPerms(id);
  revalidatePath(`/employees/profiles/${id}`);
  return { success: "تم إنشاء حساب الدخول ✅" };
}
