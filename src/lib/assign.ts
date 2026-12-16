// التوزيع التلقائي حسب المهارة: يرتّب المرشحين (المدرجين في التوزيع ممن يتولّون الخدمة) بنقاط واضحة:
// التخصص في الخدمة، والخبرة فيها، وتقييم العملاء عليها، مطروحاً منها الانشغال والتأخير — ويستبعد من في إجازة اليوم
// ومن بلغ الحد الأعلى للمعاملات الجارية. وضع «الأقل انشغالاً» يبقى متاحاً.
import type { PrismaClient } from "@prisma/client";
import { DAY_MS, riyadhToday } from "./time";
import { absentEmployeeIds } from "./presence";

export type AssignSettings = { mode: "skill" | "load"; skipOnLeave: boolean; skipAbsent: boolean; maxOpen: number };
export const DEFAULT_ASSIGN: AssignSettings = { mode: "skill", skipOnLeave: true, skipAbsent: true, maxOpen: 0 };
export const ASSIGN_KEY = "auto-assign";
export const WEIGHTS = { specialist: 20, perDone: 1, maxDone: 20, perRatingPoint: 5, perOpen: 4, perOverdue: 6 };

export async function getAssignSettings(db: PrismaClient): Promise<AssignSettings> {
  const row = await db.appMeta.findUnique({ where: { key: ASSIGN_KEY } });
  try { return row ? { ...DEFAULT_ASSIGN, ...JSON.parse(row.value) } : DEFAULT_ASSIGN; } catch { return DEFAULT_ASSIGN; }
}

export type Candidate = {
  id: string; name: string; specialist: boolean; open: number; overdue: number; done: number; rating: number | null; ratings: number;
  onLeave: boolean; absent: boolean; full: boolean; score: number; reason: string; // onLeave = غير متاح اليوم (إجازة أو غياب)
};

/** ترتيب المرشحين لخدمة (الأول هو المختار) */
export async function rankCandidates(db: PrismaClient, serviceTypeId: string | null, s?: AssignSettings): Promise<Candidate[]> {
  const set = s ?? (await getAssignSettings(db));
  const today = riyadhToday();
  const since = new Date(today.getTime() - 180 * DAY_MS);
  // توجيه المعاملة لإدارتها: إن ارتبطت الخدمة بإدارة وفي المجموعة أعضاء منها، يُختار من بينهم فقط
  const svc = serviceTypeId ? await db.serviceType.findUnique({ where: { id: serviceTypeId }, select: { orgUnit: { select: { id: true, name: true } } } }) : null;
  const pool = await db.user.findMany({
    where: { active: true, autoAssign: true, OR: [{ assignableServices: { none: {} } }, ...(serviceTypeId ? [{ assignableServices: { some: { id: serviceTypeId } } }] : [])] },
    select: {
      id: true, name: true,
      assignableServices: serviceTypeId ? { where: { id: serviceTypeId }, select: { id: true } } : { select: { id: true }, take: 0 },
      employee: { select: { id: true, hireDate: true, orgUnitId: true, leaveRequests: { where: { status: "APPROVED", kind: "LEAVE", startDate: { lte: today }, endDate: { gte: today } }, select: { id: true }, take: 1 } } },
      _count: { select: { assignedTransactions: { where: { stage: { kind: "OPEN" } } } } },
    },
  });
  const unit = svc?.orgUnit ?? null;
  const unitIds = new Set(unit ? pool.filter((u) => u.employee?.orgUnitId === unit.id).map((u) => u.id) : []);
  const users = pool;
  if (users.length === 0) return [];
  const absentIds = set.skipAbsent ? await absentEmployeeIds(users.flatMap((u) => (u.employee ? [u.employee] : []))) : new Set<string>();
  const ids = users.map((u) => u.id);
  const [overdue, done, ratings] = await Promise.all([
    db.transaction.groupBy({ by: ["assigneeId"], where: { assigneeId: { in: ids }, stage: { kind: "OPEN" }, waitingSince: null, dueDate: { lt: today } }, _count: true }),
    serviceTypeId ? db.transaction.groupBy({ by: ["assigneeId"], where: { assigneeId: { in: ids }, serviceTypeId, stage: { kind: "DONE" }, stageChangedAt: { gte: since } }, _count: true }) : Promise.resolve([]),
    serviceTypeId ? db.txRating.groupBy({ by: ["userId"], where: { userId: { in: ids }, createdAt: { gte: since }, transaction: { serviceTypeId } }, _avg: { score: true }, _count: true }) : Promise.resolve([]),
  ]);
  const list: Candidate[] = users.map((u) => {
    const specialist = u.assignableServices.length > 0;
    const open = u._count.assignedTransactions;
    const od = overdue.find((x) => x.assigneeId === u.id)?._count ?? 0;
    const dn = done.find((x) => x.assigneeId === u.id)?._count ?? 0;
    const rt = ratings.find((x) => x.userId === u.id);
    const rating = rt?._avg.score ?? null, nRatings = rt?._count ?? 0;
    const absent = !!u.employee && absentIds.has(u.employee.id);
    const onLeave = (set.skipOnLeave && (u.employee?.leaveRequests.length ?? 0) > 0) || absent;
    const full = set.maxOpen > 0 && open >= set.maxOpen;
    const score = set.mode === "load" ? -open
      : (specialist ? WEIGHTS.specialist : 0) + Math.min(dn, WEIGHTS.maxDone) * WEIGHTS.perDone
        + (rating !== null && nRatings >= 3 ? (rating - 3) * WEIGHTS.perRatingPoint : 0) - open * WEIGHTS.perOpen - od * WEIGHTS.perOverdue;
    const fromUnit = unitIds.has(u.id) ? `من ${unit!.name}` : "";
    const parts = set.mode === "load" ? [fromUnit, `${open} جارية`].filter(Boolean) : [
      fromUnit,
      specialist ? "متخصص في الخدمة" : "يتولى كل الخدمات",
      dn ? `أنجز ${dn} منها خلال 6 أشهر` : "",
      rating !== null && nRatings >= 3 ? `تقييمه فيها ${Math.round(rating * 10) / 10}` : "",
      `${open} جارية`, od ? `${od} متأخرة` : "",
    ].filter(Boolean);
    return { id: u.id, name: u.name, specialist, open, overdue: od, done: dn, rating: rating === null ? null : Math.round(rating * 10) / 10, ratings: nRatings, onLeave, absent, full, score: Math.round(score * 10) / 10, reason: parts.join("، ") };
  });
  // أعضاء إدارة الخدمة فقط ما دام فيهم حاضر؛ وإن غابوا جميعاً يُختار من الكل حتى لا تبقى المعاملة بلا مسؤول
  const unitList = list.filter((c) => unitIds.has(c.id));
  const use = unitList.some((c) => !c.onLeave) ? unitList : list;
  // المتاحون أولاً (ليسوا في إجازة ولم يبلغوا الحد)، ثم بالنقاط، ثم الأقل انشغالاً، ثم الاسم
  return use.sort((a, b) => Number(a.onLeave || a.full) - Number(b.onLeave || b.full) || b.score - a.score || a.open - b.open || a.name.localeCompare(b.name, "ar"));
}

/** المرشح المختار: المتاح الأعلى نقاطاً؛ إن لم يتح أحد فالأقل انشغالاً ممن ليسوا في إجازة أو غائبين */
export async function pickBest(db: PrismaClient, serviceTypeId: string | null) {
  const s = await getAssignSettings(db);
  const ranked = await rankCandidates(db, serviceTypeId, s);
  const free = ranked.find((c) => !c.onLeave && !c.full);
  if (free) return { id: free.id, name: free.name, reason: `${s.mode === "skill" ? "الأنسب بالمهارة" : "الأقل انشغالاً"}: ${free.reason}` };
  const fallback = ranked.filter((c) => !c.onLeave).sort((a, b) => a.open - b.open)[0];
  return fallback ? { id: fallback.id, name: fallback.name, reason: `الكل بلغ الحد الأعلى — الأقل انشغالاً: ${fallback.open} جارية` } : null;
}
