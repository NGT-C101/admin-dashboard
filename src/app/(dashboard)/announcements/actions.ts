"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { MAX_FILES, audienceUserIds, canPublish, publishDue, saveAnnouncementSettings, userDepartment, visibleWhere } from "@/lib/announcements";
import { requireUser } from "@/lib/auth";
import { recordSignature } from "@/lib/signature";
import { db } from "@/lib/db";
import { type FormState, firstError } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";

const CATEGORIES = ["GENERAL", "CIRCULAR", "POLICY", "HOLIDAY", "EVENT", "CONGRATS"] as const;
// «2026-12-01T09:30» بتوقيت الرياض → Date
const riyadhLocal = (v: string) => new Date(`${v.length === 10 ? `${v}T00:00` : v}:00+03:00`);

const schema = z.object({
  title: z.string().trim().min(3, "العنوان قصير جداً").max(200),
  body: z.string().trim().min(3, "يرجى كتابة نص الإعلان").max(10000),
  category: z.enum(CATEGORIES),
  publishAt: z.string().optional(),
  expiresAt: z.string().optional(),
});

function revalAll(id?: string) {
  revalidatePath("/announcements");
  if (id) revalidatePath(`/announcements/${id}`);
  revalidatePath("/");
}

async function readForm(fd: FormData) {
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) } as const;
  const publishAt = p.data.publishAt ? riyadhLocal(p.data.publishAt) : new Date();
  const expiresAt = p.data.expiresAt ? riyadhLocal(p.data.expiresAt.length === 10 ? `${p.data.expiresAt}T23:59` : p.data.expiresAt) : null;
  if (Number.isNaN(publishAt.getTime()) || (expiresAt && Number.isNaN(expiresAt.getTime()))) return { error: "تاريخ غير صحيح" } as const;
  if (expiresAt && expiresAt <= publishAt) return { error: "تاريخ الانتهاء يجب أن يكون بعد تاريخ النشر" } as const;
  const departments = fd.getAll("departments").map(String).filter(Boolean).slice(0, 50);
  return {
    data: {
      ...p.data, publishAt, expiresAt, departments,
      urgent: fd.get("urgent") === "on", pinned: fd.get("pinned") === "on", requireAck: fd.get("requireAck") === "on",
    },
  } as const;
}

async function saveFiles(id: string, fd: FormData, existing = 0) {
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (existing + files.length > MAX_FILES) return `الحد الأقصى ${MAX_FILES} مرفقات للإعلان`;
  for (const f of files) {
    if (f.size > MAX_FILE_BYTES) return `حجم الملف «${f.name}» أكبر من 10 ميجا`;
    const buf = Buffer.from(await f.arrayBuffer());
    const kind = detectType(buf);
    if (!kind) return `نوع الملف «${f.name}» غير مدعوم (PDF أو صورة فقط)`;
    const key = await saveFile(buf, kind.ext);
    await db.announcementFile.create({ data: { announcementId: id, fileName: f.name.slice(0, 200), mimeType: kind.mime, size: f.size, storageKey: key } });
  }
  return null;
}

export async function createAnnouncement(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!canPublish(user)) return { error: "النشر لمدير النظام والموارد البشرية" };
  const r = await readForm(fd);
  if ("error" in r) return { error: r.error };
  const files = fd.getAll("files").filter((f) => f instanceof File && f.size > 0);
  if (files.length > MAX_FILES) return { error: `الحد الأقصى ${MAX_FILES} مرفقات للإعلان` };
  const a = await db.announcement.create({ data: { ...r.data, createdById: user.id } });
  const err = await saveFiles(a.id, fd);
  if (err) {
    await db.announcement.delete({ where: { id: a.id } });
    return { error: err };
  }
  await publishDue();
  revalAll();
  redirect(`/announcements/${a.id}`);
}

export async function updateAnnouncement(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!canPublish(user)) return { error: "غير مسموح" };
  const id = String(fd.get("id"));
  const a = await db.announcement.findUnique({ where: { id }, include: { _count: { select: { files: true } } } });
  if (!a || a.archivedAt) return { error: "الإعلان غير موجود" };
  const r = await readForm(fd);
  if ("error" in r) return { error: r.error };
  await db.announcement.update({ where: { id }, data: { ...r.data, ...(r.data.publishAt > new Date() && { notifiedAt: null }) } });
  const err = await saveFiles(id, fd, a._count.files);
  if (err) return { error: err };
  await publishDue();
  revalAll(id);
  return { success: "تم حفظ التعديلات" };
}

export async function deleteAnnouncementFile(fd: FormData) {
  const user = await requireUser();
  if (!canPublish(user)) return;
  const f = await db.announcementFile.findUnique({ where: { id: String(fd.get("fileId")) } });
  if (!f) return;
  await db.announcementFile.delete({ where: { id: f.id } });
  await deleteStoredFile(f.storageKey).catch(() => {});
  revalAll(f.announcementId);
}

// أرشفة (يختفي من الجميع ويبقى للناشرين في «المؤرشفة»)
export async function archiveAnnouncement(fd: FormData) {
  const user = await requireUser();
  if (!canPublish(user)) return;
  const id = String(fd.get("id"));
  const a = await db.announcement.findUnique({ where: { id } });
  if (!a) return;
  await db.announcement.update({ where: { id }, data: { archivedAt: a.archivedAt ? null : new Date() } });
  revalAll(id);
}

// تسجيل القراءة (عند فتح الإعلان)
export async function markRead(id: string) {
  const user = await requireUser();
  const dept = await userDepartment(user);
  if (!(await db.announcement.count({ where: { AND: [{ id }, visibleWhere(user, dept)] } }))) return;
  await db.announcementRead.upsert({ where: { announcementId_userId: { announcementId: id, userId: user.id } }, update: {}, create: { announcementId: id, userId: user.id } });
}

export async function acknowledge(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = String(fd.get("id"));
  const dept = await userDepartment(user);
  const a = await db.announcement.findFirst({ where: { AND: [{ id }, { requireAck: true }, visibleWhere(user, dept)] }, select: { title: true, body: true } });
  if (!a) return { error: "الإعلان غير متاح" };
  const sig = await recordSignature(user, fd, {
    kind: "ANNOUNCEMENT_ACK", refId: id, title: a.title,
    statement: `أقرّ أنا ${user.name} بأنني اطلعت على «${a.title}» وفهمت مضمونه وألتزم به.\n\n${a.body}`,
  });
  if ("error" in sig) return { error: sig.error };
  const now = new Date();
  await db.announcementRead.upsert({
    where: { announcementId_userId: { announcementId: id, userId: user.id } },
    update: { ackAt: now }, create: { announcementId: id, userId: user.id, ackAt: now },
  });
  revalAll(id);
  return { success: "تم الإقرار بالاطلاع وتوقيعه ✅" };
}

// 👏 تهنئة (تبديل)
export async function toggleCheer(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("id"));
  const dept = await userDepartment(user);
  if (!(await db.announcement.count({ where: { AND: [{ id }, visibleWhere(user, dept)] } }))) return;
  const r = await db.announcementRead.findUnique({ where: { announcementId_userId: { announcementId: id, userId: user.id } } });
  const cheeredAt = r?.cheeredAt ? null : new Date();
  await db.announcementRead.upsert({
    where: { announcementId_userId: { announcementId: id, userId: user.id } },
    update: { cheeredAt }, create: { announcementId: id, userId: user.id, cheeredAt },
  });
  revalAll(id);
}

// تذكير من لم يُقرّ بعد
export async function remindPending(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!canPublish(user)) return { error: "غير مسموح" };
  const a = await db.announcement.findUnique({ where: { id: String(fd.get("id")) }, include: { reads: { where: { ackAt: { not: null } }, select: { userId: true } } } });
  if (!a || !a.requireAck) return { error: "الإعلان لا يتطلب إقراراً" };
  const acked = new Set(a.reads.map((r) => r.userId));
  const to = (await audienceUserIds(a.departments)).filter((id) => !acked.has(id) && id !== user.id);
  if (!to.length) return { success: "أقرّ الجميع بالاطلاع ✅" };
  await notify({ to, actorId: user.id, kind: "ANNOUNCEMENT", href: `/announcements/${a.id}`, title: `تذكير: يرجى الاطلاع والإقرار — ${a.title}` });
  return { success: `تم إرسال التذكير إلى ${to.length}` };
}

export async function updateAnnouncementSettings(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!canPublish(user)) return { error: "غير مسموح" };
  await saveAnnouncementSettings({ welcome: fd.get("welcome") === "on", anniversary: fd.get("anniversary") === "on", birthday: fd.get("birthday") === "on" });
  revalidatePath("/announcements");
  return { success: "تم حفظ إعدادات التهاني التلقائية" };
}
