// مالية المعاملة (الرسوم الحكومية والربحية) والمعاملات الدورية والمعاملات الفرعية
import type { GovPayer, Prisma, PrismaClient } from "@prisma/client";
import { DAY_MS } from "./time";
import { nextTxNumber } from "@/lib/tx-number";

// قوالب «الردود الجاهزة» للتعليقات تُحفظ مع قوالب رسائل العملاء بهذا التصنيف
export const REPLY_CATEGORY = "ردود المعاملات";

export const GOV_PAYER_LABELS: Record<GovPayer, string> = { OFFICE: "دفعها المكتب", CLIENT: "دفعها العميل" };

type Money = Prisma.Decimal | number | null;
const n = (v: Money) => Number(v ?? 0);

// الربحية: أتعاب المكتب − تكلفة الإسناد الخارجي − رسوم دفعناها ولم تُسترد بعد
export function txProfit(t: {
  fee: Money;
  externals: { cost: Money; status: string }[];
  payments: { amount: Money; payer: GovPayer; reimbursedAt: Date | null }[];
}) {
  const fee = n(t.fee);
  const external = t.externals.filter((e) => e.status !== "CANCELLED").reduce((s, e) => s + n(e.cost), 0);
  const unreimbursed = t.payments.filter((p) => p.payer === "OFFICE" && !p.reimbursedAt).reduce((s, p) => s + n(p.amount), 0);
  const paid = t.payments.reduce((s, p) => s + n(p.amount), 0);
  return { fee, external, unreimbursed, paid, profit: fee - external - unreimbursed };
}

// ===== المعاملات الدورية =====
export const EVERY_OPTIONS: [number, string][] = [[1, "شهرياً"], [2, "كل شهرين"], [3, "كل 3 أشهر"], [6, "كل 6 أشهر"], [12, "سنوياً"]];
export const everyLabel = (m: number) => EVERY_OPTIONS.find((o) => o[0] === m)?.[1] ?? `كل ${m} أشهر`;

const at = (y: number, m: number, day: number) => new Date(Date.UTC(y, m, Math.min(day, 28)));
// أول موعد من اليوم فصاعداً في اليوم المحدد من الشهر
export function firstRun(today: Date, day: number) {
  const d = at(today.getUTCFullYear(), today.getUTCMonth(), day);
  return d < today ? at(today.getUTCFullYear(), today.getUTCMonth() + 1, day) : d;
}
export function advanceRun(from: Date, everyMonths: number, day: number, today: Date) {
  let d = at(from.getUTCFullYear(), from.getUTCMonth() + everyMonths, day);
  while (d <= today) d = at(d.getUTCFullYear(), d.getUTCMonth() + everyMonths, day);
  return d;
}
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export const periodLabel = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;

// إنشاء معاملات الدوريات المستحقة (يُستدعى من التذكيرات اليومية)
export async function runRecurring(db: PrismaClient, today: Date) {
  const { pickAssignee } = await import("./transactions");
  const { serviceDefaults } = await import("./tx-workflow");
  const { notify } = await import("./notifications");
  const { txNumber } = await import("./format");
  const due = await db.txRecurring.findMany({
    where: { active: true, nextRunAt: { lte: today }, company: { client: { archivedAt: null } } },
    include: { serviceType: { select: { govEntityId: true } } },
  });
  const firstStage = due.length ? await db.stage.findFirst({ where: { active: true, kind: "OPEN" }, orderBy: { order: "asc" } }) : null;
  if (!firstStage) return 0;
  let created = 0;
  for (const r of due) {
    // حجز الدورة أولاً حتى لا تتكرر المعاملة لو تكرر التشغيل
    const next = advanceRun(r.nextRunAt, r.everyMonths, r.dayOfMonth, today);
    const claimed = await db.txRecurring.updateMany({ where: { id: r.id, nextRunAt: r.nextRunAt }, data: { nextRunAt: next, lastRunAt: new Date() } });
    if (!claimed.count) continue;
    const assignee = r.assigneeId
      ? await db.user.findFirst({ where: { id: r.assigneeId, active: true }, select: { id: true, name: true } })
      : await pickAssignee(db, r.serviceTypeId);
    const tx = await db.transaction.create({
      data: {
        number: await nextTxNumber(),
        title: `${r.title} — ${periodLabel(r.nextRunAt)}`, description: r.description, companyId: r.companyId,
        serviceTypeId: r.serviceTypeId, govEntityId: r.serviceType?.govEntityId ?? null, fee: r.fee, priority: r.priority,
        stageId: firstStage.id, createdById: r.createdById, assigneeId: assignee?.id ?? null, recurringId: r.id,
        ...(await serviceDefaults(db, r.serviceTypeId, null, r.companyId)),
        events: { create: [
          { stageId: firstStage.id, note: `أُنشئت تلقائياً من المعاملات الدورية (${everyLabel(r.everyMonths)})`, userId: r.createdById },
          ...(assignee ? [{ type: "ASSIGN" as const, userId: r.createdById, targetUserId: assignee.id, createdAt: new Date(Date.now() + 1000), note: `أُسندت تلقائياً إلى ${assignee.name}` }] : []),
        ] },
      },
    });
    if (assignee) {
      await notify({ to: [assignee.id], kind: "TRANSACTION", href: `/requests/all/${tx.id}`, title: `معاملة دورية جديدة ${txNumber(tx.number)} — بانتظار استلامك`, body: tx.title });
    }
    const creator = await db.user.findUnique({ where: { id: r.createdById }, select: { id: true, name: true } });
    if (creator) await (await import("./handoffs")).applyServiceHandoffs(tx, creator);
    created++;
  }
  return created;
}

// ===== الأيام بين تاريخين =====
export const daysBetween = (a: Date, b: Date) => Math.max(0, (b.getTime() - a.getTime()) / DAY_MS);
