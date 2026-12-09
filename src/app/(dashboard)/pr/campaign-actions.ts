"use server";

// الحملات وتقويم المحتوى: الحملة ونتائجها، والمادة بمسار اعتمادها (فكرة ← إعداد ← اعتماد ← نشر)
import type { PrContent, PrContentStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { type CurrentUser, can, requireSection, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { type FormState, firstError } from "@/lib/forms";
import { notify, sectionUsers } from "@/lib/notifications";
import { CONTENT_EDITABLE, campaignNumber, contentNumber } from "@/lib/pr";
import { savePrFiles } from "@/lib/pr-files";
import { date, num, optDate, optId, optRiyadhDateTime, reqText, text, url } from "@/lib/pr-form";
import { deleteStoredFile } from "@/lib/storage";

const PLATFORMS = ["X", "INSTAGRAM", "LINKEDIN", "TIKTOK", "SNAPCHAT", "YOUTUBE", "WHATSAPP", "WEBSITE", "PRESS", "EMAIL", "OTHER"] as const;
const TYPES = ["POST", "VIDEO", "REEL", "STORY", "ARTICLE", "PRESS_RELEASE", "DESIGN", "NEWSLETTER", "OTHER"] as const;
const platformsOf = (fd: FormData) => [...new Set(fd.getAll("platforms").map(String))].filter((p): p is (typeof PLATFORMS)[number] => (PLATFORMS as readonly string[]).includes(p));
const cPath = (id: string) => `/pr/campaigns/${id}`;
const nPath = (id: string) => `/pr/campaigns/content/${id}`;
function reval(paths: (string | null | undefined)[] = []) {
  revalidatePath("/pr/campaigns");
  revalidatePath("/pr");
  for (const p of paths) if (p) revalidatePath(p);
}

// ===== الحملة =====
const campaignSchema = z.object({
  name: reqText(3, 200, "يرجى كتابة اسم الحملة"),
  goal: text(2000),
  audience: text(500),
  startDate: date("يرجى إدخال تاريخ بداية الحملة"),
  endDate: optDate,
  budget: num("الميزانية غير صحيحة", 100_000_000),
  ownerId: optId,
});

export async function saveCampaign(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("pr", "EDIT");
  const p = campaignSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  if (p.data.endDate && p.data.endDate < p.data.startDate) return { error: "تاريخ النهاية قبل تاريخ البداية" };
  const channels = platformsOf(fd);
  const id = String(fd.get("id") ?? "");
  if (id) {
    const c = await db.prCampaign.findUnique({ where: { id } });
    if (!c || c.status === "CANCELLED") return { error: "الحملة غير متاحة" };
    await db.prCampaign.update({ where: { id }, data: { ...p.data, channels } });
    const err = await savePrFiles({ campaignId: id }, fd, user.id);
    reval([cPath(id)]);
    return err ? { error: `حُفظت البيانات، لكن: ${err}` } : { success: "تم حفظ بيانات الحملة" };
  }
  const c = await db.prCampaign.create({ data: { ...p.data, channels, ownerId: p.data.ownerId ?? user.id, createdById: user.id } });
  await savePrFiles({ campaignId: c.id }, fd, user.id);
  await notify({ to: [c.ownerId], actorId: user.id, kind: "PR", href: cPath(c.id), title: `أُسندت إليك الحملة «${c.name}» (${campaignNumber(c.number)})` });
  reval();
  redirect(cPath(c.id));
}

const resultSchema = z.object({
  id: z.string().min(1),
  results: reqText(5, 5000, "يرجى كتابة نتائج الحملة"),
  spent: num("المبلغ المصروف غير صحيح", 100_000_000),
  reach: num("عدد الوصول غير صحيح", 2_000_000_000, true),
  leads: num("عدد العملاء المحتملين غير صحيح", 1_000_000, true),
});

export async function closeCampaign(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("pr", "EDIT");
  const p = resultSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const c = await db.prCampaign.findUnique({ where: { id: p.data.id } });
  if (!c || c.status === "CANCELLED") return { error: "الحملة غير متاحة" };
  const { id, ...data } = p.data;
  await db.prCampaign.update({ where: { id }, data: { ...data, status: "DONE" } });
  const err = await savePrFiles({ campaignId: id }, fd, user.id);
  reval([cPath(id)]);
  return err ? { error: `حُفظت النتائج، لكن: ${err}` } : { success: c.status === "DONE" ? "تم تحديث النتائج" : "تم تسجيل النتائج وإغلاق الحملة" };
}

export async function cancelCampaign(fd: FormData) {
  await requireSection("pr", "EDIT");
  const c = await db.prCampaign.findUnique({ where: { id: String(fd.get("id")) } });
  if (!c || c.status === "DONE") return;
  await db.prCampaign.update({ where: { id: c.id }, data: { status: c.status === "CANCELLED" ? "PLANNED" : "CANCELLED" } });
  reval([cPath(c.id)]);
}

export async function deleteCampaign(fd: FormData) {
  await requireSection("pr", "MANAGE");
  const c = await db.prCampaign.findUnique({ where: { id: String(fd.get("id")) }, include: { files: true } });
  if (!c) return;
  await db.prCampaign.delete({ where: { id: c.id } }); // المواد تبقى في التقويم بلا حملة
  for (const f of c.files) await deleteStoredFile(f.storageKey);
  reval();
  redirect("/pr/campaigns?tab=campaigns");
}

// ===== المادة =====
const isAssignee = (user: CurrentUser, c: Pick<PrContent, "assigneeId">) => !!c.assigneeId && c.assigneeId === user.id;
const canWork = (user: CurrentUser, c: Pick<PrContent, "assigneeId">) => can(user, "pr", "EDIT") || isAssignee(user, c);
const editable = (s: PrContentStatus) => (CONTENT_EDITABLE as readonly string[]).includes(s);

const contentSchema = z.object({
  title: reqText(3, 200, "يرجى كتابة عنوان المادة"),
  type: z.enum(TYPES),
  campaignId: optId,
  publishAt: optRiyadhDateTime,
  body: text(10000),
  occasion: text(150),
  assigneeId: optId,
});

export async function saveContent(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const p = contentSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const platforms = platformsOf(fd);
  if (!platforms.length) return { error: "اختر منصة واحدة على الأقل" };
  const id = String(fd.get("id") ?? "");
  if (id) {
    const c = await db.prContent.findUnique({ where: { id } });
    if (!c || !canWork(user, c)) return { error: "لا تملك صلاحية تعديل هذه المادة" };
    const manage = can(user, "pr", "MANAGE");
    if (!(editable(c.status) || (manage && ["IN_REVIEW", "APPROVED"].includes(c.status)))) return { error: "لا يمكن تعديل المادة في حالتها الحالية" };
    // المسند إليه من خارج القسم لا يغيّر الإسناد ولا الحملة
    const data = can(user, "pr", "EDIT") ? p.data : { ...p.data, assigneeId: c.assigneeId, campaignId: c.campaignId };
    await db.prContent.update({ where: { id }, data: { ...data, platforms } });
    if (data.assigneeId && data.assigneeId !== c.assigneeId) {
      await notify({ to: [data.assigneeId], actorId: user.id, kind: "PR", href: nPath(id), title: `أُسندت إليك مادة المحتوى «${data.title}»`, body: data.publishAt ? `موعد النشر: ${formatDateTime(data.publishAt)}` : undefined });
    }
    const err = await savePrFiles({ contentId: id }, fd, user.id);
    reval([nPath(id), c.campaignId && cPath(c.campaignId), data.campaignId && cPath(data.campaignId)]);
    return err ? { error: `حُفظت المادة، لكن: ${err}` } : { success: "تم حفظ المادة" };
  }
  if (!can(user, "pr", "EDIT")) return { error: "لا تملك صلاحية إضافة محتوى" };
  const c = await db.prContent.create({ data: { ...p.data, platforms, status: p.data.body ? "DRAFT" : "IDEA", createdById: user.id } });
  await savePrFiles({ contentId: c.id }, fd, user.id);
  if (c.assigneeId) {
    await notify({ to: [c.assigneeId], actorId: user.id, kind: "PR", href: nPath(c.id), title: `أُسندت إليك مادة المحتوى «${c.title}» (${contentNumber(c.number)})`, body: c.publishAt ? `موعد النشر: ${formatDateTime(c.publishAt)}` : undefined });
  }
  reval([c.campaignId && cPath(c.campaignId)]);
  if (fd.get("stay")) return { success: "تمت إضافة المادة إلى التقويم" };
  redirect(nPath(c.id));
}

// تنقّل المادة بين الحالات — كل انتقال بصلاحيته
export async function moveContent(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const c = await db.prContent.findUnique({ where: { id: String(fd.get("id")) } });
  if (!c) return { error: "المادة غير موجودة" };
  let to = String(fd.get("to") ?? "");
  const decision = fd.get("decision");
  if (decision) to = decision === "APPROVED" ? "APPROVED" : "RETURNED";
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000) || null;
  const manage = can(user, "pr", "MANAGE");
  const edit = can(user, "pr", "EDIT");
  const work = canWork(user, c);
  const head = `«${c.title}» (${contentNumber(c.number)})`;
  const people = [c.assigneeId, c.createdById];

  switch (to) {
    case "DRAFT":
      if (!work || !["IDEA", "RETURNED"].includes(c.status)) return { error: "لا يمكن تنفيذ هذا الإجراء" };
      await db.prContent.update({ where: { id: c.id }, data: { status: "DRAFT" } });
      break;
    case "IN_REVIEW": {
      if (!work || !editable(c.status)) return { error: "لا يمكن إرسال المادة للاعتماد في حالتها الحالية" };
      if (!c.body && !(await db.prFile.count({ where: { contentId: c.id } }))) return { error: "أضف نص المادة أو أرفق التصميم قبل إرسالها للاعتماد" };
      await db.prContent.update({ where: { id: c.id }, data: { status: "IN_REVIEW", reviewNote: null } });
      await notify({ to: await sectionUsers("pr", "MANAGE"), actorId: user.id, kind: "PR", href: nPath(c.id), title: `مادة بانتظار اعتمادك: ${head}`, body: c.publishAt ? `موعد النشر: ${formatDateTime(c.publishAt)}` : undefined });
      break;
    }
    case "APPROVED":
      if (!manage || !["IN_REVIEW", "DRAFT", "IDEA", "RETURNED"].includes(c.status)) return { error: "الاعتماد لمدير العلاقات العامة" };
      await db.prContent.update({ where: { id: c.id }, data: { status: "APPROVED", reviewedById: user.id, reviewedAt: new Date(), reviewNote: note } });
      await notify({ to: people, actorId: user.id, kind: "PR", href: nPath(c.id), title: `اعتُمدت المادة ${head} للنشر`, body: note ?? undefined });
      break;
    case "RETURNED":
      if (!manage || !["IN_REVIEW", "APPROVED"].includes(c.status)) return { error: "لا يمكن إعادة المادة" };
      if (!note || note.length < 3) return { error: "يرجى كتابة ملاحظات التعديل" };
      await db.prContent.update({ where: { id: c.id }, data: { status: "RETURNED", reviewedById: user.id, reviewedAt: new Date(), reviewNote: note } });
      await notify({ to: people, actorId: user.id, kind: "PR", href: nPath(c.id), title: `أُعيدت المادة ${head} للتعديل`, body: note });
      break;
    case "PUBLISHED": {
      if (!work || c.status !== "APPROVED") return { error: "لا تُنشر إلا المادة المعتمدة" };
      const link = url.safeParse(fd.get("url") ?? "");
      if (!link.success) return { error: "رابط المنشور غير صحيح" };
      await db.prContent.update({ where: { id: c.id }, data: { status: "PUBLISHED", publishedAt: new Date(), url: link.data } });
      await notify({ to: [c.createdById, c.reviewedById], actorId: user.id, kind: "PR", href: nPath(c.id), title: `نُشرت المادة ${head}` });
      break;
    }
    case "CANCELLED":
      if (!edit || c.status === "PUBLISHED" || c.status === "CANCELLED") return { error: "لا يمكن إلغاء المادة" };
      await db.prContent.update({ where: { id: c.id }, data: { status: "CANCELLED" } });
      break;
    case "IDEA":
      if (!edit || c.status !== "CANCELLED") return { error: "لا يمكن إعادة فتح المادة" };
      await db.prContent.update({ where: { id: c.id }, data: { status: c.body ? "DRAFT" : "IDEA" } });
      break;
    default:
      return { error: "إجراء غير معروف" };
  }
  reval([nPath(c.id), c.campaignId && cPath(c.campaignId)]);
  const done: Record<string, string> = {
    DRAFT: "بدأ إعداد المادة", IN_REVIEW: "أُرسلت المادة للاعتماد", APPROVED: "تم اعتماد المادة", RETURNED: "أُعيدت المادة للتعديل",
    PUBLISHED: "تم تسجيل النشر", CANCELLED: "أُلغيت المادة", IDEA: "أُعيد فتح المادة",
  };
  return { success: done[to] };
}

const metricsSchema = z.object({
  id: z.string().min(1),
  url,
  views: num("عدد المشاهدات غير صحيح", 2_000_000_000, true),
  likes: num("عدد الإعجابات غير صحيح", 2_000_000_000, true),
  shares: num("عدد المشاركات غير صحيح", 2_000_000_000, true),
  comments: num("عدد التعليقات غير صحيح", 2_000_000_000, true),
});

export async function saveMetrics(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const p = metricsSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const c = await db.prContent.findUnique({ where: { id: p.data.id } });
  if (!c || !canWork(user, c) || c.status !== "PUBLISHED") return { error: "لا يمكن تسجيل التفاعل لهذه المادة" };
  const { id, ...data } = p.data;
  await db.prContent.update({ where: { id }, data });
  reval([nPath(id), c.campaignId && cPath(c.campaignId)]);
  return { success: "تم حفظ أرقام التفاعل" };
}

export async function deleteContent(fd: FormData) {
  const user = await requireSection("pr", "EDIT");
  const c = await db.prContent.findUnique({ where: { id: String(fd.get("id")) }, include: { files: true } });
  if (!c) return;
  if (!(can(user, "pr", "MANAGE") || (c.createdById === user.id && c.status !== "PUBLISHED"))) return;
  await db.prContent.delete({ where: { id: c.id } });
  for (const f of c.files) await deleteStoredFile(f.storageKey);
  reval([c.campaignId && cPath(c.campaignId)]);
  redirect(c.campaignId ? cPath(c.campaignId) : "/pr/campaigns?tab=content");
}
