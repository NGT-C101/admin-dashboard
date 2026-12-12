import "server-only";
// شاشة المكتب (تلفزيون): رابط عام بلا تسجيل دخول يعرض مؤشرات المعاملات ولوحة الشرف والإعلانات العامة.
// لا يعرض أسماء العملاء ولا مبالغ مالية.
import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { leaderboard } from "@/lib/points";
import { DAY_MS, riyadhToday } from "@/lib/time";

export type BoardSettings = { token: string | null; since: string | null; showLeaderboard: boolean; showDue: boolean };
const KEY = "office-board";
const DEFAULT: BoardSettings = { token: null, since: null, showLeaderboard: true, showDue: true };

export async function getBoardSettings(): Promise<BoardSettings> {
  const row = await db.appMeta.findUnique({ where: { key: KEY } });
  try { return row ? { ...DEFAULT, ...JSON.parse(row.value) } : DEFAULT; } catch { return DEFAULT; }
}
export async function saveBoardSettings(s: BoardSettings) {
  const value = JSON.stringify(s);
  await db.appMeta.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}
export const newBoardToken = () => randomBytes(16).toString("hex");
export const boardPath = (token: string) => `/board/${token}`;

const first = (name: string) => name.split(/\s+/)[0];

export async function boardData(s: BoardSettings) {
  const today = riyadhToday();
  const tomorrow = new Date(today.getTime() + DAY_MS);
  const month = today.toISOString().slice(0, 7);
  const monthStart = new Date(`${month}-01T00:00:00Z`);
  const [stages, open, waiting, overdue, doneToday, doneMonth, newToday, due, announcements, board] = await Promise.all([
    db.stage.findMany({ where: { active: true, kind: "OPEN" }, orderBy: { order: "asc" }, select: { id: true, name: true, _count: { select: { transactions: true } } } }),
    db.transaction.count({ where: { stage: { kind: "OPEN" } } }),
    db.transaction.count({ where: { stage: { kind: "OPEN" }, waitingSince: { not: null } } }),
    db.transaction.count({ where: { stage: { kind: "OPEN" }, waitingSince: null, dueDate: { lt: today } } }),
    db.transaction.count({ where: { stage: { kind: "DONE" }, events: { some: { createdAt: { gte: new Date(today.getTime() - 3 * 3600_000), lt: new Date(tomorrow.getTime() - 3 * 3600_000) }, stage: { kind: "DONE" } } } } }),
    db.transaction.count({ where: { stage: { kind: "DONE" }, events: { some: { createdAt: { gte: monthStart }, stage: { kind: "DONE" } } } } }),
    db.transaction.count({ where: { createdAt: { gte: new Date(today.getTime() - 3 * 3600_000) } } }),
    s.showDue ? db.transaction.findMany({
      where: { stage: { kind: "OPEN" }, confidential: false, dueDate: { lt: tomorrow } },
      orderBy: { dueDate: "asc" }, take: 8,
      select: { number: true, dueDate: true, waitingSince: true, serviceType: { select: { name: true } }, title: true, stage: { select: { name: true } }, assignee: { select: { name: true } } },
    }) : Promise.resolve([]),
    db.announcement.findMany({
      where: { archivedAt: null, departments: { isEmpty: true }, publishAt: { lte: new Date() }, OR: [{ pinned: true }, { urgent: true }, { publishAt: { gte: new Date(Date.now() - 7 * DAY_MS) } }], AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }] },
      orderBy: [{ urgent: "desc" }, { publishAt: "desc" }], take: 3, select: { id: true, title: true, urgent: true },
    }),
    s.showLeaderboard ? leaderboard(month) : Promise.resolve([]),
  ]);
  return {
    today, stages: stages.map((x) => ({ name: x.name, count: x._count.transactions })), open, waiting, overdue, doneToday, doneMonth, newToday,
    due: due.map((t) => ({ number: t.number, service: t.serviceType?.name ?? t.title, stage: t.stage.name, who: t.assignee ? first(t.assignee.name) : "—", late: !!t.dueDate && t.dueDate < today && !t.waitingSince, waiting: !!t.waitingSince })),
    announcements,
    top: board.filter((r) => r.points > 0).slice(0, 5).map((r) => ({ name: r.name, points: r.points, done: r.done, badges: r.badges.map((b) => b.icon) })),
  };
}
