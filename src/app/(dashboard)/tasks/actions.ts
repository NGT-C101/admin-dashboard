"use server";

import type { TaskPriority, TaskRepeat } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, type CurrentUser, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseTxRef, TX_YEAR_BASE } from "@/lib/format";
import type { FormState } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { canEditTask, canWorkTask } from "@/lib/task-center";
import { PRIORITY_LABELS, REPEAT_LABELS, checklistFromText, nextDue, parseChecklist, taskNumber } from "@/lib/tasks";
import { parseDateKey, riyadhToday } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";

const refresh = (id?: string) => {
  revalidatePath("/tasks");
  if (id) revalidatePath(`/tasks/${id}`);
};
const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max) || null;
const oneOf = <T extends string>(v: unknown, all: Record<T, string>, dflt: T): T => (typeof v === "string" && v in all ? (v as T) : dflt);

// ربط اختياري بمعاملة برقمها (مع صلاحية رؤيتها) — والعميل يُؤخذ منها
async function txFrom(user: CurrentUser, raw: string | null) {
  if (!raw) return { ok: true as const, tx: null };
  if (!can(user, "requests")) return { ok: false as const, error: "لا تملك صلاحية المعاملات لربط المهمة بمعاملة" };
  const r = parseTxRef(raw);
  if (!r) return { ok: false as const, error: "رقم المعاملة غير صحيح (مثل NGT2026-00001)" };
  const year = riyadhToday().getUTCFullYear();
  const or = r.number ? [{ number: r.number }] : r.legacy ? [{ number: r.legacy }] : [{ number: year * TX_YEAR_BASE + r.seq! }, { number: r.seq! }];
  const tx = await db.transaction.findFirst({ where: { AND: [visibleTxWhere(user), { OR: or }] }, select: { id: true, company: { select: { clientId: true } } } });
  return tx ? { ok: true as const, tx: { id: tx.id, clientId: tx.company.clientId } } : { ok: false as const, error: "لم تُوجد معاملة بهذا الرقم" };
}

async function assigneeOk(id: string) {
  return !!(await db.user.findFirst({ where: { id, active: true }, select: { id: true } }));
}

function fields(fd: FormData) {
  const due = str(fd, "dueAt", 10);
  return {
    title: str(fd, "title", 160),
    notes: str(fd, "notes", 2000),
    priority: oneOf<TaskPriority>(fd.get("priority"), PRIORITY_LABELS, "NORMAL"),
    repeat: oneOf<TaskRepeat>(fd.get("repeat"), REPEAT_LABELS, "NONE"),
    dueAt: due ? parseDateKey(due) : null,
    checklistText: String(fd.get("checklist") ?? ""),
    txRef: str(fd, "txRef", 40),
  };
}

export async function createTask(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const f = fields(fd);
  if (!f.title) return { error: "اكتب عنوان المهمة" };
  if (f.repeat !== "NONE" && !f.dueAt) return { error: "المهمة المتكررة تحتاج موعداً" };
  const assigneeId = str(fd, "assigneeId", 40) ?? user.id;
  if (!(await assigneeOk(assigneeId))) return { error: "اختر موظفاً نشطاً" };
  const link = await txFrom(user, f.txRef);
  if (!link.ok) return { error: link.error };
  const t = await db.task.create({
    data: {
      title: f.title, notes: f.notes, priority: f.priority, repeat: f.repeat, dueAt: f.dueAt, checklist: checklistFromText(f.checklistText),
      assigneeId, createdById: user.id, transactionId: link.tx?.id ?? null, clientId: link.tx?.clientId ?? null,
    },
  });
  if (assigneeId !== user.id) {
    await notify({ to: [assigneeId], actorId: user.id, kind: "TASK", href: `/tasks/${t.id}`, title: `أُسندت إليك مهمة: ${t.title}`, body: `${taskNumber(t.number)} · من ${user.name}` });
  }
  refresh();
  return { success: assigneeId === user.id ? "تمت إضافة المهمة" : "تمت إضافة المهمة وإبلاغ المكلّف" };
}

async function load(user: CurrentUser, id: string) {
  const t = await db.task.findUnique({ where: { id } });
  if (!t) redirect("/tasks");
  return t;
}

export async function updateTask(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const t = await load(user, String(fd.get("id")));
  if (!canEditTask(user, t)) return { error: "التعديل لمنشئ المهمة" };
  const f = fields(fd);
  if (!f.title) return { error: "اكتب عنوان المهمة" };
  if (f.repeat !== "NONE" && !f.dueAt) return { error: "المهمة المتكررة تحتاج موعداً" };
  const assigneeId = str(fd, "assigneeId", 40) ?? t.assigneeId;
  if (!(await assigneeOk(assigneeId))) return { error: "اختر موظفاً نشطاً" };
  const link = f.txRef === null ? { ok: true as const, tx: null } : await txFrom(user, f.txRef);
  if (!link.ok) return { error: link.error };
  await db.task.update({
    where: { id: t.id },
    data: {
      title: f.title, notes: f.notes, priority: f.priority, repeat: f.repeat, dueAt: f.dueAt, assigneeId,
      checklist: checklistFromText(f.checklistText, parseChecklist(t.checklist)),
      transactionId: link.tx?.id ?? null, clientId: link.tx?.clientId ?? null,
    },
  });
  if (assigneeId !== t.assigneeId && assigneeId !== user.id) {
    await notify({ to: [assigneeId], actorId: user.id, kind: "TASK", href: `/tasks/${t.id}`, title: `أُسندت إليك مهمة: ${f.title}`, body: `${taskNumber(t.number)} · من ${user.name}` });
  }
  refresh(t.id);
  return { success: "تم حفظ التعديلات" };
}

// إنجاز بند في قائمة التحقق (المكلّف أو المنشئ)
export async function toggleCheck(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const t = await load(user, String(fd.get("id")));
  if (!canWorkTask(user, t) || t.status !== "OPEN") return { error: "لا يمكن تعديل هذه المهمة" };
  const c = parseChecklist(t.checklist);
  const i = Number(fd.get("i"));
  if (!c[i]) return { error: "بند غير موجود" };
  c[i] = { ...c[i], d: !c[i].d };
  await db.task.update({ where: { id: t.id }, data: { checklist: c } });
  refresh(t.id);
  return { success: c[i].d ? "تم" : "أُعيد البند" };
}

// إنجاز المهمة: تُبلَّغ من أنشأها، وتُنشأ النسخة التالية إن كانت متكررة
export async function completeTask(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const t = await load(user, String(fd.get("id")));
  if (!canWorkTask(user, t)) return { error: "لا تملك إنجاز هذه المهمة" };
  if (t.status !== "OPEN") return { error: "المهمة ليست مفتوحة" };
  const today = riyadhToday();
  const next = nextDue(t.dueAt, t.repeat, today);
  await db.$transaction(async (tx) => {
    const ok = await tx.task.updateMany({ where: { id: t.id, status: "OPEN" }, data: { status: "DONE", doneAt: new Date(), doneById: user.id } });
    if (!ok.count || !next) return;
    await tx.task.create({
      data: {
        title: t.title, notes: t.notes, priority: t.priority, repeat: t.repeat, dueAt: next, assigneeId: t.assigneeId, createdById: t.createdById,
        clientId: t.clientId, transactionId: t.transactionId, checklist: parseChecklist(t.checklist).map((x) => ({ ...x, d: false })),
      },
    });
  });
  if (t.createdById !== user.id) {
    await notify({ to: [t.createdById], actorId: user.id, kind: "TASK", href: `/tasks/${t.id}`, title: `أُنجزت المهمة: ${t.title}`, body: `${taskNumber(t.number)} · ${user.name}` });
  }
  refresh(t.id);
  return { success: next ? "أُنجزت المهمة، وأُضيفت نسختها التالية" : "أُنجزت المهمة" };
}

export async function reopenTask(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const t = await load(user, String(fd.get("id")));
  if (!canWorkTask(user, t)) return { error: "لا تملك تعديل هذه المهمة" };
  await db.task.update({ where: { id: t.id }, data: { status: "OPEN", doneAt: null, doneById: null } });
  refresh(t.id);
  return { success: "أُعيد فتح المهمة" };
}

export async function cancelTask(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const t = await load(user, String(fd.get("id")));
  if (!canEditTask(user, t)) return { error: "الإلغاء لمنشئ المهمة" };
  await db.task.update({ where: { id: t.id }, data: { status: "CANCELLED" } });
  if (t.assigneeId !== user.id && t.status === "OPEN") {
    await notify({ to: [t.assigneeId], actorId: user.id, kind: "TASK", href: `/tasks/${t.id}`, title: `أُلغيت المهمة: ${t.title}`, body: taskNumber(t.number) });
  }
  refresh(t.id);
  return { success: "أُلغيت المهمة" };
}

export async function deleteTask(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const t = await load(user, String(fd.get("id")));
  if (!canEditTask(user, t)) return { error: "الحذف لمنشئ المهمة" };
  await db.task.delete({ where: { id: t.id } });
  refresh();
  redirect("/tasks");
}
