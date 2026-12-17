import "server-only";
// النقاط والشارات: تُحتسب من العمل الفعلي (بلا إدخال يدوي) — معاملات منجزة وفي موعدها، تقييمات العملاء،
// استبيانات الرضا، والحضور المنضبط. الشارات شهرية ومراحل تراكمية.
import { lateMinutes } from "@/lib/attendance";
import { db } from "@/lib/db";
import { getSchedule } from "@/lib/schedule";
import { dateKey, monthBounds } from "@/lib/time";
import { rosterMap, shiftSchedule } from "@/lib/shift-server";

export const POINTS = { done: 10, onTime: 5, rating5: 5, rating4: 2, ratingLow: -3, csat5: 3, onTimeDay: 1 };

export type Badge = { key: string; icon: string; label: string; hint: string };
export const BADGES: Record<string, Badge> = {
  champion: { key: "champion", icon: "🏆", label: "بطل الشهر", hint: "الأعلى نقاطاً في الشهر" },
  achiever: { key: "achiever", icon: "⚡", label: "المنجز", hint: "20 معاملة منجزة أو أكثر في الشهر" },
  star: { key: "star", icon: "⭐", label: "نجم التقييم", hint: "متوسط تقييم 4.8 فأكثر من 3 تقييمات على الأقل" },
  punctual: { key: "punctual", icon: "⏱️", label: "في الموعد دائماً", hint: "5 معاملات منجزة أو أكثر كلها في موعدها" },
  disciplined: { key: "disciplined", icon: "🕘", label: "المنضبط", hint: "15 يوم حضور أو أكثر بلا أي تأخير" },
  m10: { key: "m10", icon: "🥉", label: "10 معاملات", hint: "أنجز 10 معاملات منذ البداية" },
  m50: { key: "m50", icon: "🥈", label: "50 معاملة", hint: "أنجز 50 معاملة منذ البداية" },
  m100: { key: "m100", icon: "🥇", label: "100 معاملة", hint: "أنجز 100 معاملة منذ البداية" },
  m500: { key: "m500", icon: "💎", label: "500 معاملة", hint: "أنجز 500 معاملة منذ البداية" },
};

export type ScoreRow = {
  userId: string; name: string; points: number;
  done: number; onTime: number; late: number; ratingAvg: number | null; ratings: number; ratingPts: number; csatPts: number;
  presentDays: number; onTimeDays: number; lifetime: number; badges: Badge[]; rank: number;
};

const toDay = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);

/** لوحة الشرف لشهر: كل المستخدمين النشطين المرتبطين بموظف */
export async function leaderboard(month: string): Promise<ScoreRow[]> {
  const { start, end } = monthBounds(month);
  return scoresBetween(start, end);
}

/** النقاط والشارات لأي فترة (الشهر، أو آخر 7 أيام لموظف الأسبوع) */
export async function scoresBetween(start: Date, end: Date): Promise<ScoreRow[]> {
  const users = await db.user.findMany({ where: { active: true, employee: { isNot: null } }, select: { id: true, name: true, employee: { select: { id: true } } } });
  const ids = users.map((u) => u.id);
  const [txs, ratings, surveys, att, schedule, lifetime, roster] = await Promise.all([
    db.transaction.findMany({
      where: { assigneeId: { in: ids }, stage: { kind: "DONE" }, events: { some: { createdAt: { gte: start, lt: end }, stage: { kind: "DONE" } } } },
      select: { assigneeId: true, dueDate: true, events: { where: { stage: { kind: "DONE" } }, select: { createdAt: true }, orderBy: { createdAt: "asc" }, take: 1 } },
    }),
    db.txRating.findMany({ where: { userId: { in: ids }, createdAt: { gte: start, lt: end } }, select: { userId: true, score: true } }),
    db.survey.findMany({ where: { employeeId: { in: ids }, status: "ANSWERED", answeredAt: { gte: start, lt: end }, overall: 5 }, select: { employeeId: true } }),
    db.attendance.findMany({ where: { employeeId: { in: users.map((u) => u.employee!.id) }, date: { gte: start, lt: end }, checkIn: { not: null } }, select: { employeeId: true, date: true, checkIn: true } }),
    getSchedule(),
    db.transaction.groupBy({ by: ["assigneeId"], where: { assigneeId: { in: ids }, stage: { kind: "DONE" } }, _count: true }),
    rosterMap(users.map((u) => u.employee!.id), start, end), // الوردية تحدد موعد الحضور لمن له جدول
  ]);

  const rows: ScoreRow[] = users.map((u) => {
    const mine = txs.filter((t) => t.assigneeId === u.id && t.events[0] && t.events[0].createdAt >= start);
    const late = mine.filter((t) => t.dueDate && toDay(t.events[0].createdAt) > toDay(t.dueDate)).length;
    const done = mine.length, onTime = done - late;
    const rs = ratings.filter((r) => r.userId === u.id);
    const ratingPts = rs.reduce((s, r) => s + (r.score >= 5 ? POINTS.rating5 : r.score === 4 ? POINTS.rating4 : r.score <= 2 ? POINTS.ratingLow : 0), 0);
    const ratingAvg = rs.length ? Math.round((rs.reduce((s, r) => s + r.score, 0) / rs.length) * 10) / 10 : null;
    const csatPts = surveys.filter((s) => s.employeeId === u.id).length * POINTS.csat5;
    const days = att.filter((a) => a.employeeId === u.employee!.id);
    const onTimeDays = days.filter((a) => lateMinutes(a.checkIn!, shiftSchedule(roster.get(`${a.employeeId}|${dateKey(a.date)}`), schedule) ?? schedule) === 0).length;
    const points = done * POINTS.done + onTime * POINTS.onTime + ratingPts + csatPts + onTimeDays * POINTS.onTimeDay;
    const life = lifetime.find((l) => l.assigneeId === u.id)?._count ?? 0;
    const badges: Badge[] = [];
    if (done >= 20) badges.push(BADGES.achiever);
    if (ratingAvg !== null && rs.length >= 3 && ratingAvg >= 4.8) badges.push(BADGES.star);
    if (done >= 5 && late === 0) badges.push(BADGES.punctual);
    if (days.length >= 15 && onTimeDays === days.length) badges.push(BADGES.disciplined);
    const milestone = life >= 500 ? BADGES.m500 : life >= 100 ? BADGES.m100 : life >= 50 ? BADGES.m50 : life >= 10 ? BADGES.m10 : null;
    if (milestone) badges.push(milestone);
    return { userId: u.id, name: u.name, points, done, onTime, late, ratingAvg, ratings: rs.length, ratingPts, csatPts, presentDays: days.length, onTimeDays, lifetime: life, badges, rank: 0 };
  }).sort((a, b) => b.points - a.points || b.done - a.done || a.name.localeCompare(b.name, "ar"));
  // ترتيب متساوٍ للنقاط المتساوية
  rows.forEach((r, i) => { r.rank = i > 0 && rows[i - 1].points === r.points ? rows[i - 1].rank : i + 1; });
  if (rows[0]?.points > 0) for (const r of rows.filter((x) => x.rank === 1)) r.badges.unshift(BADGES.champion);
  return rows;
}
