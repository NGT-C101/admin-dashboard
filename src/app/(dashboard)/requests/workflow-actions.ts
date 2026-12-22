"use server";

import { isBatchPath } from "@/lib/tx-batch";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import { type FormState, firstError } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { text } from "@/lib/pr-form";
import { awaitingAcceptance, canSeeTx, isParticipant, visibleTxWhere } from "@/lib/transactions";
import { daysAr, resumeData, serviceDefaults, stageBlock } from "@/lib/tx-workflow";
import { parsePath, stepToggleBlock } from "@/lib/tx-path";
import { runRules } from "@/lib/tx-rules";
import { logTxChanges } from "@/lib/tx-changes";
import { readTemplates } from "@/lib/handoff-labels";

const href = (id: string) => `/requests/all/${id}`;
const refresh = (id: string) => {
  revalidatePath(href(id));
  revalidatePath("/requests/all");
  revalidatePath("/requests/tracking");
};

async function editableTx(id: string) {
  const user = await requireSection("requests", "EDIT");
  const tx = await db.transaction.findUnique({
    where: { id }, include: { stage: { select: { kind: true } }, participants: { select: { userId: true } } },
  });
  if (!tx || !canSeeTx(user, tx)) return { user, tx: null };
  return { user, tx };
}

// ===== بانتظار العميل: يتوقف احتساب التأخير والتعثر حتى استئناف العمل =====
export async function startWaiting(_prev: FormState, fd: FormData): Promise<FormState> {
  const { user, tx } = await editableTx(String(fd.get("id")));
  if (!tx) return { error: "المعاملة غير موجودة" };
  if (tx.stage.kind !== "OPEN") return { error: "المعاملة منتهية" };
  if (tx.waitingSince) return { error: "المعاملة بانتظار العميل بالفعل" };
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 300);
  if (!reason) return { error: "يرجى بيان ما ننتظره من العميل" };
  await db.$transaction([
    db.transaction.update({ where: { id: tx.id }, data: { waitingSince: new Date(), waitingReason: reason } }),
    db.transactionEvent.create({ data: { transactionId: tx.id, userId: user.id, type: "WAITING", note: `توقفت المعاملة بانتظار العميل: ${reason}\nيتوقف احتساب التأخير حتى استئناف العمل.` } }),
  ]);
  await notify({
    to: [tx.assigneeId, ...tx.participants.map((p) => p.userId)], actorId: user.id, kind: "TRANSACTION", href: href(tx.id),
    title: `المعاملة ${txNumber(tx.number)} بانتظار العميل`, body: reason,
  });
  refresh(tx.id);
  return { success: "تم إيقاف احتساب التأخير حتى يتجاوب العميل" };
}

export async function stopWaiting(fd: FormData) {
  const { user, tx } = await editableTx(String(fd.get("id")));
  if (!tx) return;
  const r = resumeData(tx);
  if (!r) return;
  const due = r.data.dueDate ?? tx.dueDate;
  await db.$transaction([
    db.transaction.update({ where: { id: tx.id }, data: r.data }),
    ...(r.data.dueDate && tx.dueDate ? [db.txChange.create({ data: { transactionId: tx.id, userId: user.id, field: "dueDate", oldValue: formatDate(tx.dueDate), newValue: `${formatDate(r.data.dueDate)} (تمديد بعد انتظار العميل)` } })] : []),
    db.transactionEvent.create({
      data: {
        transactionId: tx.id, userId: user.id, type: "WAITING",
        note: `استؤنف العمل بعد انتظار العميل (${daysAr(r.days)})`
          + (r.data.dueDate && due ? ` — مُدِّد الموعد المستهدف تلقائياً إلى ${formatDate(due)}` : ""),
      },
    }),
  ]);
  refresh(tx.id);
}

// ===== خطوات العمل =====
async function stepTx(stepId: string) {
  const user = await requireSection("requests");
  const step = await db.txStep.findUnique({
    where: { id: stepId },
    include: { transaction: { include: {
      stage: { select: { kind: true } }, participants: { select: { userId: true } },
      steps: { select: { id: true, order: true, title: true, doneAt: true } },
    } } },
  });
  if (!step || !canSeeTx(user, step.transaction)) return null;
  if (!can(user, "requests", "EDIT") && !isParticipant(user.id, step.transaction)) return null;
  return { user, step };
}

export async function toggleStep(fd: FormData) {
  const r = await stepTx(String(fd.get("id")));
  if (!r) return;
  const done = !r.step.doneAt;
  if (stepToggleBlock(r.step.transaction.steps, r.step.id, r.step.transaction.sequentialSteps)) return;
  await db.txStep.update({ where: { id: r.step.id }, data: done ? { doneAt: new Date(), doneById: r.user.id } : { doneAt: null, doneById: null } });
  refresh(r.step.transactionId);
}

export async function addStep(_prev: FormState, fd: FormData): Promise<FormState> {
  const { tx } = await editableTx(String(fd.get("id")));
  if (!tx) return { error: "المعاملة غير موجودة" };
  const title = String(fd.get("title") ?? "").trim().slice(0, 200);
  if (!title) return { error: "يرجى كتابة الخطوة" };
  const description = String(fd.get("description") ?? "").trim().slice(0, 300) || null;
  const dn = Number(fd.get("days"));
  const days = Number.isInteger(dn) && dn >= 1 && dn <= 365 ? dn : null;
  const last = await db.txStep.findFirst({ where: { transactionId: tx.id }, orderBy: { order: "desc" }, select: { order: true } });
  await db.txStep.create({ data: { transactionId: tx.id, title, description, days, order: (last?.order ?? -1) + 1 } });
  refresh(tx.id);
  return { success: "تمت إضافة الخطوة" };
}

// تشغيل/إيقاف التسلسل الإلزامي لمسار المعاملة
export async function toggleSequential(fd: FormData) {
  const { tx } = await editableTx(String(fd.get("id")));
  if (!tx) return;
  await db.transaction.update({ where: { id: tx.id }, data: { sequentialSteps: !tx.sequentialSteps } });
  refresh(tx.id);
}

// إعادة ترتيب خطوة (أعلى/أسفل) قبل إنجازها
export async function moveStep(fd: FormData) {
  const r = await stepTx(String(fd.get("id")));
  if (!r || !can(r.user, "requests", "EDIT")) return;
  const sorted = [...r.step.transaction.steps].sort((a, b) => a.order - b.order);
  const i = sorted.findIndex((x) => x.id === r.step.id);
  const j = fd.get("dir") === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= sorted.length || sorted[i].doneAt || sorted[j].doneAt) return;
  sorted.splice(j, 0, sorted.splice(i, 1)[0]);
  await db.$transaction(sorted.map((x, order) => db.txStep.update({ where: { id: x.id }, data: { order } })));
  refresh(r.step.transactionId);
}

// نسخ مسار الخدمة إلى معاملة ليست لها خطوات
export async function applyServicePath(fd: FormData) {
  const { tx } = await editableTx(String(fd.get("id")));
  if (!tx?.serviceTypeId || (await db.txStep.count({ where: { transactionId: tx.id } }))) return;
  const { steps, sequentialSteps } = await serviceDefaults(db, tx.serviceTypeId, new Date());
  if (!steps) return;
  await db.$transaction([
    db.txStep.createMany({ data: steps.create.map((x) => ({ ...x, transactionId: tx.id })) }),
    db.transaction.update({ where: { id: tx.id }, data: { sequentialSteps: !!sequentialSteps } }),
  ]);
  refresh(tx.id);
}

export async function deleteStep(fd: FormData) {
  const r = await stepTx(String(fd.get("id")));
  if (!r || !can(r.user, "requests", "EDIT")) return;
  await db.txStep.delete({ where: { id: r.step.id } });
  refresh(r.step.transactionId);
}

// ===== ملاحظات الجهة الحكومية ورفضها =====
const govSchema = z.object({
  kind: z.enum(["REJECTED", "INCOMPLETE", "NOTE"]),
  reason: text(200).refine((v) => !!v, "يرجى كتابة سبب الرفض أو الملاحظة"),
  details: text(2000),
});
const GOV_LABEL = { REJECTED: "رفض من الجهة", INCOMPLETE: "طلب استيفاء نواقص من الجهة", NOTE: "ملاحظة من الجهة" } as const;

export async function addGovNote(_prev: FormState, fd: FormData): Promise<FormState> {
  const { user, tx } = await editableTx(String(fd.get("id")));
  if (!tx) return { error: "المعاملة غير موجودة" };
  const parsed = govSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { kind, reason, details } = parsed.data;
  await db.$transaction([
    db.txGovNote.create({ data: { transactionId: tx.id, kind, reason: reason!, details: details || null, createdById: user.id } }),
    db.transactionEvent.create({ data: { transactionId: tx.id, userId: user.id, type: "GOV_NOTE", note: `${GOV_LABEL[kind]}: ${reason}${details ? `\n${details}` : ""}` } }),
  ]);
  await notify({
    to: [tx.assigneeId, ...tx.participants.map((p) => p.userId)], actorId: user.id, kind: "TRANSACTION", href: href(tx.id),
    title: `${GOV_LABEL[kind]} على المعاملة ${txNumber(tx.number)}`, body: reason!,
  });
  refresh(tx.id);
  revalidatePath("/requests/gov-notes");
  return { success: "تم تسجيل ملاحظة الجهة" };
}

export async function resolveGovNote(fd: FormData) {
  const user = await requireSection("requests", "EDIT");
  const n = await db.txGovNote.findUnique({ where: { id: String(fd.get("id")) }, include: { transaction: { include: { participants: { select: { userId: true } } } } } });
  if (!n || !canSeeTx(user, n.transaction)) return;
  const resolving = !n.resolvedAt;
  await db.$transaction([
    db.txGovNote.update({ where: { id: n.id }, data: { resolvedAt: resolving ? new Date() : null } }),
    ...(resolving ? [db.transactionEvent.create({ data: { transactionId: n.transactionId, userId: user.id, type: "GOV_NOTE" as const, note: `عولجت ملاحظة الجهة وأُعيد التقديم: ${n.reason}` } })] : []),
  ]);
  refresh(n.transactionId);
  revalidatePath("/requests/gov-notes");
}

// ===== الإجراءات الجماعية من قائمة المعاملات =====
export async function bulkTransactions(fd: FormData) {
  const user = await requireSection("requests", "EDIT");
  const ids = fd.getAll("ids").map(String).filter(Boolean).slice(0, 300);
  const op = String(fd.get("op") ?? "");
  const back = String(fd.get("back") ?? "").replace(/[?&]?(bulk|bulkSkip|bulkWhy)=[^&]*/g, "");
  // الرجوع لصفحة الدفعة لو الإجراء منها، وإلا لقائمة المعاملات
  const path = String(fd.get("path") ?? "");
  const go = (done: number, skip = 0, why = "") => {
    const p = new URLSearchParams(back);
    p.set("bulk", String(done));
    if (skip) p.set("bulkSkip", String(skip));
    if (why) p.set("bulkWhy", why.slice(0, 200));
    redirect(`${isBatchPath(path) ? path : "/requests/all"}?${p}`);
  };
  if (!ids.length) go(0, 0, "لم تُحدَّد أي معاملة");
  const txs = await db.transaction.findMany({
    where: { AND: [visibleTxWhere(user), { id: { in: ids } }] },
    include: { stage: { select: { kind: true } }, participants: { select: { userId: true } }, assignee: { select: { name: true } } },
  });
  let done = 0, skip = ids.length - txs.length;
  let why = "";

  if (op === "stage") {
    const stage = await db.stage.findFirst({ where: { id: String(fd.get("stageId") ?? ""), active: true } });
    if (!stage) go(0, 0, "يرجى اختيار المرحلة");
    for (const t of txs) {
      if (t.stageId === stage!.id) { skip++; continue; }
      if (awaitingAcceptance(t)) { skip++; why ||= "بعضها لم يستلمه المسؤول بعد"; continue; }
      const block = await stageBlock(db, t, stage!);
      if (block) { skip++; why ||= block; continue; }
      const resumed = resumeData(t);
      await db.$transaction([
        db.transaction.update({ where: { id: t.id }, data: { stageId: stage!.id, stageChangedAt: new Date(), ...resumed?.data } }),
        db.transactionEvent.create({ data: { transactionId: t.id, stageId: stage!.id, userId: user.id, note: "نقل جماعي من قائمة المعاملات" } }),
      ]);
      await notify({
        to: [t.assigneeId, ...t.participants.map((p) => p.userId)], actorId: user.id, kind: "TRANSACTION", href: href(t.id),
        title: `نقل ${user.name} المعاملة ${txNumber(t.number)} إلى مرحلة «${stage!.name}»`, body: t.title,
      });
      await runRules(db, "STAGE_CHANGED", t.id);
      done++;
    }
  } else if (op === "assign") {
    if (!can(user, "requests", "MANAGE")) go(0, 0, "الإسناد الجماعي لصاحب الإدارة الكاملة");
    const to = await db.user.findFirst({ where: { id: String(fd.get("assigneeId") ?? ""), active: true }, select: { id: true, name: true } });
    if (!to) go(0, 0, "يرجى اختيار الموظف");
    const list = txs.filter((t) => t.stage.kind === "OPEN" && t.assigneeId !== to!.id);
    skip += txs.length - list.length;
    for (const t of list) {
      await db.$transaction([
        db.transaction.update({ where: { id: t.id }, data: { assigneeId: to!.id, acceptedAt: null } }),
        db.txChange.create({ data: { transactionId: t.id, userId: user.id, field: "assigneeId", oldValue: t.assignee?.name ?? null, newValue: `${to!.name} (إسناد جماعي)` } }),
        db.transactionEvent.create({ data: { transactionId: t.id, type: "ASSIGN", userId: user.id, targetUserId: to!.id, note: `أُسندت إلى ${to!.name} (إسناد جماعي)` } }),
      ]);
      done++;
    }
    if (list.length) {
      await notify({
        to: [to!.id], actorId: user.id, kind: "TRANSACTION", href: list.length === 1 ? href(list[0].id) : "/requests/all?status=accept",
        title: list.length === 1 ? `أُسندت إليك المعاملة ${txNumber(list[0].number)} — بانتظار استلامك` : `أُسندت إليك ${list.length} معاملات — بانتظار استلامك`,
        body: list.slice(0, 5).map((t) => t.title).join("، "),
      });
    }
  } else if (op === "priority") {
    const priority = String(fd.get("priority") ?? "");
    if (priority !== "NORMAL" && priority !== "HIGH" && priority !== "URGENT") go(0, 0, "يرجى اختيار الأولوية");
    const changed = txs.filter((t) => t.priority !== priority);
    const r = await db.transaction.updateMany({ where: { id: { in: changed.map((t) => t.id) } }, data: { priority: priority as "NORMAL" } });
    for (const t of changed) await logTxChanges(db, t.id, user.id, t, { priority });
    done = r.count;
    skip += txs.length - changed.length;
  } else if (op === "note") {
    // ملاحظة واحدة تُضاف لسجل كل معاملة محددة (مثل: «تم رفع الطلبات على المنصة»)
    const note = String(fd.get("note") ?? "").trim().slice(0, 1000);
    if (note.length < 2) go(0, 0, "يرجى كتابة الملاحظة");
    await db.transactionEvent.createMany({ data: txs.map((t) => ({ transactionId: t.id, userId: user.id, note })) });
    done = txs.length;
  } else {
    go(0, 0, "إجراء غير معروف");
  }
  revalidatePath("/requests/tracking");
  if (isBatchPath(path)) revalidatePath(path);
  go(done, skip, why);
}

const safeJson = (v: string): unknown => { try { return JSON.parse(v); } catch { return []; } };

// ===== المدة المعيارية وخطوات العمل لكل خدمة (الإدارة الكاملة) =====
export async function saveServiceWorkflow(fd: FormData) {
  await requireSection("requests", "MANAGE");
  const id = String(fd.get("id") ?? "");
  const raw = String(fd.get("slaDays") ?? "").trim();
  const n = Number(raw);
  const slaDays = raw && Number.isInteger(n) && n >= 1 && n <= 365 ? n : null;
  const path = parsePath(String(fd.get("path") ?? "[]"));
  const department = String(fd.get("department") ?? "").trim().slice(0, 60) || null;
  const unitRaw = String(fd.get("orgUnitId") ?? "");
  const orgUnitId = unitRaw && (await db.orgUnit.findUnique({ where: { id: unitRaw }, select: { id: true } })) ? unitRaw : null;
  await db.serviceType.updateMany({
    where: { id },
    data: {
      slaDays, department, orgUnitId, steps: path.map((x) => x.t), sequentialSteps: fd.get("sequential") === "on",
      ...(fd.has("handoffTemplates") ? { handoffTemplates: readTemplates(safeJson(String(fd.get("handoffTemplates")))).slice(0, 10) } : {}),
      stepDetails: path.map((x) => ({ ...(x.d ? { d: x.d } : {}), ...(x.days ? { days: x.days } : {}) })),
    },
  });
  revalidatePath("/requests/services");
}

// ===== السحب والإفلات في لوحة المتابعة =====
export async function moveTxStage(id: string, stageId: string): Promise<{ error?: string; ok?: string; done?: boolean }> {
  const user = await requireSection("requests", "EDIT");
  const tx = await db.transaction.findUnique({ where: { id }, include: { stage: { select: { kind: true } }, participants: { select: { userId: true } } } });
  if (!tx || !canSeeTx(user, tx)) return { error: "المعاملة غير موجودة" };
  if (tx.stageId === stageId) return {};
  const stage = await db.stage.findFirst({ where: { id: stageId, active: true } });
  if (!stage) return { error: "مرحلة غير صحيحة" };
  if (awaitingAcceptance(tx)) return { error: "لا يمكن تغيير المرحلة قبل أن يستلم الموظف المسؤول المعاملة بتعهد" };
  const block = await stageBlock(db, tx, stage);
  if (block) return { error: block };
  const resumed = resumeData(tx);
  await db.$transaction([
    db.transaction.update({ where: { id }, data: { stageId, stageChangedAt: new Date(), ...resumed?.data } }),
    db.transactionEvent.create({ data: { transactionId: id, stageId, userId: user.id, note: "نُقلت من لوحة المتابعة" } }),
  ]);
  await notify({
    to: [tx.assigneeId, ...tx.participants.map((p) => p.userId)], actorId: user.id, kind: "TRANSACTION", href: href(id),
    title: `نقل ${user.name} المعاملة ${txNumber(tx.number)} إلى مرحلة «${stage.name}»`, body: tx.title,
  });
  await runRules(db, "STAGE_CHANGED", id);
  refresh(id);
  // حد العمل الجاري: تنبيه لطيف عند تجاوزه (لا يمنع النقل)
  if (stage.wipLimit) {
    const n = await db.transaction.count({ where: { stageId, stage: { kind: "OPEN" } } });
    if (n > stage.wipLimit) return { done: stage.kind === "DONE", ok: `نُقلت ${txNumber(tx.number)} إلى «${stage.name}» — تنبيه: المرحلة تجاوزت حدها (${n} من ${stage.wipLimit})، يُفضَّل إنهاء معاملات قائمة قبل سحب المزيد` };
  }
  return { done: stage.kind === "DONE", ok: `نُقلت ${txNumber(tx.number)} إلى «${stage.name}»` };
}
