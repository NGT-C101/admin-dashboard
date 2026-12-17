"use server";

import type { LifecycleKind, ProbationDecision, TaskOwner } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { formatDate } from "@/lib/format";
import { notify, sectionUsers } from "@/lib/notifications";
import { DECISION_LABELS, OWNER_LABELS, extensionError } from "@/lib/onboarding";
import { templatesFor } from "@/lib/onboarding-server";
import { parseDateKey } from "@/lib/time";

const reval = (employeeId?: string) => {
  revalidatePath("/employees/onboarding");
  revalidatePath("/employees/onboarding/templates");
  if (employeeId) revalidatePath(`/employees/profiles/${employeeId}`);
};

// ——— قوالب القوائم (الإدارة الكاملة على الموظفين) ———
export async function saveTemplateItem(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!can(user, "employees", "MANAGE")) return { error: "تعديل القوالب يتطلب صلاحية الإدارة الكاملة على الموظفين" };
  const kind = (fd.get("kind") === "OFFBOARDING" ? "OFFBOARDING" : "ONBOARDING") as LifecycleKind;
  await templatesFor(kind); // ضمان وجود القالب قبل التعديل
  const id = String(fd.get("id") ?? "");
  const title = String(fd.get("title") ?? "").trim().slice(0, 200);
  if (title.length < 3) return { error: "اكتب الخطوة" };
  const owner = String(fd.get("owner")) as TaskOwner;
  if (!OWNER_LABELS[owner]) return { error: "اختر الجهة المسؤولة" };
  const dueOffset = Number(fd.get("dueOffset") ?? 0);
  if (!Number.isInteger(dueOffset) || dueOffset < -30 || dueOffset > 180) return { error: "الموعد بين -30 و180 يوماً" };
  const order = Number(fd.get("order") ?? 0);
  const data = { title, owner, dueOffset, order: Number.isInteger(order) ? Math.max(0, Math.min(order, 999)) : 0, active: fd.get("active") !== "off" };
  if (id) await db.lifecycleTemplate.update({ where: { id }, data });
  else {
    const max = await db.lifecycleTemplate.aggregate({ where: { kind }, _max: { order: true } });
    await db.lifecycleTemplate.create({ data: { ...data, kind, order: (max._max.order ?? -1) + 1 } });
  }
  reval();
  return { success: id ? "تم الحفظ" : "تمت إضافة الخطوة" };
}

export async function toggleTemplateItem(fd: FormData) {
  const user = await requireUser();
  if (!can(user, "employees", "MANAGE")) return;
  const t = await db.lifecycleTemplate.findUnique({ where: { id: String(fd.get("id")) } });
  if (!t) return;
  await db.lifecycleTemplate.update({ where: { id: t.id }, data: { active: !t.active } });
  reval();
}

// ——— قرار نهاية فترة التجربة (المدير المباشر أو الموارد البشرية) ———
export async function decideProbation(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const e = await db.employee.findUnique({ where: { id: String(fd.get("employeeId")) }, select: { id: true, fullName: true, userId: true, hireDate: true, probationEnd: true, status: true, manager: { select: { userId: true } } } });
  if (!e) return { error: "الموظف غير موجود" };
  if (!can(user, "employees", "EDIT") && e.manager?.userId !== user.id) return { error: "القرار للمدير المباشر أو الموارد البشرية" };
  if (e.status === "TERMINATED") return { error: "انتهت خدمة الموظف" };
  if (!e.probationEnd) return { error: "لا توجد فترة تجربة مسجلة للموظف" };
  const decision = String(fd.get("decision")) as ProbationDecision;
  if (!DECISION_LABELS[decision]) return { error: "اختر القرار" };
  const notes = String(fd.get("notes") ?? "").trim().slice(0, 1000) || null;
  if (decision === "NOT_CONFIRMED" && !notes) return { error: "يرجى توضيح أسباب عدم التثبيت" };
  let newEnd: Date | null = null;
  if (decision === "EXTENDED") {
    const v = String(fd.get("newEnd") ?? "");
    newEnd = /^\d{4}-\d{2}-\d{2}$/.test(v) ? parseDateKey(v) : null;
    const err = extensionError(e.hireDate, e.probationEnd, newEnd);
    if (err) return { error: err };
  }
  await db.$transaction(async (tx) => {
    await tx.probationReview.create({ data: { employeeId: e.id, decision, newEnd, notes, decidedById: user.id } });
    if (newEnd) await tx.employee.update({ where: { id: e.id }, data: { probationEnd: newEnd } });
    if (decision === "CONFIRMED")
      await tx.employeeTask.updateMany({ where: { employeeId: e.id, kind: "ONBOARDING", done: false, title: { contains: "فترة التجربة" } }, data: { done: true, doneAt: new Date(), doneById: user.id } });
  });
  const hr = await sectionUsers("employees", "MANAGE");
  const href = `/employees/profiles/${e.id}`;
  if (decision === "CONFIRMED") {
    await notify({ to: hr, actorId: user.id, kind: "HR", href, title: `تثبيت ${e.fullName} بعد فترة التجربة` });
    if (e.userId) await notify({ to: [e.userId], actorId: user.id, kind: "HR", href: "/me", title: "تهانينا! اجتزت فترة التجربة وتم تثبيتك في وظيفتك" });
  } else if (decision === "EXTENDED") {
    await notify({ to: hr, actorId: user.id, kind: "HR", href, title: `تمديد فترة تجربة ${e.fullName} حتى ${formatDate(newEnd)}`, body: "يلزم اتفاق مكتوب مع الموظف على التمديد" });
  } else {
    await notify({ to: hr, actorId: user.id, kind: "HR", href, title: `قرار بعدم تثبيت ${e.fullName} بعد فترة التجربة`, body: "يرجى اتخاذ إجراءات إنهاء الخدمة قبل نهاية فترة التجربة" });
  }
  reval(e.id);
  return { success: `سُجّل القرار: ${DECISION_LABELS[decision].label}` };
}
