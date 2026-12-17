// مركز المهام: يجمع ما ينتظر الموظف من كل الأقسام (بالشروط نفسها التي تعرضها صفحات تلك الأقسام) مع المهام العامة
import "server-only";
import type { Prisma } from "@prisma/client";
import type { CurrentUser } from "./auth";
import { db } from "./db";
import { dealCode, OPEN_STAGES } from "./deals";
import { txNumber } from "./format";
import { complaintCode as complaintNumber } from "./client-service-labels";
import { handoffNumber } from "./handoff-labels";
import { myTasksWhere } from "./onboarding-server";
import { riskNumber } from "./risks";
import { bucketOf, checklistProgress, parseChecklist, taskNumber, type Item } from "./tasks";

type TaskRow = { id: string; number: number; title: string; priority: Item["priority"]; dueAt: Date | null; checklist: unknown; assigneeId: string; createdById: string; createdBy?: { name: string } | null; assignee?: { name: string } | null; client?: { name: string } | null };

export function taskItem(t: TaskRow, viewerId: string): Item {
  const c = parseChecklist(t.checklist);
  const by = t.createdById !== viewerId && t.createdBy ? `من ${t.createdBy.name}` : t.assigneeId !== viewerId && t.assignee ? `لـ ${t.assignee.name}` : undefined;
  return {
    key: `task:${t.id}`, source: "task", title: t.title, due: t.dueAt, href: `/tasks/${t.id}`, priority: t.priority ?? "NORMAL", taskId: t.id,
    sub: [taskNumber(t.number), t.client?.name, by].filter(Boolean).join(" · "), progress: c.length ? checklistProgress(c) : undefined, mine: t.assigneeId === viewerId,
  };
}
export const TASK_SELECT = {
  id: true, number: true, title: true, priority: true, dueAt: true, checklist: true, assigneeId: true, createdById: true,
  createdBy: { select: { name: true } }, assignee: { select: { name: true } }, client: { select: { name: true } },
} satisfies Prisma.TaskSelect;

/** كل ما ينتظر المستخدم: مهامه، ومعاملاته المفتوحة، ومتابعات العملاء، والإسناد، والصفقات، ومهام الفعاليات والمخاطر والتهيئة وخطة التطوير */
export async function myItems(user: CurrentUser): Promise<Item[]> {
  const [tasks, txs, follows, meetings, complaints, handoffs, deals, events, risks, onboarding, dev] = await Promise.all([
    db.task.findMany({ where: { assigneeId: user.id, status: "OPEN" }, select: TASK_SELECT }),
    db.transaction.findMany({ where: { assigneeId: user.id, stage: { kind: "OPEN" } }, select: { id: true, number: true, title: true, dueDate: true, waitingSince: true, stage: { select: { name: true } } }, take: 300 }),
    db.interaction.findMany({
      where: { followUpAt: { not: null }, followUpDone: false, client: { archivedAt: null }, OR: [{ assigneeId: user.id }, { assigneeId: null, createdById: user.id }] },
      select: { id: true, followUpAt: true, followUpNote: true, summary: true, client: { select: { id: true, name: true } } }, take: 300,
    }),
    db.meetingAction.findMany({ where: { assigneeId: user.id, doneAt: null }, select: { id: true, title: true, dueAt: true, interaction: { select: { clientId: true, client: { select: { name: true } } } } } }),
    db.clientComplaint.findMany({ where: { assigneeId: user.id, status: { not: "RESOLVED" } }, select: { id: true, number: true, subject: true, dueAt: true, client: { select: { name: true } } } }),
    db.txHandoff.findMany({ where: { assigneeId: user.id, status: "OPEN" }, select: { id: true, number: true, kind: true, dueDate: true, transaction: { select: { number: true, title: true } } } }),
    db.deal.findMany({ where: { ownerId: user.id, stage: { in: [...OPEN_STAGES] } }, select: { id: true, number: true, title: true, nextStep: true, nextStepAt: true, client: { select: { name: true } } } }),
    db.prEventTask.findMany({ where: { assigneeId: user.id, doneAt: null }, select: { id: true, title: true, dueDate: true, event: { select: { id: true, title: true } } } }),
    db.riskAction.findMany({ where: { assigneeId: user.id, doneAt: null, risk: { status: { not: "CLOSED" } } }, select: { id: true, title: true, dueAt: true, risk: { select: { id: true, number: true } } } }),
    db.employeeTask.findMany({ where: myTasksWhere(user), select: { id: true, title: true, dueDate: true, owner: true, kind: true, employee: { select: { fullName: true, userId: true } } }, take: 200 }),
    user.employeeId
      ? db.devAction.findMany({ where: { doneAt: null, review: { employeeId: user.employeeId } }, select: { id: true, title: true, dueDate: true } })
      : Promise.resolve([]),
  ]);
  const out: Item[] = tasks.map((t) => taskItem(t, user.id));
  for (const t of txs) out.push({ key: `tx:${t.id}`, source: "tx", title: t.title, due: t.dueDate, href: `/requests/all/${t.id}`, sub: [txNumber(t.number), t.stage.name, t.waitingSince ? "بانتظار العميل" : null].filter(Boolean).join(" · ") });
  for (const f of follows) out.push({ key: `fu:${f.id}`, source: "followup", title: `متابعة ${f.client.name}`, sub: f.followUpNote ?? f.summary, due: f.followUpAt, href: `/clients/directory/${f.client.id}?tab=communications` });
  for (const m of meetings) out.push({ key: `ma:${m.id}`, source: "meeting", title: m.title, sub: m.interaction.client.name, due: m.dueAt, href: `/clients/directory/${m.interaction.clientId}?tab=communications` });
  for (const c of complaints) out.push({ key: `cp:${c.id}`, source: "complaint", title: c.subject, sub: `${complaintNumber(c.number)} · ${c.client.name}`, due: c.dueAt, href: `/clients/complaints/${c.id}` });
  for (const h of handoffs) out.push({ key: `ho:${h.id}`, source: "handoff", title: h.transaction.title, sub: `${handoffNumber(h.number)} · ${txNumber(h.transaction.number)}`, due: h.dueDate, href: `/handoffs/${h.id}` });
  for (const d of deals) out.push({ key: `dl:${d.id}`, source: "deal", title: d.nextStep ? `${d.nextStep} — ${d.title}` : d.title, sub: `${dealCode(d.number)} · ${d.client.name}`, due: d.nextStepAt, href: `/clients/pipeline/${d.id}` });
  for (const e of events) out.push({ key: `ev:${e.id}`, source: "event", title: e.title, sub: e.event.title, due: e.dueDate, href: `/pr/events/${e.event.id}` });
  for (const r of risks) out.push({ key: `rk:${r.id}`, source: "risk", title: r.title, sub: riskNumber(r.risk.number), due: r.dueAt, href: `/executive/risks/${r.risk.id}` });
  for (const o of onboarding) {
    const self = o.employee.userId === user.id;
    out.push({ key: `ob:${o.id}`, source: "onboarding", title: o.title, sub: self ? (o.kind === "ONBOARDING" ? "تهيئتي" : "إنهاء خدمتي") : o.employee.fullName, due: o.dueDate, href: self ? "/me/onboarding" : "/employees/onboarding" });
  }
  for (const d of dev) out.push({ key: `dv:${d.id}`, source: "dev", title: d.title, due: d.dueDate, href: "/me/performance" });
  // المعاملات بلا موعد كثيرة: تُعرض ضمن «بلا موعد» دون أن تُغرق القائمة
  return out;
}

/** عدّاد الشريط الجانبي: مهامي المفتوحة المستحقة اليوم أو المتأخرة */
export async function dueTaskCount(userId: string, today: Date) {
  return db.task.count({ where: { assigneeId: userId, status: "OPEN", dueAt: { lte: today } } });
}

/** فريقي: المرؤوسون المباشرون (أو الكل لمن يدير المعاملات) مع عدد مهامهم ومتأخراتهم */
export async function teamSummary(user: CurrentUser, today: Date) {
  const whereEmp: Prisma.EmployeeWhereInput = user.isAdmin
    ? { userId: { not: null }, status: { not: "TERMINATED" } }
    : user.employeeId ? { managerId: user.employeeId, userId: { not: null }, status: { not: "TERMINATED" } } : { id: "-" };
  const emps = await db.employee.findMany({ where: whereEmp, select: { fullName: true, userId: true }, orderBy: { fullName: "asc" } });
  if (!emps.length) return [];
  const ids = emps.map((e) => e.userId!);
  const [tasks, txs] = await Promise.all([
    db.task.findMany({ where: { assigneeId: { in: ids }, status: "OPEN" }, select: { assigneeId: true, dueAt: true } }),
    db.transaction.findMany({ where: { assigneeId: { in: ids }, stage: { kind: "OPEN" } }, select: { assigneeId: true, dueDate: true } }),
  ]);
  return emps.map((e) => {
    const t = tasks.filter((x) => x.assigneeId === e.userId), x = txs.filter((y) => y.assigneeId === e.userId);
    return {
      userId: e.userId!, name: e.fullName,
      tasks: t.length, tasksLate: t.filter((y) => bucketOf(y.dueAt, today) === "overdue").length,
      txs: x.length, txsLate: x.filter((y) => bucketOf(y.dueDate, today) === "overdue").length,
    };
  });
}

/** من يرى المهمة: المكلّف والمنشئ والأدمن ومدير المكلّف المباشر */
export async function canSeeTask(user: CurrentUser, t: { assigneeId: string; createdById: string }) {
  if (user.isAdmin || t.assigneeId === user.id || t.createdById === user.id) return true;
  if (!user.employeeId) return false;
  const emp = await db.employee.findUnique({ where: { userId: t.assigneeId }, select: { managerId: true } });
  return emp?.managerId === user.employeeId;
}
/** التعديل الكامل والحذف: المنشئ أو الأدمن؛ والمكلّف يُنجز ويعلّم بنود القائمة */
export const canEditTask = (user: CurrentUser, t: { createdById: string }) => user.isAdmin || t.createdById === user.id;
export const canWorkTask = (user: CurrentUser, t: { assigneeId: string; createdById: string }) => canEditTask(user, t) || t.assigneeId === user.id;

/** من يمكن إسناد مهمة له: الكل (الموظفون النشطون) — ويُكتفى بمن له حساب */
export async function assignableUsers() {
  return db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}
