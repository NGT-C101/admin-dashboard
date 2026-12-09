"use server";

// شكاوى العملاء: التسجيل والإسناد والمتابعة حتى الحل
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError } from "@/lib/forms";
import { notify, sectionUsers } from "@/lib/notifications";
import { optDate, optId, text } from "@/lib/pr-form";
import { COMPLAINT_SEVERITY_LABELS, COMPLAINT_SLA_DAYS, complaintCode } from "@/lib/client-service-labels";
import { DAY_MS, riyadhToday } from "@/lib/time";

const schema = z.object({
  clientId: z.string({ message: "يرجى اختيار العميل" }).min(1, "يرجى اختيار العميل"),
  companyId: optId, transactionId: optId, assigneeId: optId,
  subject: z.string({ message: "يرجى كتابة موضوع الشكوى" }).trim().min(3, "يرجى كتابة موضوع الشكوى").max(200),
  details: text(3000), channel: text(40),
  severity: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM"),
  dueAt: optDate,
});

function refresh(id: string, clientId: string) {
  revalidatePath("/clients/complaints");
  revalidatePath(`/clients/complaints/${id}`);
  revalidatePath(`/clients/directory/${clientId}`);
}

export async function createComplaint(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients", "EDIT");
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const d = p.data;
  const client = await db.client.findUnique({ where: { id: d.clientId }, select: { id: true, name: true, accountManagerId: true } });
  if (!client) return { error: "العميل غير موجود" };
  if (d.companyId && !(await db.company.findFirst({ where: { id: d.companyId, clientId: d.clientId }, select: { id: true } }))) return { error: "الشركة لا تتبع هذا العميل" };
  if (d.transactionId && !(await db.transaction.findFirst({ where: { id: d.transactionId, company: { clientId: d.clientId } }, select: { id: true } }))) return { error: "المعاملة لا تتبع هذا العميل" };
  // المسؤول الافتراضي: مدير حساب العميل، والمهلة حسب الأهمية
  const assigneeId = d.assigneeId ?? client.accountManagerId;
  const dueAt = d.dueAt ?? new Date(riyadhToday().getTime() + COMPLAINT_SLA_DAYS[d.severity] * DAY_MS);
  const c = await db.clientComplaint.create({ data: { ...d, assigneeId, dueAt, createdById: user.id } });
  const managers = await sectionUsers("clients", "MANAGE");
  await notify({
    to: [assigneeId, ...(d.severity === "HIGH" ? managers : [])], actorId: user.id, kind: "CLIENT", href: `/clients/complaints/${c.id}`,
    title: `شكوى ${complaintCode(c.number)} (${COMPLAINT_SEVERITY_LABELS[d.severity]}) من ${client.name}`, body: d.subject,
  });
  refresh(c.id, d.clientId);
  redirect(`/clients/complaints/${c.id}`);
}

const updateSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED"]),
  severity: z.enum(["LOW", "MEDIUM", "HIGH"]),
  assigneeId: optId, dueAt: optDate, resolution: text(3000),
});

export async function updateComplaint(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients", "EDIT");
  const p = updateSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const { id, ...d } = p.data;
  const old = await db.clientComplaint.findUnique({ where: { id }, include: { client: { select: { name: true } } } });
  if (!old) return { error: "الشكوى غير موجودة" };
  if (d.status === "RESOLVED" && !d.resolution) return { error: "يرجى كتابة ما تم لحل الشكوى قبل إغلاقها" };
  const resolvedAt = d.status === "RESOLVED" ? old.resolvedAt ?? new Date() : null;
  await db.clientComplaint.update({ where: { id }, data: { ...d, resolvedAt } });
  const code = complaintCode(old.number);
  if (d.assigneeId && d.assigneeId !== old.assigneeId) {
    await notify({ to: [d.assigneeId], actorId: user.id, kind: "CLIENT", href: `/clients/complaints/${id}`, title: `أُسندت إليك الشكوى ${code} من ${old.client.name}`, body: old.subject });
  }
  if (d.status === "RESOLVED" && old.status !== "RESOLVED") {
    await notify({ to: [old.createdById, old.assigneeId], actorId: user.id, kind: "CLIENT", href: `/clients/complaints/${id}`, title: `تم حل الشكوى ${code} من ${old.client.name}`, body: d.resolution });
  }
  refresh(id, old.clientId);
  return { success: "تم حفظ التحديث" };
}

export async function deleteComplaint(fd: FormData) {
  await requireSection("clients", "MANAGE");
  const c = await db.clientComplaint.findUnique({ where: { id: String(fd.get("id")) } });
  if (!c) return;
  await db.clientComplaint.delete({ where: { id: c.id } });
  refresh(c.id, c.clientId);
  redirect("/clients/complaints");
}
