// الإسناد بين الإدارات: نطاق الموظف التنظيمي، وارد الإدارة، الصلاحيات، دليل الأقسام، وإنشاء الإسناد
import "server-only";
import { cache } from "react";
import type { HandoffKind, Prisma } from "@prisma/client";
import { can, type CurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { txNumber } from "@/lib/format";
import { type DirSection, addWorkDays, handoffNumber, readTemplates } from "@/lib/handoff-labels";
import { notify, sectionUsers } from "@/lib/notifications";
import { absentEmployeeIds } from "@/lib/presence";
import { riyadhToday } from "@/lib/time";
import { canSeeTx } from "@/lib/transactions";

export type OrgScope = { sectionIds: Set<string>; unitIds: Set<string>; managedSections: Set<string>; managedUnits: Set<string> };

// أقسام وإدارات الموظف، وما يديره منها
export const orgScope = cache(async (employeeId: string | null): Promise<OrgScope> => {
  const empty: OrgScope = { sectionIds: new Set(), unitIds: new Set(), managedSections: new Set(), managedUnits: new Set() };
  if (!employeeId) return empty;
  const e = await db.employee.findUnique({
    where: { id: employeeId },
    select: {
      orgUnitId: true, orgDepartment: true, orgUnit: { select: { sectionId: true } },
      managedOrgUnits: { select: { id: true, sectionId: true } }, managedOrgSections: { select: { id: true } },
    },
  });
  if (!e) return empty;
  const sectionIds = new Set<string>();
  if (e.orgUnit) sectionIds.add(e.orgUnit.sectionId);
  if (e.orgDepartment) {
    const s = await db.orgSection.findUnique({ where: { name: e.orgDepartment }, select: { id: true } });
    if (s) sectionIds.add(s.id);
  }
  return {
    sectionIds, unitIds: new Set(e.orgUnitId ? [e.orgUnitId] : []),
    managedSections: new Set(e.managedOrgSections.map((s) => s.id)),
    managedUnits: new Set(e.managedOrgUnits.map((u) => u.id)),
  };
});

// ما يصل لوارد الموظف: المسند إليه، وغير المستلم في إدارته/قسمه، وكل ما في القسم/الإدارة التي يديرها
export function inboxWhere(user: CurrentUser, s: OrgScope): Prisma.TxHandoffWhereInput {
  if (user.isAdmin) return {};
  return {
    OR: [
      { assigneeId: user.id },
      { assigneeId: null, unitId: { in: [...s.unitIds] } },
      { assigneeId: null, unitId: null, sectionId: { in: [...s.sectionIds] } },
      { sectionId: { in: [...s.managedSections] } },
      { unitId: { in: [...s.managedUnits] } },
    ],
  };
}

type H = { sectionId: string; unitId: string | null; assigneeId: string | null; createdById: string };
export const managesHandoff = (user: CurrentUser, s: OrgScope, h: H) =>
  user.isAdmin || s.managedSections.has(h.sectionId) || (!!h.unitId && s.managedUnits.has(h.unitId));
const member = (s: OrgScope, h: H) => (h.unitId ? s.unitIds.has(h.unitId) : s.sectionIds.has(h.sectionId));
// يعمل عليه: المسند إليه، أو عضو الإدارة إن لم يُستلم بعد، أو مديرها
export const actsOnHandoff = (user: CurrentUser, s: OrgScope, h: H) =>
  h.assigneeId === user.id || (!h.assigneeId && member(s, h)) || managesHandoff(user, s, h);
// يراه: من يعمل عليه، وطالبه، ومن يرى المعاملة نفسها
export const seesHandoff = (user: CurrentUser, s: OrgScope, h: H, tx: { confidential: boolean; assigneeId: string | null; participants?: { userId: string }[] }) =>
  actsOnHandoff(user, s, h) || h.createdById === user.id || (can(user, "requests") && canSeeTx(user, tx));

// دليل الأقسام: الإدارات وأعضاؤها مع الانشغال والغياب اليوم
export async function sectionDirectory(): Promise<DirSection[]> {
  const [sections, emps, editors] = await Promise.all([
    db.orgSection.findMany({
      orderBy: [{ order: "asc" }, { name: "asc" }],
      select: { id: true, name: true, icon: true, handoffDays: true, managerId: true, units: { orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true, managerId: true } } },
    }),
    db.employee.findMany({
      where: { status: { not: "TERMINATED" } },
      select: { id: true, fullName: true, jobTitle: true, hireDate: true, userId: true, orgUnitId: true, orgDepartment: true, orgUnit: { select: { sectionId: true } }, user: { select: { active: true } } },
      orderBy: { fullName: "asc" },
    }),
    sectionUsers("requests", "EDIT"),
  ]);
  const userIds = emps.flatMap((e) => (e.userId && e.user?.active ? [e.userId] : []));
  const [txLoad, hoLoad, away] = await Promise.all([
    db.transaction.groupBy({ by: ["assigneeId"], where: { assigneeId: { in: userIds }, stage: { kind: "OPEN" } }, _count: true }),
    db.txHandoff.groupBy({ by: ["assigneeId"], where: { assigneeId: { in: userIds }, status: "OPEN" }, _count: true }),
    absentEmployeeIds(emps),
  ]);
  const load = new Map<string, number>();
  for (const r of [...txLoad, ...hoLoad]) if (r.assigneeId) load.set(r.assigneeId, (load.get(r.assigneeId) ?? 0) + r._count);
  const canTake = new Set(editors);
  const byName = new Map(sections.map((s) => [s.name, s.id]));

  return sections.map((s) => {
    const unitMgrs = new Set(s.units.map((u) => u.managerId).filter(Boolean));
    const members = emps
      .filter((e) => (e.orgUnit?.sectionId ?? (e.orgDepartment ? byName.get(e.orgDepartment) : undefined)) === s.id)
      .map((e) => {
        const uid = e.userId && e.user?.active ? e.userId : null;
        return {
          userId: uid, name: e.fullName, jobTitle: e.jobTitle, unitId: e.orgUnit?.sectionId === s.id ? e.orgUnitId : null,
          open: uid ? load.get(uid) ?? 0 : 0, away: away.has(e.id), manager: s.managerId === e.id || unitMgrs.has(e.id),
          canTake: !!uid && canTake.has(uid),
        };
      });
    return { id: s.id, name: s.name, icon: s.icon, days: s.handoffDays, units: s.units.map((u) => ({ id: u.id, name: u.name })), members };
  });
}

// من يُبلَّغ بإسناد جديد بلا موظف محدد: مدير الإدارة (أو القسم)، وإلا كل أعضائها
export async function handoffRecipients(sectionId: string, unitId: string | null): Promise<string[]> {
  const sec = await db.orgSection.findUnique({
    where: { id: sectionId },
    select: { name: true, manager: { select: { userId: true } }, units: { where: unitId ? { id: unitId } : { id: "__none__" }, select: { manager: { select: { userId: true } } } } },
  });
  if (!sec) return [];
  const mgr = sec.units[0]?.manager?.userId ?? sec.manager?.userId;
  if (mgr) return [mgr];
  const members = await db.employee.findMany({
    where: { status: { not: "TERMINATED" }, userId: { not: null }, ...(unitId ? { orgUnitId: unitId } : { OR: [{ orgUnit: { sectionId } }, { orgDepartment: sec.name }] }) },
    select: { userId: true },
  });
  return members.map((m) => m.userId!);
}

// وسم المرفقات: مرفقات الطلب ومخرجات الرد
export const ASK_DOC = "مرفق الطلب";
export const RESULT_DOC = "مخرجات الرد";

export const handoffHref = (id: string) => `/handoffs/${id}`;

// إنشاء طلب داخلي أو تحويل لإدارة (بلا موظف أو لموظف) — مع حدث في سجل المعاملة وإشعار
export async function openHandoff(d: {
  tx: { id: string; number: number; title: string; assigneeId: string | null };
  kind: HandoffKind; sectionId: string; unitId: string | null; assigneeId: string | null;
  task: string | null; dueDate: Date | null; actorId: string; actorName: string; auto?: boolean;
  files?: { name: string; mime: string; size: number; key: string }[];
}) {
  const sec = await db.orgSection.findUnique({ where: { id: d.sectionId }, select: { name: true, handoffDays: true } });
  if (!sec) throw new Error("section");
  const unit = d.unitId ? await db.orgUnit.findFirst({ where: { id: d.unitId, sectionId: d.sectionId }, select: { name: true } }) : null;
  const to = d.assigneeId ? await db.user.findUnique({ where: { id: d.assigneeId }, select: { name: true } }) : null;
  const due = d.dueDate ?? (d.kind === "REQUEST" && sec.handoffDays ? addWorkDays(riyadhToday(), sec.handoffDays) : null);
  const where = `${sec.name}${unit ? ` / ${unit.name}` : ""}${to ? ` — ${to.name}` : ""}`;

  const h = await db.$transaction(async (t) => {
    const h = await t.txHandoff.create({
      data: {
        transactionId: d.tx.id, kind: d.kind, sectionId: d.sectionId, unitId: unit ? d.unitId : null, assigneeId: d.assigneeId,
        task: d.task, dueDate: due, auto: !!d.auto, createdById: d.actorId, claimedAt: d.assigneeId ? new Date() : null,
        documents: d.files?.length ? { create: d.files.map((f) => ({ type: "OTHER" as const, title: ASK_DOC, fileName: f.name, mimeType: f.mime, size: f.size, storageKey: f.key, uploadedById: d.actorId })) } : undefined,
      },
    });
    await t.transactionEvent.create({
      data: {
        transactionId: d.tx.id, userId: d.actorId, type: "HANDOFF", targetUserId: d.assigneeId,
        note: `${d.kind === "TRANSFER" ? "تحويل المعاملة إلى" : `طلب داخلي ${handoffNumber(h.number)} إلى`} ${where}${d.auto ? " (تلقائي من قالب الخدمة)" : ""}${d.task ? `\n${d.task}` : ""}`,
      },
    });
    return h;
  });
  const to2 = d.assigneeId ? [d.assigneeId] : await handoffRecipients(d.sectionId, unit ? d.unitId : null);
  await notify({
    to: to2, actorId: d.auto ? null : d.actorId, kind: "TRANSACTION", href: handoffHref(h.id),
    title: d.kind === "TRANSFER"
      ? `${d.actorName} حوّل المعاملة ${txNumber(d.tx.number)} إلى ${d.assigneeId ? "حضرتك" : `إدارة ${unit?.name ?? sec.name}`}`
      : `طلب من ${d.actorName} على المعاملة ${txNumber(d.tx.number)} — ${unit?.name ?? sec.name}`,
    body: d.task ?? d.tx.title,
  });
  return h;
}

// تنبيه يومي: المتأخر عن موعده → المسؤول عنه (أو مدير الإدارة) ثم مدير القسم من اليوم الثالث،
// وغير المستلم في الوارد منذ يوم عمل → مدير الإدارة (أو أعضاؤها)
export async function handoffAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  const DAY = 86_400_000;
  const rows = await db.txHandoff.findMany({
    where: { status: "OPEN", OR: [{ dueDate: { lt: today } }, { assigneeId: null, createdAt: { lt: new Date(Date.now() - DAY) } }] },
    select: {
      id: true, number: true, kind: true, dueDate: true, assigneeId: true, sectionId: true, unitId: true, createdAt: true,
      section: { select: { name: true, manager: { select: { userId: true } } } }, unit: { select: { name: true } }, transaction: { select: { number: true } },
    },
  });
  let n = 0;
  for (const h of rows) {
    const where = h.unit?.name ?? h.section.name;
    if (h.dueDate && h.dueDate < today) {
      const late = Math.round((today.getTime() - h.dueDate.getTime()) / DAY);
      if (!(await once(`handoff-late:${h.id}:${dateKeyOf(today)}`))) continue;
      const to = h.assigneeId ? [h.assigneeId] : await handoffRecipients(h.sectionId, h.unitId);
      if (late >= 3 && h.section.manager?.userId) to.push(h.section.manager.userId);
      await notify({ to, kind: "TRANSACTION", href: handoffHref(h.id), title: `متأخر: ${handoffNumber(h.number)} لدى ${where} — المعاملة ${txNumber(h.transaction.number)}`, body: `تجاوز موعده بـ ${late} ${late === 1 ? "يوم" : late === 2 ? "يومين" : "أيام"}` });
      n++;
    } else if (!h.assigneeId && (await once(`handoff-unclaimed:${h.id}`))) {
      await notify({ to: await handoffRecipients(h.sectionId, h.unitId), kind: "TRANSACTION", href: handoffHref(h.id), title: `لم يُستلم بعد: ${handoffNumber(h.number)} في وارد ${where}`, body: `المعاملة ${txNumber(h.transaction.number)}` });
      n++;
    }
  }
  return n;
}
const dateKeyOf = (d: Date) => d.toISOString().slice(0, 10);

// طلبات داخلية تلقائية من قالب الخدمة عند فتح معاملة جديدة
export async function applyServiceHandoffs(tx: { id: string; number: number; title: string; assigneeId: string | null; serviceTypeId: string | null }, actor: { id: string; name: string }) {
  if (!tx.serviceTypeId) return 0;
  const st = await db.serviceType.findUnique({ where: { id: tx.serviceTypeId }, select: { handoffTemplates: true } });
  const list = readTemplates(st?.handoffTemplates);
  if (!list.length) return 0;
  const ok = new Set((await db.orgSection.findMany({ where: { id: { in: list.map((t) => t.sectionId) } }, select: { id: true } })).map((s) => s.id));
  let n = 0;
  for (const t of list) {
    if (!ok.has(t.sectionId)) continue;
    await openHandoff({
      tx, kind: "REQUEST", sectionId: t.sectionId, unitId: t.unitId ?? null, assigneeId: null, task: t.task,
      dueDate: t.days ? addWorkDays(riyadhToday(), t.days) : null, actorId: actor.id, actorName: actor.name, auto: true,
    });
    n++;
  }
  return n;
}
