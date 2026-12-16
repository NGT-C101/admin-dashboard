"use server";

// الإسناد بين الإدارات: تحويل المعاملة أو طلب داخلي — إنشاء، استلام من الوارد، توجيه لعضو، رد بالنتيجة، اعتذار، إلغاء
import { revalidatePath } from "next/cache";
import { can, requireSection, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { txNumber } from "@/lib/format";
import { type FormState } from "@/lib/forms";
import { handoffNumber } from "@/lib/handoff-labels";
import { RESULT_DOC, actsOnHandoff, handoffHref, managesHandoff, openHandoff, orgScope } from "@/lib/handoffs";
import { notify, sectionUsers } from "@/lib/notifications";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { parseDateKey, riyadhToday } from "@/lib/time";
import { canAssign, canSeeTx } from "@/lib/transactions";

const txHref = (id: string) => `/requests/all/${id}`;
function refresh(txId: string, hId?: string) {
  revalidatePath(txHref(txId));
  revalidatePath("/handoffs");
  if (hId) revalidatePath(handoffHref(hId));
  revalidatePath("/today");
}

type Saved = { name: string; mime: string; size: number; key: string };
async function readFiles(fd: FormData): Promise<{ files: Saved[] } | { error: string }> {
  const list = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (list.length > 5) return { error: "الحد الأقصى 5 مرفقات" };
  const out: Saved[] = [];
  for (const f of list) {
    if (f.size > MAX_FILE_BYTES) return { error: `حجم «${f.name}» يتجاوز 10 ميجابايت` };
    const buf = Buffer.from(await f.arrayBuffer());
    const kind = detectType(buf);
    if (!kind) return { error: `«${f.name}»: المرفق يجب أن يكون PDF أو صورة` };
    out.push({ name: f.name.slice(0, 200) || `file.${kind.ext}`, mime: kind.mime, size: buf.length, key: await saveFile(buf, kind.ext) });
  }
  return { files: out };
}
const dropFiles = (fs: Saved[]) => Promise.all(fs.map((f) => deleteStoredFile(f.key).catch(() => {})));

// عضو الإدارة المستهدفة صاحب حساب نشط
async function memberOf(userId: string, sectionId: string, unitId: string | null) {
  const sec = await db.orgSection.findUnique({ where: { id: sectionId }, select: { name: true } });
  if (!sec) return false;
  const e = await db.employee.findFirst({
    where: {
      userId, status: { not: "TERMINATED" }, user: { active: true },
      ...(unitId ? { orgUnitId: unitId } : { OR: [{ orgUnit: { sectionId } }, { orgDepartment: sec.name }] }),
    },
    select: { id: true },
  });
  return !!e;
}

// نقل المسؤولية فعلياً (التحويل): المسؤول الجديد يستلم بتعهد
async function applyTransfer(tx: { id: string; number: number; assignee: { name: string } | null }, to: { id: string; name: string }, actorId: string, handoffId: string, note: string) {
  await db.$transaction([
    db.transaction.update({ where: { id: tx.id }, data: { assigneeId: to.id, acceptedAt: null } }),
    db.txChange.create({ data: { transactionId: tx.id, userId: actorId, field: "assigneeId", oldValue: tx.assignee?.name ?? null, newValue: to.name } }),
    db.txHandoff.update({ where: { id: handoffId }, data: { assigneeId: to.id, status: "DONE", claimedAt: new Date(), closedAt: new Date(), closedById: actorId, result: note } }),
    db.transactionEvent.create({ data: { transactionId: tx.id, userId: actorId, type: "ASSIGN", targetUserId: to.id, note: `${tx.assignee ? `أُسندت من ${tx.assignee.name} إلى` : "أُسندت إلى"} ${to.name}` } }),
  ]);
  await notify({ to: [to.id], actorId, kind: "TRANSACTION", href: txHref(tx.id), title: `أُسندت إليك المعاملة ${txNumber(tx.number)} — بانتظار استلامك`, body: note });
}

export async function createHandoff(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("requests", "EDIT");
  const tx = await db.transaction.findUnique({
    where: { id: String(fd.get("id") ?? "") },
    select: { id: true, number: true, title: true, confidential: true, assigneeId: true, stage: { select: { kind: true } }, assignee: { select: { name: true } }, participants: { select: { userId: true } } },
  });
  if (!tx || !canSeeTx(user, tx)) return { error: "المعاملة غير موجودة" };
  if (tx.stage.kind !== "OPEN") return { error: "المعاملة ليست جارية" };
  const kind = fd.get("kind") === "TRANSFER" ? "TRANSFER" as const : "REQUEST" as const;
  const sectionId = String(fd.get("sectionId") ?? "");
  const unitId = String(fd.get("unitId") ?? "") || null;
  const assigneeId = String(fd.get("assigneeId") ?? "") || null;
  const task = String(fd.get("task") ?? "").trim().slice(0, 2000) || null;
  const dueRaw = String(fd.get("dueDate") ?? "");
  if (!(await db.orgSection.findUnique({ where: { id: sectionId }, select: { id: true } }))) return { error: "يرجى اختيار القسم" };
  if (unitId && !(await db.orgUnit.findFirst({ where: { id: unitId, sectionId }, select: { id: true } }))) return { error: "الإدارة لا تتبع القسم المختار" };
  if (kind === "REQUEST" && (!task || task.length < 3)) return { error: "يرجى كتابة المطلوب من الإدارة" };
  if (dueRaw && !/^\d{4}-\d{2}-\d{2}$/.test(dueRaw)) return { error: "تاريخ غير صحيح" };
  const dueDate = dueRaw ? parseDateKey(dueRaw) : null;
  if (dueDate && dueDate < riyadhToday()) return { error: "موعد الإنجاز لا يكون في الماضي" };

  let to: { id: string; name: string } | null = null;
  if (assigneeId) {
    to = await db.user.findFirst({ where: { id: assigneeId, active: true }, select: { id: true, name: true } });
    if (!to || !(await memberOf(to.id, sectionId, unitId))) return { error: "الموظف ليس من الإدارة المختارة" };
  }
  if (kind === "TRANSFER") {
    if (!canAssign(user, tx)) return { error: "ليست لديك صلاحية تحويل هذه المعاملة" };
    if (to?.id === tx.assigneeId) return { error: "المعاملة مسندة لهذا الموظف بالفعل" };
    if (to && !(await sectionUsers("requests", "EDIT")).includes(to.id)) return { error: `${to.name} ليست لديه صلاحية العمل على المعاملات — اختر «طلب داخلي» بدلاً من التحويل` };
    if (await db.txHandoff.findFirst({ where: { transactionId: tx.id, kind: "TRANSFER", status: "OPEN" }, select: { id: true } })) return { error: "يوجد تحويل مفتوح لهذه المعاملة — ألغه أولاً" };
  }
  const up = await readFiles(fd);
  if ("error" in up) return { error: up.error };
  try {
    const h = await openHandoff({ tx, kind, sectionId, unitId, assigneeId: to?.id ?? null, task, dueDate, actorId: user.id, actorName: user.name, files: up.files });
    if (kind === "TRANSFER" && to) await applyTransfer(tx, to, user.id, h.id, task ?? "تحويل مباشر");
  } catch (e) {
    await dropFiles(up.files);
    throw e;
  }
  refresh(tx.id);
  return { success: kind === "TRANSFER" ? (to ? `تم تحويل المعاملة إلى ${to.name}` : "تم التحويل لوارد الإدارة") : "تم إرسال الطلب للإدارة" };
}

async function loadHandoff(id: string) {
  return db.txHandoff.findUnique({
    where: { id },
    include: {
      section: { select: { name: true } }, unit: { select: { name: true } },
      transaction: { select: { id: true, number: true, title: true, assigneeId: true, stage: { select: { kind: true } }, assignee: { select: { name: true } } } },
    },
  });
}

// استلام من وارد الإدارة (بلا موظف محدد)
export async function claimHandoff(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const h = await loadHandoff(String(fd.get("id") ?? ""));
  if (!h || h.status !== "OPEN") return { error: "الإسناد غير موجود أو مغلق" };
  const s = await orgScope(user.employeeId);
  if (h.assigneeId || !actsOnHandoff(user, s, h)) return { error: "لا يمكنك استلام هذا الإسناد" };
  if (h.kind === "TRANSFER") {
    if (!can(user, "requests", "EDIT")) return { error: "استلام المعاملة يتطلب صلاحية العمل على المعاملات" };
    if (h.transaction.stage.kind !== "OPEN") return { error: "المعاملة لم تعد جارية" };
    await applyTransfer(h.transaction, { id: user.id, name: user.name }, user.id, h.id, `استلمها ${user.name} من وارد ${h.unit?.name ?? h.section.name}`);
  } else {
    await db.$transaction([
      db.txHandoff.update({ where: { id: h.id }, data: { assigneeId: user.id, claimedAt: new Date() } }),
      db.transactionEvent.create({ data: { transactionId: h.transactionId, userId: user.id, type: "HANDOFF", note: `استلم ${user.name} الطلب ${handoffNumber(h.number)} (${h.unit?.name ?? h.section.name})` } }),
    ]);
  }
  await notify({ to: [h.createdById], actorId: user.id, kind: "TRANSACTION", href: handoffHref(h.id), title: `${user.name} استلم ${h.kind === "TRANSFER" ? "المعاملة المحوّلة" : "طلبك"} ${handoffNumber(h.number)}`, body: h.transaction.title });
  refresh(h.transactionId, h.id);
  return { success: h.kind === "TRANSFER" ? "استلمت المعاملة — أكمل الاستلام بتعهد من صفحتها" : "تم الاستلام" };
}

// مدير الإدارة يوجّه الإسناد لعضو فيها (أو يعيد توجيهه)
export async function routeHandoff(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const h = await loadHandoff(String(fd.get("id") ?? ""));
  if (!h || h.status !== "OPEN") return { error: "الإسناد غير موجود أو مغلق" };
  const s = await orgScope(user.employeeId);
  if (!managesHandoff(user, s, h)) return { error: "التوجيه لمدير الإدارة فقط" };
  const to = await db.user.findFirst({ where: { id: String(fd.get("assigneeId") ?? ""), active: true }, select: { id: true, name: true } });
  if (!to || !(await memberOf(to.id, h.sectionId, h.unitId))) return { error: "يرجى اختيار موظف من الإدارة" };
  if (to.id === h.assigneeId) return { error: "مسند لهذا الموظف بالفعل" };
  if (h.kind === "TRANSFER") {
    if (!(await sectionUsers("requests", "EDIT")).includes(to.id)) return { error: `${to.name} ليست لديه صلاحية العمل على المعاملات` };
    if (h.transaction.stage.kind !== "OPEN") return { error: "المعاملة لم تعد جارية" };
    await applyTransfer(h.transaction, to, user.id, h.id, `وجّهها ${user.name} من وارد ${h.unit?.name ?? h.section.name}`);
  } else {
    await db.$transaction([
      db.txHandoff.update({ where: { id: h.id }, data: { assigneeId: to.id, claimedAt: new Date() } }),
      db.transactionEvent.create({ data: { transactionId: h.transactionId, userId: user.id, type: "HANDOFF", targetUserId: to.id, note: `وجّه ${user.name} الطلب ${handoffNumber(h.number)} إلى ${to.name}` } }),
    ]);
    await notify({ to: [to.id], actorId: user.id, kind: "TRANSACTION", href: handoffHref(h.id), title: `وجّه إليك ${user.name} الطلب ${handoffNumber(h.number)} على المعاملة ${txNumber(h.transaction.number)}`, body: h.task ?? h.transaction.title });
  }
  refresh(h.transactionId, h.id);
  return { success: `تم التوجيه إلى ${to.name}` };
}

// الرد على الطلب الداخلي: أُنجز (مع النتيجة والمرفقات) أو اعتذار مع السبب
export async function answerHandoff(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const h = await loadHandoff(String(fd.get("id") ?? ""));
  if (!h || h.status !== "OPEN") return { error: "الإسناد غير موجود أو مغلق" };
  const s = await orgScope(user.employeeId);
  if (!actsOnHandoff(user, s, h)) return { error: "لا يمكنك الرد على هذا الإسناد" };
  const reject = fd.get("decision") === "REJECTED";
  if (h.kind === "TRANSFER" && !reject) return { error: "التحويل يُغلق باستلام المعاملة" };
  const result = String(fd.get("result") ?? "").trim().slice(0, 2000);
  if (result.length < 3) return { error: reject ? "يرجى كتابة سبب الاعتذار" : "يرجى كتابة النتيجة" };
  const up = await readFiles(fd);
  if ("error" in up) return { error: up.error };
  try {
    await db.$transaction([
      db.txHandoff.update({
        where: { id: h.id },
        data: {
          status: reject ? "REJECTED" : "DONE", result, closedAt: new Date(), closedById: user.id, assigneeId: h.assigneeId ?? user.id,
          documents: up.files.length ? { create: up.files.map((f) => ({ type: "OTHER" as const, title: RESULT_DOC, fileName: f.name, mimeType: f.mime, size: f.size, storageKey: f.key, uploadedById: user.id })) } : undefined,
        },
      }),
      db.transactionEvent.create({
        data: { transactionId: h.transactionId, userId: user.id, type: "HANDOFF", note: `${reject ? "اعتذرت" : "أنجزت"} ${h.unit?.name ?? h.section.name} ${h.kind === "TRANSFER" ? "عن التحويل" : `الطلب ${handoffNumber(h.number)}`}\n${result}${up.files.length ? `\n(${up.files.length} مرفق في صفحة الطلب)` : ""}` },
      }),
    ]);
  } catch (e) {
    await dropFiles(up.files);
    throw e;
  }
  await notify({
    to: [h.createdById, h.transaction.assigneeId], actorId: user.id, kind: "TRANSACTION", href: handoffHref(h.id),
    title: `${reject ? "اعتذار" : "أُنجز"}: ${h.kind === "TRANSFER" ? "تحويل" : "طلب"} ${handoffNumber(h.number)} (${h.unit?.name ?? h.section.name}) — المعاملة ${txNumber(h.transaction.number)}`, body: result,
  });
  refresh(h.transactionId, h.id);
  return { success: reject ? "تم تسجيل الاعتذار" : "تم تسجيل الإنجاز" };
}

// إلغاء من الطالب أو مسؤول المعاملة أو صاحب الإدارة الكاملة
export async function cancelHandoff(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const h = await loadHandoff(String(fd.get("id") ?? ""));
  if (!h || h.status !== "OPEN") return { error: "الإسناد غير موجود أو مغلق" };
  if (!(h.createdById === user.id || h.transaction.assigneeId === user.id || can(user, "requests", "MANAGE"))) return { error: "الإلغاء لطالب الإسناد أو مسؤول المعاملة" };
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 500) || null;
  await db.$transaction([
    db.txHandoff.update({ where: { id: h.id }, data: { status: "CANCELLED", result: reason, closedAt: new Date(), closedById: user.id } }),
    db.transactionEvent.create({ data: { transactionId: h.transactionId, userId: user.id, type: "HANDOFF", note: `أُلغي ${h.kind === "TRANSFER" ? "التحويل" : "الطلب"} ${handoffNumber(h.number)} إلى ${h.unit?.name ?? h.section.name}${reason ? `\n${reason}` : ""}` } }),
  ]);
  await notify({ to: [h.assigneeId], actorId: user.id, kind: "TRANSACTION", href: handoffHref(h.id), title: `أُلغي ${handoffNumber(h.number)} على المعاملة ${txNumber(h.transaction.number)}`, body: reason ?? h.task ?? undefined });
  refresh(h.transactionId, h.id);
  return { success: "تم الإلغاء" };
}
