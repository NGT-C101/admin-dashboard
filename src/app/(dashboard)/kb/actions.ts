"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { kbNumber, nextReview, parseTags, REVIEW_OPTIONS } from "@/lib/kb";
import { canEditKb, isKbEditor, kbDepartments, kbEditors } from "@/lib/kb-server";
import { notify } from "@/lib/notifications";
import { riyadhToday } from "@/lib/time";

const refresh = (id?: string) => {
  revalidatePath("/kb");
  if (id) revalidatePath(`/kb/${id}`);
};
const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max) || null;
const MAX_BODY = 30_000;

async function fields(fd: FormData) {
  const depts = new Set(await kbDepartments());
  const review = Number(fd.get("reviewEvery") ?? 0);
  const categoryId = str(fd, "categoryId", 40);
  return {
    title: str(fd, "title", 160),
    summary: str(fd, "summary", 300),
    body: String(fd.get("body") ?? "").replace(/\r/g, "").trim().slice(0, MAX_BODY),
    tags: parseTags(String(fd.get("tags") ?? "")),
    departments: fd.getAll("departments").map(String).filter((d) => depts.has(d)),
    reviewEvery: (REVIEW_OPTIONS as readonly number[]).includes(review) && review > 0 ? review : null,
    categoryId: categoryId && (await db.kbCategory.findUnique({ where: { id: categoryId }, select: { id: true } })) ? categoryId : null,
    intent: String(fd.get("intent") ?? "draft"),
  };
}

// إرسال للمراجعة: يُشعَر المحررون (عدا الكاتب) بعنوان عام
async function askReview(id: string, number: number, actorId: string) {
  const to = (await kbEditors()).filter((u) => u !== actorId);
  if (to.length) await notify({ to, actorId, kind: "KNOWLEDGE", href: `/kb/${id}`, title: `مقال بانتظار المراجعة والنشر: ${kbNumber(number)}` });
}

export async function createArticle(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const f = await fields(fd);
  if (!f.title) return { error: "اكتب عنوان المقال" };
  if (f.body.length < 20) return { error: "اكتب محتوى المقال (20 حرفاً على الأقل)" };
  const editor = isKbEditor(user);
  const publish = editor && f.intent === "publish";
  const status = publish ? "PUBLISHED" : f.intent === "submit" ? "IN_REVIEW" : "DRAFT";
  const today = riyadhToday();
  const a = await db.kbArticle.create({
    data: {
      title: f.title, summary: f.summary, body: f.body, tags: f.tags, departments: f.departments, categoryId: f.categoryId,
      reviewEvery: f.reviewEvery, status, authorId: user.id, updatedById: user.id,
      ...(publish ? { publishedAt: new Date(), reviewDue: nextReview(today, f.reviewEvery) } : {}),
    },
    select: { id: true, number: true },
  });
  if (status === "IN_REVIEW") await askReview(a.id, a.number, user.id);
  refresh();
  redirect(`/kb/${a.id}`);
}

export async function updateArticle(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  const cur = await db.kbArticle.findUnique({ where: { id } });
  if (!cur || !canEditKb(user, cur)) return { error: "لا يمكنك تعديل هذا المقال" };
  const f = await fields(fd);
  if (!f.title) return { error: "اكتب عنوان المقال" };
  if (f.body.length < 20) return { error: "اكتب محتوى المقال (20 حرفاً على الأقل)" };
  const editor = isKbEditor(user);
  const note = str(fd, "note", 200);
  const changed = cur.title !== f.title || cur.body !== f.body;
  // المنشور يبقى منشوراً عند تعديل المحرر؛ الكاتب غير المحرر يختار مسودة أو مراجعة
  let status = cur.status;
  if (cur.status === "DRAFT" || cur.status === "IN_REVIEW") {
    status = editor && f.intent === "publish" ? "PUBLISHED" : f.intent === "submit" || (f.intent === "publish" && !editor) ? "IN_REVIEW" : "DRAFT";
  }
  const today = riyadhToday();
  const nowPublished = status === "PUBLISHED" && cur.status !== "PUBLISHED";
  await db.$transaction(async (tx) => {
    // نحفظ النسخة السابقة من المقال المنشور قبل تغييره
    if (cur.status === "PUBLISHED" && changed) await tx.kbRevision.create({ data: { articleId: id, title: cur.title, body: cur.body, editorId: user.id, note } });
    await tx.kbArticle.update({
      where: { id },
      data: {
        title: f.title!, summary: f.summary, body: f.body, tags: f.tags, departments: f.departments, categoryId: f.categoryId,
        reviewEvery: f.reviewEvery, status, updatedById: user.id,
        ...(nowPublished ? { publishedAt: new Date(), reviewDue: nextReview(today, f.reviewEvery) } : {}),
        ...(!nowPublished && status === "PUBLISHED" && f.reviewEvery !== cur.reviewEvery ? { reviewDue: nextReview(today, f.reviewEvery) } : {}),
      },
    });
  });
  if (status === "IN_REVIEW" && cur.status !== "IN_REVIEW") await askReview(id, cur.number, user.id);
  if (nowPublished && cur.authorId !== user.id) {
    await notify({ to: [cur.authorId], actorId: user.id, kind: "KNOWLEDGE", href: `/kb/${id}`, title: `نُشر مقالك ${kbNumber(cur.number)} في قاعدة المعرفة` });
  }
  refresh(id);
  redirect(`/kb/${id}`);
}

// إجراءات الحالة للمحرر: نشر، إعادة للكاتب، أرشفة، استعادة
export async function setArticleStatus(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!isKbEditor(user)) return { error: "للمحررين فقط" };
  const id = String(fd.get("id") ?? "");
  const to = String(fd.get("to") ?? "");
  const a = await db.kbArticle.findUnique({ where: { id }, select: { id: true, number: true, status: true, authorId: true, reviewEvery: true } });
  if (!a) return { error: "المقال غير موجود" };
  const note = str(fd, "note", 300);
  const today = riyadhToday();
  if (to === "PUBLISHED") {
    if (a.status === "PUBLISHED") return { error: "المقال منشور" };
    await db.kbArticle.update({ where: { id }, data: { status: "PUBLISHED", publishedAt: new Date(), reviewDue: nextReview(today, a.reviewEvery), updatedById: user.id } });
    if (a.authorId !== user.id) await notify({ to: [a.authorId], actorId: user.id, kind: "KNOWLEDGE", href: `/kb/${id}`, title: `نُشر مقالك ${kbNumber(a.number)} في قاعدة المعرفة` });
  } else if (to === "DRAFT") {
    if (a.status !== "IN_REVIEW") return { error: "الإعادة للكاتب تكون للمقال المرسل للمراجعة" };
    if (!note) return { error: "اكتب ملاحظاتك للكاتب" };
    await db.kbArticle.update({ where: { id }, data: { status: "DRAFT", updatedById: user.id } });
    if (a.authorId !== user.id) await notify({ to: [a.authorId], actorId: user.id, kind: "KNOWLEDGE", href: `/kb/${id}`, title: `أُعيد مقالك ${kbNumber(a.number)} بملاحظات`, body: note });
  } else if (to === "ARCHIVED") {
    await db.kbArticle.update({ where: { id }, data: { status: "ARCHIVED", pinned: false, updatedById: user.id } });
  } else if (to === "RESTORE") {
    if (a.status !== "ARCHIVED") return { error: "المقال غير مؤرشف" };
    await db.kbArticle.update({ where: { id }, data: { status: "PUBLISHED", reviewDue: nextReview(today, a.reviewEvery), updatedById: user.id } });
  } else return { error: "إجراء غير معروف" };
  refresh(id);
  return { success: "تم" };
}

export async function togglePin(fd: FormData) {
  const user = await requireUser();
  if (!isKbEditor(user)) return;
  const id = String(fd.get("id") ?? "");
  const a = await db.kbArticle.findUnique({ where: { id }, select: { pinned: true, status: true } });
  if (!a || a.status !== "PUBLISHED") return;
  await db.kbArticle.update({ where: { id }, data: { pinned: !a.pinned } });
  refresh(id);
}

// تأكيد أن المقال ما زال صحيحاً: يُحدَّد موعد المراجعة التالي
export async function markReviewed(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  const a = await db.kbArticle.findUnique({ where: { id }, select: { authorId: true, status: true, reviewEvery: true } });
  if (!a || a.status !== "PUBLISHED" || !(isKbEditor(user) || a.authorId === user.id)) return { error: "لا يمكنك مراجعة هذا المقال" };
  await db.kbArticle.update({ where: { id }, data: { reviewDue: nextReview(riyadhToday(), a.reviewEvery), updatedById: user.id } });
  refresh(id);
  return { success: "سُجّلت المراجعة وحُدّد الموعد التالي" };
}

export async function restoreRevision(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!isKbEditor(user)) return { error: "للمحررين فقط" };
  const r = await db.kbRevision.findUnique({ where: { id: String(fd.get("revisionId") ?? "") }, include: { article: true } });
  if (!r) return { error: "النسخة غير موجودة" };
  const a = r.article;
  await db.$transaction([
    db.kbRevision.create({ data: { articleId: a.id, title: a.title, body: a.body, editorId: user.id, note: "قبل استرجاع نسخة سابقة" } }),
    db.kbArticle.update({ where: { id: a.id }, data: { title: r.title, body: r.body, updatedById: user.id } }),
  ]);
  refresh(a.id);
  return { success: "استُرجعت النسخة" };
}

export async function deleteArticle(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  const a = await db.kbArticle.findUnique({ where: { id }, select: { authorId: true, status: true } });
  if (!a) return;
  // المحرر يحذف أي مقال؛ الكاتب يحذف مسودته فقط
  if (!(isKbEditor(user) || (a.authorId === user.id && a.status === "DRAFT"))) return;
  await db.kbArticle.delete({ where: { id } });
  refresh();
  redirect("/kb");
}

// «هل أفادك المقال؟» — تقييم واحد لكل موظف يمكن تغييره؛ «لا» مع ملاحظة تُبلّغ الكاتب
export async function rateArticle(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  const helpful = fd.get("helpful") === "1";
  const comment = helpful ? null : str(fd, "comment", 500);
  const a = await db.kbArticle.findUnique({ where: { id }, select: { id: true, number: true, status: true, authorId: true } });
  if (!a || a.status !== "PUBLISHED") return { error: "المقال غير متاح" };
  await db.kbFeedback.upsert({
    where: { articleId_userId: { articleId: id, userId: user.id } },
    create: { articleId: id, userId: user.id, helpful, comment },
    update: { helpful, comment },
  });
  if (!helpful && comment && a.authorId !== user.id) {
    await notify({ to: [a.authorId], actorId: user.id, kind: "KNOWLEDGE", href: `/kb/${id}#feedback`, title: `ملاحظة على مقالك ${kbNumber(a.number)}: يحتاج تحسيناً` });
  }
  refresh(id);
  return { success: "شكراً، وصل تقييمك" };
}

// ===== التصنيفات (المحررون) =====
export async function saveCategory(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!isKbEditor(user)) return { error: "للمحررين فقط" };
  const id = str(fd, "id", 40);
  const name = str(fd, "name", 60);
  const order = Math.max(0, Math.min(999, Number(fd.get("order") ?? 0) || 0));
  if (!name) return { error: "اكتب اسم التصنيف" };
  const dup = await db.kbCategory.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
  if (dup) return { error: "يوجد تصنيف بهذا الاسم" };
  if (id) await db.kbCategory.update({ where: { id }, data: { name, order } });
  else await db.kbCategory.create({ data: { name, order } });
  refresh();
  return { success: "حُفظ التصنيف" };
}

export async function deleteCategory(fd: FormData) {
  const user = await requireUser();
  if (!isKbEditor(user)) return;
  const id = String(fd.get("id") ?? "");
  await db.kbCategory.delete({ where: { id } }).catch(() => null); // المقالات تبقى بلا تصنيف
  refresh();
}
