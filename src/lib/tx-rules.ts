// محرك قواعد الأتمتة (على غرار مشغّلات Zendesk وقواعد Freshdesk): عند حدث ← إذا تحققت الشروط ← نفّذ الإجراء.
// الإجراءات لا تُطلق قواعد أخرى (منعاً للحلقات)، والقواعد الزمنية تعمل مرة واحدة لكل معاملة عبر التذكيرات اليومية.
import type { Prisma, PrismaClient, RuleTrigger, TxPriority, TxRule } from "@prisma/client";
import { txNumber } from "./format";
import { managerUserOf, notify, sectionUsers } from "./notifications";
import { DAY_MS } from "./time";
import { resumeData, stageBlock } from "./tx-workflow";

const TX_SELECT = {
  id: true, number: true, title: true, serviceTypeId: true, govEntityId: true, priority: true, stageId: true,
  assigneeId: true, acceptedAt: true, platformRef: true, waitingSince: true, dueDate: true, stageChangedAt: true, pausedDays: true,
  stage: { select: { kind: true } }, participants: { select: { userId: true } },
} satisfies Prisma.TransactionSelect;
type Tx = Prisma.TransactionGetPayload<{ select: typeof TX_SELECT }>;

const matches = (r: TxRule, t: Tx) =>
  (!r.serviceTypeId || r.serviceTypeId === t.serviceTypeId) &&
  (!r.govEntityId || r.govEntityId === t.govEntityId) &&
  (!r.priority || r.priority === t.priority) &&
  (r.trigger !== "STAGE_CHANGED" || !r.stageId || r.stageId === t.stageId);

const href = (id: string) => `/requests/all/${id}`;

// ينفّذ إجراء القاعدة ويعيد وصف ما تم (أو null إن لم يلزم شيء)
async function apply(db: PrismaClient, r: TxRule, t: Tx): Promise<string | null> {
  const ev = (note: string, extra: Partial<Prisma.TransactionEventUncheckedCreateInput> = {}) =>
    db.transactionEvent.create({ data: { transactionId: t.id, userId: r.createdById, note: `⚙️ قاعدة «${r.name}»: ${note}`, ...extra } });
  const user = r.userId ? await db.user.findFirst({ where: { id: r.userId, active: true }, select: { id: true, name: true } }) : null;
  const open = t.stage.kind === "OPEN";
  switch (r.action) {
    case "ASSIGN": {
      if (!user || !open || t.assigneeId === user.id) return null;
      await db.$transaction([
        db.transaction.update({ where: { id: t.id }, data: { assigneeId: user.id, acceptedAt: null } }),
        db.transactionEvent.create({ data: { transactionId: t.id, userId: r.createdById, type: "ASSIGN", targetUserId: user.id, note: `⚙️ قاعدة «${r.name}»: أُسندت إلى ${user.name}` } }),
      ]);
      await notify({ to: [user.id], kind: "TRANSACTION", href: href(t.id), title: `أُسندت إليك المعاملة ${txNumber(t.number)} — بانتظار استلامك`, body: `${t.title} (قاعدة «${r.name}»)` });
      t.assigneeId = user.id; t.acceptedAt = null;
      return `أُسندت إلى ${user.name}`;
    }
    case "SET_PRIORITY": {
      const p = r.value as TxPriority;
      if (!["NORMAL", "HIGH", "URGENT"].includes(p) || p === t.priority) return null;
      await db.transaction.update({ where: { id: t.id }, data: { priority: p } });
      t.priority = p;
      const label = p === "URGENT" ? "عاجلة" : p === "HIGH" ? "مهمة" : "عادية";
      await ev(`صارت الأولوية ${label}`);
      return `الأولوية ${label}`;
    }
    case "ADD_PARTICIPANT": {
      if (!user || user.id === t.assigneeId || t.participants.some((p) => p.userId === user.id)) return null;
      await db.txParticipant.create({ data: { transactionId: t.id, userId: user.id, addedById: r.createdById } });
      t.participants.push({ userId: user.id });
      await ev(`أُشرك ${user.name} في المعاملة`, { type: "SHARE", targetUserId: user.id });
      await notify({ to: [user.id], kind: "TRANSACTION", href: href(t.id), title: `أُشركت في المعاملة ${txNumber(t.number)}`, body: `${t.title} (قاعدة «${r.name}»)` });
      return `أُشرك ${user.name}`;
    }
    case "ADD_STEP": {
      const title = (r.value ?? "").trim();
      if (!title || (await db.txStep.count({ where: { transactionId: t.id, title } }))) return null;
      const last = await db.txStep.findFirst({ where: { transactionId: t.id }, orderBy: { order: "desc" }, select: { order: true } });
      await db.txStep.create({ data: { transactionId: t.id, title, order: (last?.order ?? -1) + 1 } });
      await ev(`أُضيفت خطوة «${title}»`);
      return `خطوة «${title}»`;
    }
    case "NOTIFY_USER":
    case "NOTIFY_MANAGER": {
      const to = r.action === "NOTIFY_USER" ? (user ? [user.id] : [])
        : (t.assigneeId && (await managerUserOf(t.assigneeId))) ? [await managerUserOf(t.assigneeId!)] : await sectionUsers("requests", "MANAGE");
      if (!to.length) return null;
      await notify({ to, kind: "TRANSACTION", href: href(t.id), title: `⚙️ ${r.name}: ${txNumber(t.number)}`, body: r.value ? `${r.value}\n${t.title}` : t.title });
      return "إشعار";
    }
    case "MOVE_STAGE": {
      const stage = r.value ? await db.stage.findFirst({ where: { id: r.value, active: true } }) : null;
      if (!stage || !open || stage.id === t.stageId) return null;
      if (t.assigneeId && !t.acceptedAt) return null; // لا تُنقل قبل استلام المسؤول بتعهد
      if (await stageBlock(db, t, stage)) return null; // شروط المرحلة غير مستوفاة
      const resumed = resumeData(t);
      await db.$transaction([
        db.transaction.update({ where: { id: t.id }, data: { stageId: stage.id, stageChangedAt: new Date(), ...resumed?.data } }),
        db.transactionEvent.create({ data: { transactionId: t.id, userId: r.createdById, stageId: stage.id, note: `⚙️ قاعدة «${r.name}»: نُقلت إلى «${stage.name}»` } }),
      ]);
      t.stageId = stage.id;
      return `نُقلت إلى «${stage.name}»`;
    }
  }
}

async function runOne(db: PrismaClient, r: TxRule, t: Tx) {
  try {
    const done = await apply(db, r, t);
    if (done) await db.txRule.update({ where: { id: r.id }, data: { runCount: { increment: 1 }, lastRunAt: new Date() } });
    return !!done;
  } catch (e) {
    console.error(`rule ${r.id} failed`, e);
    return false;
  }
}

// تشغيل قواعد حدث على معاملة واحدة (لا يُفشل العملية الأصلية أبداً)
export async function runRules(db: PrismaClient, trigger: RuleTrigger, txId: string) {
  try {
    const rules = await db.txRule.findMany({ where: { active: true, trigger }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] });
    if (!rules.length) return 0;
    const t = await db.transaction.findUnique({ where: { id: txId }, select: TX_SELECT });
    if (!t) return 0;
    let n = 0;
    for (const r of rules) if (matches(r, t) && (await runOne(db, r, t))) n++;
    return n;
  } catch (e) {
    console.error("runRules failed", e);
    return 0;
  }
}

// القواعد الزمنية (متأخرة X يوم / بانتظار العميل X يوم): تُفحص يومياً وتعمل مرة واحدة لكل معاملة وقاعدة
export async function runTimedRules(db: PrismaClient, today: Date, once: (key: string) => Promise<boolean>) {
  const rules = await db.txRule.findMany({ where: { active: true, trigger: { in: ["OVERDUE", "WAITING"] } }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] });
  let n = 0;
  for (const r of rules) {
    const cut = new Date(today.getTime() - Math.max(0, (r.days ?? 1) - 1) * DAY_MS);
    const where: Prisma.TransactionWhereInput = r.trigger === "OVERDUE"
      ? { stage: { kind: "OPEN" }, waitingSince: null, dueDate: { lt: cut } }
      : { stage: { kind: "OPEN" }, waitingSince: { lt: cut } };
    const list = await db.transaction.findMany({
      where: { ...where, ...(r.serviceTypeId ? { serviceTypeId: r.serviceTypeId } : {}), ...(r.govEntityId ? { govEntityId: r.govEntityId } : {}), ...(r.priority ? { priority: r.priority } : {}) },
      select: TX_SELECT, take: 200,
    });
    // الانتظار يتكرر: مفتاحه مرتبط ببداية الانتظار الحالية
    for (const t of list) {
      const key = `tx-rule:${r.id}:${t.id}${r.trigger === "WAITING" ? `:${t.waitingSince!.getTime()}` : `:${t.dueDate!.getTime()}`}`;
      if (await once(key)) { if (await runOne(db, r, t)) n++; }
    }
  }
  return n;
}
