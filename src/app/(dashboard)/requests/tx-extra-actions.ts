"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatSAR, txNumber } from "@/lib/format";
import { type FormState, firstError, optionalMoney, optionalText } from "@/lib/forms";
import { countText } from "@/lib/hr";
import { notify } from "@/lib/notifications";
import { deleteStoredFile } from "@/lib/storage";
import { parseDateKey } from "@/lib/time";
import { RATING_LABELS, canSeeTx, isManagerOf, visibleTxWhere } from "@/lib/transactions";

const txCount = (n: number) => countText(n, ["معاملة واحدة", "معاملتين", "معاملات", "معاملة"]);
const txHref = (id: string) => `/requests/all/${id}`;
const refresh = (id: string) => {
  revalidatePath(txHref(id));
  revalidatePath("/requests/all");
};

async function loadTx(id: string) {
  return db.transaction.findUnique({
    where: { id },
    include: {
      stage: { select: { kind: true } },
      participants: { select: { userId: true, user: { select: { name: true } } } },
    },
  });
}

// ===== مشاركة المعاملة مع زملاء =====
// يضيف المشاركين: المسؤول عن المعاملة أو صاحب الإدارة الكاملة
export async function shareTransaction(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const tx = await loadTx(String(fd.get("id")));
  if (!tx || !canSeeTx(user, tx)) return { error: "المعاملة غير موجودة" };
  if (tx.assigneeId !== user.id && !can(user, "requests", "MANAGE")) return { error: "المشاركة للموظف المسؤول أو لصاحب الإدارة الكاملة" };
  const to = await db.user.findFirst({ where: { id: String(fd.get("userId") ?? ""), active: true }, select: { id: true, name: true } });
  if (!to) return { error: "يرجى اختيار الزميل" };
  if (to.id === tx.assigneeId) return { error: "هذا الموظف هو المسؤول عن المعاملة" };
  if (tx.participants.some((p) => p.userId === to.id)) return { error: "الزميل مشارك في المعاملة بالفعل" };
  const note = String(fd.get("note") ?? "").trim();
  await db.$transaction([
    db.txParticipant.create({ data: { transactionId: tx.id, userId: to.id, addedById: user.id } }),
    db.transactionEvent.create({
      data: { transactionId: tx.id, userId: user.id, type: "SHARE", targetUserId: to.id, note: `شارك المعاملة مع ${to.name}${note ? `\n${note}` : ""}` },
    }),
  ]);
  await notify({
    to: [to.id], actorId: user.id, kind: "TRANSACTION", href: txHref(tx.id),
    title: `أضافك ${user.name} مشاركاً في المعاملة ${txNumber(tx.number)}`, body: note || tx.title,
  });
  refresh(tx.id);
  return { success: `تمت مشاركة المعاملة مع ${to.name}` };
}

// إزالة مشارك: المسؤول أو الإدارة الكاملة، أو المشارك نفسه (زر صغير بلا رسالة)
export async function unshareTransaction(fd: FormData) {
  const user = await requireSection("requests");
  const tx = await loadTx(String(fd.get("id")));
  if (!tx || !canSeeTx(user, tx)) return;
  const userId = String(fd.get("userId") ?? "");
  const p = tx.participants.find((x) => x.userId === userId);
  if (!p) return;
  const allowed = userId === user.id || tx.assigneeId === user.id || can(user, "requests", "MANAGE");
  if (!allowed) return;
  await db.$transaction([
    db.txParticipant.delete({ where: { transactionId_userId: { transactionId: tx.id, userId } } }),
    db.transactionEvent.create({
      data: { transactionId: tx.id, userId: user.id, type: "SHARE", targetUserId: userId, note: userId === user.id ? "انسحب من المشاركة في المعاملة" : `أُزيل ${p.user.name} من المشاركين` },
    }),
  ]);
  refresh(tx.id);
}

// ===== تقييم الموظف على المعاملة =====
const ratingSchema = z.object({
  score: z.coerce.number().int().min(1, "يرجى اختيار التقييم").max(5),
  note: optionalText.refine((v) => v === null || v.length <= 1000, { message: "الملاحظة طويلة جداً" }),
});

// بعد إنجاز المعاملة: المدير المباشر للمسؤول أو صاحب الإدارة الكاملة (ولا أحد يقيّم نفسه)
export async function rateAssignee(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const tx = await loadTx(String(fd.get("id")));
  if (!tx || !canSeeTx(user, tx)) return { error: "المعاملة غير موجودة" };
  if (tx.stage.kind !== "DONE") return { error: "يكون التقييم بعد إنجاز المعاملة" };
  if (!tx.assigneeId || !(await isManagerOf(db, user, tx.assigneeId))) return { error: "التقييم للمدير المباشر أو لصاحب الإدارة الكاملة" };
  const parsed = ratingSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { score, note } = parsed.data;
  const key = { transactionId_userId: { transactionId: tx.id, userId: tx.assigneeId } };
  const existed = await db.txRating.findUnique({ where: key, select: { id: true } });
  await db.$transaction([
    db.txRating.upsert({
      where: key,
      update: { score, note, ratedById: user.id },
      create: { transactionId: tx.id, userId: tx.assigneeId, ratedById: user.id, score, note },
    }),
    db.transactionEvent.create({
      data: {
        transactionId: tx.id, userId: user.id, type: "RATING", targetUserId: tx.assigneeId,
        note: `${existed ? "عدّل تقييم" : "قيّم"} أداء الموظف: ${score} من 5 (${RATING_LABELS[score]})${note ? `\n${note}` : ""}`,
      },
    }),
  ]);
  await notify({
    to: [tx.assigneeId], actorId: user.id, kind: "TRANSACTION", href: txHref(tx.id),
    title: `قيّم ${user.name} أداءك في المعاملة ${txNumber(tx.number)}: ${RATING_LABELS[score]}`, body: note ?? tx.title,
  });
  refresh(tx.id);
  return { success: existed ? "تم تعديل التقييم" : "تم حفظ التقييم" };
}

// ===== الإسناد الخارجي لجهة أو مكتب آخر =====
const externalSchema = z.object({
  party: z.string().trim().min(2, "يرجى إدخال اسم الجهة أو المكتب").max(200),
  contact: optionalText,
  task: z.string().trim().min(3, "يرجى توضيح المطلوب من الجهة").max(2000),
  cost: optionalMoney,
  dueDate: optionalText.refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), { message: "تاريخ غير صحيح" })
    .transform((v) => (v ? parseDateKey(v) : null)),
});

export async function addExternal(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const tx = await loadTx(String(fd.get("id")));
  if (!tx || !canSeeTx(user, tx)) return { error: "المعاملة غير موجودة" };
  if (tx.stage.kind !== "OPEN") return { error: "المعاملة ليست جارية" };
  const parsed = externalSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  await db.$transaction([
    db.txExternal.create({ data: { ...d, transactionId: tx.id, createdById: user.id } }),
    db.transactionEvent.create({
      data: {
        transactionId: tx.id, userId: user.id, type: "EXTERNAL",
        note: `إسناد خارجي إلى ${d.party}: ${d.task}${d.dueDate ? `\nموعد الرد المتوقع: ${formatDate(d.dueDate)}` : ""}${d.cost ? `\nالتكلفة: ${formatSAR(d.cost)}` : ""}`,
      },
    }),
  ]);
  await notify({
    to: [tx.assigneeId, ...tx.participants.map((p) => p.userId)], actorId: user.id, kind: "TRANSACTION", href: txHref(tx.id),
    title: `أسند ${user.name} جزءاً من المعاملة ${txNumber(tx.number)} إلى ${d.party}`, body: d.task,
  });
  refresh(tx.id);
  return { success: "تم تسجيل الإسناد الخارجي" };
}

// إغلاق الإسناد الخارجي: أُنجز أو أُلغي مع النتيجة
export async function closeExternal(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const ext = await db.txExternal.findUnique({ where: { id: String(fd.get("id")) } });
  if (!ext || ext.status !== "OPEN") return { error: "الإسناد غير موجود أو مغلق" };
  const tx = await loadTx(ext.transactionId);
  if (!tx || !canSeeTx(user, tx)) return { error: "المعاملة غير موجودة" };
  const done = fd.get("decision") !== "CANCELLED";
  const result = String(fd.get("result") ?? "").trim();
  if (!done && result.length < 3) return { error: "يرجى كتابة سبب الإلغاء" };
  await db.$transaction([
    db.txExternal.update({ where: { id: ext.id }, data: { status: done ? "DONE" : "CANCELLED", result: result || null, closedById: user.id, closedAt: new Date() } }),
    db.transactionEvent.create({
      data: { transactionId: tx.id, userId: user.id, type: "EXTERNAL", note: `${done ? "أنجزت" : "أُلغي إسناد"} ${ext.party}${done ? " المطلوب" : ""}${result ? `\n${result}` : ""}` },
    }),
  ]);
  await notify({
    to: [tx.assigneeId, ...tx.participants.map((p) => p.userId)], actorId: user.id, kind: "TRANSACTION", href: txHref(tx.id),
    title: `${done ? "أُنجز" : "أُلغي"} الإسناد الخارجي (${ext.party}) في المعاملة ${txNumber(tx.number)}`, body: result || ext.task,
  });
  refresh(tx.id);
  return { success: done ? "تم تسجيل الإنجاز" : "تم الإلغاء" };
}

// ===== نقل معاملات موظف إلى زميل (الإدارة الكاملة) =====
export async function transferTransactions(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "MANAGE");
  const fromId = String(fd.get("fromId") ?? "");
  const to = await db.user.findFirst({ where: { id: String(fd.get("toId") ?? ""), active: true }, select: { id: true, name: true } });
  if (!to) return { error: "يرجى اختيار الموظف المنقول إليه" };
  if (to.id === fromId) return { error: "يرجى اختيار موظف آخر غير الموظف الحالي" };
  const ids = fd.getAll("txIds").map(String);
  if (ids.length === 0) return { error: "يرجى اختيار معاملة واحدة على الأقل" };
  const note = String(fd.get("note") ?? "").trim();
  const from = await db.user.findUnique({ where: { id: fromId }, select: { name: true } });
  if (!from) return { error: "الموظف غير موجود" };

  const txs = await db.transaction.findMany({
    where: { AND: [visibleTxWhere(user), { id: { in: ids }, assigneeId: fromId, stage: { kind: "OPEN" } }] },
    select: { id: true, number: true },
  });
  if (txs.length === 0) return { error: "لا توجد معاملات جارية قابلة للنقل" };
  await db.$transaction([
    db.transaction.updateMany({ where: { id: { in: txs.map((t) => t.id) } }, data: { assigneeId: to.id, acceptedAt: null } }),
    db.transactionEvent.createMany({
      data: txs.map((t) => ({
        transactionId: t.id, userId: user.id, type: "ASSIGN" as const, targetUserId: to.id,
        note: `نُقلت من ${from.name} إلى ${to.name}${note ? `\n${note}` : ""}`,
      })),
    }),
  ]);
  await notify({
    to: [to.id], actorId: user.id, kind: "TRANSACTION", href: "/requests/all?status=accept",
    title: txs.length === 1
      ? `نُقلت إليك المعاملة ${txNumber(txs[0].number)} من ${from.name} — بانتظار استلامك`
      : `نُقلت إليك ${txCount(txs.length)} من ${from.name} — بانتظار استلامك`,
    body: note || null,
  });
  await notify({
    to: [fromId], actorId: user.id, kind: "TRANSACTION", href: "/requests/all?assignee=me",
    title: `نُقل من عهدتك إلى ${to.name}: ${txs.length === 1 ? `المعاملة ${txNumber(txs[0].number)}` : txCount(txs.length)}`, body: note || null,
  });
  revalidatePath("/requests/all");
  revalidatePath("/requests/transfer");
  revalidatePath("/");
  return { success: `تم نقل ${txCount(txs.length)} إلى ${to.name}` };
}

// ===== حذف تعليق =====
// يُحذف التعليق النصي فقط (لا أحداث النظام ولا تغيير المرحلة): لكاتبه أو لصاحب الإدارة الكاملة، مع مرفقاته
export async function deleteComment(fd: FormData) {
  const user = await requireSection("requests");
  const ev = await db.transactionEvent.findUnique({
    where: { id: String(fd.get("eventId")) },
    include: { attachments: { select: { id: true, storageKey: true } } },
  });
  if (!ev || ev.type !== "NOTE" || ev.stageId) return;
  const tx = await loadTx(ev.transactionId);
  if (!tx || !canSeeTx(user, tx)) return;
  if (ev.userId !== user.id && !can(user, "requests", "MANAGE")) return;
  await db.$transaction([
    db.document.deleteMany({ where: { eventId: ev.id } }),
    db.transactionEvent.delete({ where: { id: ev.id } }),
  ]);
  await Promise.all(ev.attachments.map((a) => deleteStoredFile(a.storageKey).catch(() => {})));
  refresh(tx.id);
}
