"use server";

// الجهات والشراكات: الجهات، مسؤولو التواصل، الاتفاقيات (مع المرفقات)، سجل التواصل والإجراء التالي
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError, uniqueError } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { agreementNumber } from "@/lib/pr";
import { savePrFiles } from "@/lib/pr-files";
import { date, num, optDate, optEmail, optId, reqText, riyadhDateTime, text, url } from "@/lib/pr-form";
import { deleteStoredFile } from "@/lib/storage";

const KINDS = ["GOVERNMENT", "SEMI_GOV", "PRIVATE", "CHAMBER", "MEDIA", "NONPROFIT", "EDUCATION", "INTERNATIONAL", "OTHER"] as const;
const RELATIONS = ["STRATEGIC", "ACTIVE", "PROSPECT", "DORMANT"] as const;
const orgPath = (id: string) => `/pr/partnerships/${id}`;
function reval(orgId?: string) {
  revalidatePath("/pr/partnerships");
  revalidatePath("/pr");
  if (orgId) revalidatePath(orgPath(orgId));
}

// ===== الجهة =====
const orgSchema = z.object({
  name: reqText(2, 200, "يرجى كتابة اسم الجهة"),
  kind: z.enum(KINDS),
  relation: z.enum(RELATIONS),
  city: text(100), website: url, phone: text(40), email: optEmail, address: text(300), notes: text(3000),
  govEntityId: optId, ownerId: optId,
});

export async function saveOrg(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("pr", "EDIT");
  const p = orgSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const id = String(fd.get("id") ?? "");
  try {
    if (id) {
      await db.prOrg.update({ where: { id }, data: { ...p.data, active: fd.getAll("active").includes("on") } });
      reval(id);
      return { success: "تم حفظ بيانات الجهة" };
    }
    const o = await db.prOrg.create({ data: { ...p.data, createdById: user.id, ownerId: p.data.ownerId ?? user.id } });
    reval();
    redirect(orgPath(o.id));
  } catch (e) {
    const u = uniqueError(e, { name: "اسم الجهة" });
    if (u) return { error: u };
    throw e;
  }
}

export async function deleteOrg(fd: FormData) {
  await requireSection("pr", "MANAGE");
  const id = String(fd.get("id"));
  const o = await db.prOrg.findUnique({ where: { id }, include: { _count: { select: { agreements: true, events: true, mentions: true } } } });
  if (!o || o._count.agreements || o._count.events || o._count.mentions) return;
  await db.prOrg.delete({ where: { id } });
  reval();
  redirect("/pr/partnerships");
}

// ===== مسؤولو التواصل =====
const contactSchema = z.object({
  orgId: z.string().min(1),
  name: reqText(2, 150, "يرجى كتابة اسم المسؤول"),
  title: text(150), phone: text(40), email: optEmail, notes: text(1000),
});

export async function saveContact(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("pr", "EDIT");
  const p = contactSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const primary = fd.get("primary") === "on";
  const id = String(fd.get("id") ?? "");
  await db.$transaction(async (tx) => {
    if (primary) await tx.prContact.updateMany({ where: { orgId: p.data.orgId }, data: { primary: false } });
    if (id) await tx.prContact.update({ where: { id }, data: { ...p.data, primary } });
    else await tx.prContact.create({ data: { ...p.data, primary } });
  });
  reval(p.data.orgId);
  return { success: id ? "تم حفظ بيانات المسؤول" : "تمت إضافة المسؤول" };
}

export async function deleteContact(fd: FormData) {
  await requireSection("pr", "EDIT");
  const c = await db.prContact.findUnique({ where: { id: String(fd.get("id")) } });
  if (!c) return;
  await db.prContact.delete({ where: { id: c.id } });
  reval(c.orgId);
}

// ===== الاتفاقيات =====
const AGR_KINDS = ["MOU", "PARTNERSHIP", "SPONSORSHIP", "SERVICE", "MEMBERSHIP", "OTHER"] as const;
const agreementSchema = z.object({
  orgId: z.string().min(1),
  kind: z.enum(AGR_KINDS),
  title: reqText(3, 200, "يرجى كتابة عنوان الاتفاقية"),
  startDate: date("يرجى إدخال تاريخ بداية الاتفاقية"),
  endDate: optDate,
  value: num("القيمة غير صحيحة", 100_000_000),
  noticeDays: num("مدة التذكير من 1 إلى 365 يوماً", 365, true),
  benefits: text(5000),
});

export async function saveAgreement(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("pr", "EDIT");
  const p = agreementSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const d = { ...p.data, noticeDays: p.data.noticeDays || 30 };
  if (d.endDate && d.endDate < d.startDate) return { error: "تاريخ الانتهاء قبل تاريخ البداية" };
  const id = String(fd.get("id") ?? "");
  let agId = id;
  if (id) {
    const a = await db.prAgreement.findUnique({ where: { id } });
    if (!a) return { error: "الاتفاقية غير موجودة" };
    await db.prAgreement.update({ where: { id }, data: d });
  } else {
    agId = (await db.prAgreement.create({ data: { ...d, createdById: user.id } })).id;
  }
  const err = await savePrFiles({ agreementId: agId }, fd, user.id);
  reval(d.orgId);
  if (err) return { error: `حُفظت الاتفاقية، لكن: ${err}` };
  return { success: id ? "تم حفظ الاتفاقية" : "تمت إضافة الاتفاقية" };
}

export async function terminateAgreement(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("pr", "MANAGE");
  const reason = String(fd.get("reason") ?? "").trim();
  if (reason.length < 3) return { error: "يرجى كتابة سبب الإنهاء" };
  const a = await db.prAgreement.findUnique({ where: { id: String(fd.get("id")) } });
  if (!a || a.terminatedAt) return { error: "الاتفاقية غير متاحة" };
  await db.prAgreement.update({ where: { id: a.id }, data: { terminatedAt: new Date(), terminateReason: reason.slice(0, 500) } });
  reval(a.orgId);
  return { success: `تم إنهاء الاتفاقية ${agreementNumber(a.number)}` };
}

export async function deleteAgreement(fd: FormData) {
  await requireSection("pr", "MANAGE");
  const a = await db.prAgreement.findUnique({ where: { id: String(fd.get("id")) }, include: { files: true } });
  if (!a) return;
  await db.prAgreement.delete({ where: { id: a.id } });
  for (const f of a.files) await deleteStoredFile(f.storageKey);
  reval(a.orgId);
}

// ===== سجل التواصل =====
const ACT_KINDS = ["MEETING", "VISIT", "CALL", "EMAIL", "LETTER", "GIFT", "EVENT", "OTHER"] as const;
const activitySchema = z.object({
  orgId: z.string().min(1),
  kind: z.enum(ACT_KINDS),
  date: riyadhDateTime("يرجى إدخال تاريخ التواصل"),
  contactId: optId,
  summary: reqText(3, 3000, "يرجى كتابة ملخص التواصل"),
  nextAction: text(500),
  nextDate: optDate,
});

export async function addActivity(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("pr", "EDIT");
  const p = activitySchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  if (p.data.nextDate && !p.data.nextAction) return { error: "اكتب الإجراء التالي أو احذف موعده" };
  const org = await db.prOrg.findUnique({ where: { id: p.data.orgId }, select: { name: true, ownerId: true } });
  if (!org) return { error: "الجهة غير موجودة" };
  await db.prActivity.create({ data: { ...p.data, userId: user.id } });
  // يُبلَّغ مسؤول العلاقة إن سجّل غيره تواصلاً مع جهته
  await notify({ to: [org.ownerId], actorId: user.id, kind: "PR", href: orgPath(p.data.orgId), title: `تواصل جديد مع ${org.name}`, body: p.data.summary });
  reval(p.data.orgId);
  return { success: "تم تسجيل التواصل" };
}

export async function toggleNextDone(fd: FormData) {
  await requireSection("pr", "EDIT");
  const a = await db.prActivity.findUnique({ where: { id: String(fd.get("id")) } });
  if (!a) return;
  await db.prActivity.update({ where: { id: a.id }, data: { nextDone: !a.nextDone } });
  reval(a.orgId);
}

export async function deleteActivity(fd: FormData) {
  const user = await requireSection("pr", "EDIT");
  const a = await db.prActivity.findUnique({ where: { id: String(fd.get("id")) } });
  if (!a || (a.userId !== user.id && !can(user, "pr", "MANAGE"))) return;
  await db.prActivity.delete({ where: { id: a.id } });
  reval(a.orgId);
}

// ===== حذف مرفق (مشترك لكل أقسام العلاقات العامة) =====
export async function deletePrFile(fd: FormData) {
  await requireSection("pr", "EDIT");
  const f = await db.prFile.findUnique({ where: { id: String(fd.get("id")) } });
  if (!f) return;
  await db.prFile.delete({ where: { id: f.id } });
  await deleteStoredFile(f.storageKey);
  const back = String(fd.get("back") ?? "");
  if (back.startsWith("/pr/")) revalidatePath(back);
}
