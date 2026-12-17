"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { lockError } from "@/lib/period-lock";
import { formatSAR, txNumber } from "@/lib/format";
import { type FormState, firstError } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { date, num, text } from "@/lib/pr-form";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { canSeeTx, pickAssignee } from "@/lib/transactions";
import { REPLY_CATEGORY, firstRun } from "@/lib/tx-finance";
import { serviceDefaults } from "@/lib/tx-workflow";
import { logTxChanges } from "@/lib/tx-changes";
import { riyadhToday } from "@/lib/time";
import { nextTxNumber } from "@/lib/tx-number";
import { txRefWhere } from "@/lib/tx-number";

const href = (id: string) => `/requests/all/${id}`;
const refresh = (id: string) => {
  revalidatePath(href(id));
  revalidatePath("/requests/all");
};

async function editableTx(id: string) {
  const user = await requireSection("requests", "EDIT");
  const tx = await db.transaction.findUnique({
    where: { id }, include: { stage: { select: { kind: true } }, participants: { select: { userId: true } } },
  });
  return { user, tx: tx && canSeeTx(user, tx) ? tx : null };
}

// ===== سداد الرسوم الحكومية =====
const paySchema = z.object({
  amount: num("يرجى إدخال مبلغ صحيح", 10_000_000).refine((v) => v !== null && v > 0, "يرجى إدخال المبلغ"),
  sadadNo: text(60),
  paidAt: date("يرجى إدخال تاريخ السداد"),
  payer: z.enum(["OFFICE", "CLIENT"]),
  note: text(500),
});

export async function addPayment(_prev: FormState, fd: FormData): Promise<FormState> {
  const { user, tx } = await editableTx(String(fd.get("id")));
  if (!tx) return { error: "المعاملة غير موجودة" };
  const parsed = paySchema.safeParse(Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string")));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const file = fd.get("receipt");
  let upload: { buf: Buffer; name: string; ext: string; mime: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_FILE_BYTES) return { error: "حجم الإيصال يتجاوز 10 ميجابايت" };
    const buf = Buffer.from(await file.arrayBuffer());
    const kind = detectType(buf);
    if (!kind) return { error: "الإيصال يجب أن يكون PDF أو صورة" };
    upload = { buf, name: file.name.slice(0, 200) || `receipt.${kind.ext}`, ext: kind.ext, mime: kind.mime };
  }
  const { amount, sadadNo, paidAt, payer, note } = parsed.data;
  const locked = payer === "OFFICE" ? await lockError(paidAt) : null; // الرسوم التي دفعها المكتب تدخل القيود
  if (locked) return { error: locked };
  const key = upload ? await saveFile(upload.buf, upload.ext) : null;
  try {
    await db.$transaction([
      db.txPayment.create({
        data: {
          transactionId: tx.id, amount: amount!, sadadNo, paidAt, payer, note, createdById: user.id,
          ...(upload && key ? { receipts: { create: { type: "OTHER", fileName: upload.name, mimeType: upload.mime, size: upload.buf.length, storageKey: key, uploadedById: user.id } } } : {}),
        },
      }),
      db.transactionEvent.create({
        data: { transactionId: tx.id, userId: user.id, note: `سُدِّدت رسوم حكومية ${formatSAR(amount)}${sadadNo ? ` (سداد ${sadadNo})` : ""} — ${payer === "OFFICE" ? "دفعها المكتب عن العميل" : "دفعها العميل"}` },
      }),
    ]);
  } catch (e) {
    if (key) await deleteStoredFile(key).catch(() => {});
    throw e;
  }
  refresh(tx.id);
  return { success: "تم تسجيل السداد" };
}

export async function toggleReimbursed(fd: FormData) {
  const user = await requireSection("requests", "EDIT");
  const p = await db.txPayment.findUnique({ where: { id: String(fd.get("id")) }, include: { transaction: { include: { participants: { select: { userId: true } } } } } });
  if (!p || !canSeeTx(user, p.transaction) || p.payer !== "OFFICE") return;
  if (p.reimbursedAt && (await lockError(p.reimbursedAt))) return; // استرداد مسجل داخل فترة مقفلة
  await db.txPayment.update({ where: { id: p.id }, data: p.reimbursedAt ? { reimbursedAt: null, bankLineId: null } : { reimbursedAt: new Date() } });
  refresh(p.transactionId);
}

export async function deletePayment(fd: FormData) {
  const user = await requireSection("requests", "MANAGE");
  const p = await db.txPayment.findUnique({ where: { id: String(fd.get("id")) }, include: { receipts: { select: { storageKey: true } } } });
  if (!p) return;
  if (p.payer === "OFFICE" && (await lockError(p.paidAt, p.reimbursedAt))) return; // داخل فترة مقفلة
  await db.$transaction([
    db.txPayment.delete({ where: { id: p.id } }),
    db.transactionEvent.create({ data: { transactionId: p.transactionId, userId: user.id, note: `حُذف سجل سداد رسوم بمبلغ ${formatSAR(p.amount)}` } }),
  ]);
  await Promise.all(p.receipts.map((r) => deleteStoredFile(r.storageKey).catch(() => {})));
  refresh(p.transactionId);
}

// ===== المعاملات الفرعية =====
export async function createChildren(_prev: FormState, fd: FormData): Promise<FormState> {
  const { user, tx } = await editableTx(String(fd.get("id")));
  if (!tx) return { error: "المعاملة غير موجودة" };
  if (tx.parentId) return { error: "لا يمكن إضافة فرعيات لمعاملة فرعية — أضفها للمعاملة الأم" };
  const ids = [...new Set(fd.getAll("serviceIds").map(String).filter(Boolean))].slice(0, 15);
  if (!ids.length) return { error: "يرجى اختيار خدمة واحدة على الأقل" };
  const services = await db.serviceType.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, govEntityId: true } });
  const firstStage = await db.stage.findFirst({ where: { active: true, kind: "OPEN" }, orderBy: { order: "asc" } });
  if (!firstStage) return { error: "لا توجد مراحل معرّفة" };
  for (const s of services) {
    const assignee = await pickAssignee(db, s.id);
    const child = await db.transaction.create({
      data: {
        number: await nextTxNumber(),
        title: s.name, companyId: tx.companyId, serviceTypeId: s.id, govEntityId: s.govEntityId, parentId: tx.id,
        priority: tx.priority, confidential: tx.confidential, stageId: firstStage.id, createdById: user.id, assigneeId: assignee?.id ?? null,
        ...(await serviceDefaults(db, s.id, null, tx.companyId)),
        events: { create: [
          { stageId: firstStage.id, note: `معاملة فرعية من ${txNumber(tx.number)} — ${tx.title}`, userId: user.id },
          ...(assignee ? [{ type: "ASSIGN" as const, userId: user.id, targetUserId: assignee.id, createdAt: new Date(Date.now() + 1000), note: `أُسندت تلقائياً إلى ${assignee.name} (${assignee.reason})` }] : []),
        ] },
      },
    });
    if (assignee) await notify({ to: [assignee.id], actorId: user.id, kind: "TRANSACTION", href: href(child.id), title: `أُسندت إليك المعاملة ${txNumber(child.number)} — بانتظار استلامك`, body: `${child.title} (فرعية من ${txNumber(tx.number)})` });
  }
  await db.transactionEvent.create({ data: { transactionId: tx.id, userId: user.id, note: `أُضيفت معاملات فرعية: ${services.map((s) => s.name).join("، ")}` } });
  refresh(tx.id);
  return { success: services.length === 1 ? "تم إنشاء المعاملة الفرعية" : `تم إنشاء ${services.length} معاملات فرعية` };
}

export async function linkParent(_prev: FormState, fd: FormData): Promise<FormState> {
  const { user, tx } = await editableTx(String(fd.get("id")));
  if (!tx) return { error: "المعاملة غير موجودة" };
  const raw = String(fd.get("parent") ?? "").trim();
  if (!raw) {
    await db.transaction.update({ where: { id: tx.id }, data: { parentId: null } });
    await logTxChanges(db, tx.id, user.id, tx, { parentId: null });
    refresh(tx.id);
    return { success: "تم فك الارتباط بالمعاملة الأم" };
  }
  const w = txRefWhere(raw);
  const parent = w ? await db.transaction.findFirst({ where: w, include: { company: { select: { clientId: true } }, participants: { select: { userId: true } }, _count: { select: { children: true } } } }) : null;
  if (!parent || !canSeeTx(user, parent)) return { error: "لم نجد معاملة بهذا الرقم" };
  if (parent.id === tx.id || parent.parentId) return { error: "المعاملة الأم يجب أن تكون معاملة رئيسية أخرى" };
  const [mine, childCount] = await Promise.all([
    db.company.findUnique({ where: { id: tx.companyId }, select: { clientId: true } }),
    db.transaction.count({ where: { parentId: tx.id } }),
  ]);
  if (mine?.clientId !== parent.company.clientId) return { error: "المعاملة الأم تتبع عميلاً آخر" };
  if (childCount) return { error: "هذه المعاملة لها فرعيات، فلا يمكن جعلها فرعية" };
  await db.transaction.update({ where: { id: tx.id }, data: { parentId: parent.id } });
  await logTxChanges(db, tx.id, user.id, tx, { parentId: parent.id });
  refresh(tx.id);
  revalidatePath(href(parent.id));
  return { success: `رُبطت بالمعاملة الأم ${txNumber(parent.number)}` };
}

// ===== المعاملات الدورية =====
const recSchema = z.object({
  title: z.string().trim().min(3, "يرجى إدخال عنوان المعاملة").max(200),
  description: text(2000),
  companyId: z.string().min(1, "يرجى اختيار الشركة"),
  serviceTypeId: text(40),
  everyMonths: z.coerce.number().int().refine((v) => [1, 2, 3, 6, 12].includes(v), "التكرار غير صحيح"),
  dayOfMonth: z.coerce.number().int().min(1, "اليوم من 1 إلى 28").max(28, "اليوم من 1 إلى 28"),
  assigneeId: text(40),
  priority: z.enum(["NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  fee: num("يرجى إدخال أتعاب صحيحة", 10_000_000),
});

export async function saveRecurring(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const parsed = recSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  if (!(await db.company.findUnique({ where: { id: d.companyId }, select: { id: true } }))) return { error: "الشركة غير موجودة" };
  const id = String(fd.get("id") ?? "");
  const data = { ...d, serviceTypeId: d.serviceTypeId || null, assigneeId: d.assigneeId || null };
  if (id) {
    const old = await db.txRecurring.findUnique({ where: { id } });
    if (!old) return { error: "غير موجودة" };
    const scheduleChanged = old.dayOfMonth !== d.dayOfMonth || old.everyMonths !== d.everyMonths;
    await db.txRecurring.update({ where: { id }, data: { ...data, ...(scheduleChanged ? { nextRunAt: firstRun(riyadhToday(), d.dayOfMonth) } : {}) } });
  } else {
    await db.txRecurring.create({ data: { ...data, nextRunAt: firstRun(riyadhToday(), d.dayOfMonth), createdById: user.id } });
  }
  revalidatePath("/requests/recurring");
  return { success: id ? "تم الحفظ" : "تمت إضافة المعاملة الدورية" };
}

export async function toggleRecurring(fd: FormData) {
  await requireSection("requests", "EDIT");
  const r = await db.txRecurring.findUnique({ where: { id: String(fd.get("id")) } });
  if (!r) return;
  // عند إعادة التفعيل يبدأ من الموعد القادم (لا تُفتح الدورات الفائتة)
  await db.txRecurring.update({ where: { id: r.id }, data: r.active ? { active: false } : { active: true, nextRunAt: firstRun(riyadhToday(), r.dayOfMonth) } });
  revalidatePath("/requests/recurring");
}

export async function deleteRecurring(fd: FormData) {
  await requireSection("requests", "MANAGE");
  await db.txRecurring.deleteMany({ where: { id: String(fd.get("id")) } });
  revalidatePath("/requests/recurring");
}

// ===== الردود الجاهزة =====
const replySchema = z.object({
  title: z.string().trim().min(2, "يرجى إدخال اسم الرد").max(80),
  body: z.string().trim().min(5, "يرجى كتابة نص الرد").max(2000),
});

export async function saveReply(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const parsed = replySchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const id = String(fd.get("id") ?? "");
  if (id) await db.messageTemplate.updateMany({ where: { id, category: REPLY_CATEGORY }, data: parsed.data });
  else await db.messageTemplate.create({ data: { ...parsed.data, category: REPLY_CATEGORY, createdById: user.id } });
  revalidatePath("/requests/replies");
  return { success: id ? "تم الحفظ" : "تمت إضافة الرد" };
}

export async function deleteReply(fd: FormData) {
  const user = await requireSection("requests", "EDIT");
  const t = await db.messageTemplate.findFirst({ where: { id: String(fd.get("id")), category: REPLY_CATEGORY } });
  if (!t || (t.createdById !== user.id && !can(user, "requests", "MANAGE"))) return;
  await db.messageTemplate.delete({ where: { id: t.id } });
  revalidatePath("/requests/replies");
}

export async function countReplyUse(id: string) {
  await requireSection("requests");
  await db.messageTemplate.updateMany({ where: { id, category: REPLY_CATEGORY }, data: { usedCount: { increment: 1 } } });
}
