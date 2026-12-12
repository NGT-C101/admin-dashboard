import "server-only";
// شاشة المكتب (تلفزيون): رابط عام بلا تسجيل دخول، شرائح تتبدّل تلقائياً:
// نظرة عامة، الأداء، الجودة والنشاط، الفريق، لوحة الشرف، المناسبات والإنجازات.
// لا يعرض أسماء العملاء ولا مبالغ مالية (التحصيل نسبة مئوية فقط، وبخيار).
import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { getOccasions } from "@/lib/occasions";
import { leaderboard, scoresBetween } from "@/lib/points";
import { riyadhPrayers } from "@/lib/prayer";
import { DAY_MS, riyadhToday } from "@/lib/time";

export type BoardSettings = {
  token: string | null; since: string | null;
  showLeaderboard: boolean; showDue: boolean;
  slideSeconds: number; // مدة الشريحة
  monthlyTarget: number; // هدف المعاملات المنجزة في الشهر (0 = إنجاز الشهر السابق)
  showCollection: boolean; // نسبة تحصيل فواتير الشهر (نسبة فقط)
  showPhotos: boolean; // صور الموظفين
  showComments: boolean; // آخر تعليق إيجابي من استبيانات الرضا (بلا اسم العميل)
  showOccasions: boolean; // أعياد الميلاد وذكرى التعيين والموظفون الجدد
  showPrayer: boolean; // مواقيت الصلاة
};
const KEY = "office-board";
const DEFAULT: BoardSettings = {
  token: null, since: null, showLeaderboard: true, showDue: true,
  slideSeconds: 15, monthlyTarget: 0, showCollection: false, showPhotos: true, showComments: true, showOccasions: true, showPrayer: true,
};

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
const H3 = 3 * 3600_000;
/** مفتاح اليوم بتوقيت الرياض */
const rKey = (d: Date) => new Date(d.getTime() + H3).toISOString().slice(0, 10);
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);
const n = (v: unknown) => Number(v ?? 0);

export async function boardData(s: BoardSettings) {
  const now = new Date();
  const today = riyadhToday();
  const dayStart = new Date(today.getTime() - H3); // بداية اليوم في الرياض
  const tomorrow = new Date(today.getTime() + DAY_MS);
  const month = today.toISOString().slice(0, 7);
  const monthStart = new Date(`${month}-01T00:00:00Z`);
  const lastMonthStart = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() - 1, 1));
  const daysInMonth = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0)).getUTCDate();
  const dom = today.getUTCDate();
  const start14 = new Date(dayStart.getTime() - 13 * DAY_MS);
  const from = new Date(Math.min(start14.getTime(), lastMonthStart.getTime() - H3));

  const [stages, open, waiting, overdue, created, doneEvents, due, announcements, monthBoard, week, csat, comment, activity, invoices, emps, leaves, att, loads, occasions] = await Promise.all([
    db.stage.findMany({ where: { active: true, kind: "OPEN" }, orderBy: { order: "asc" }, select: { name: true, _count: { select: { transactions: true } } } }),
    db.transaction.count({ where: { stage: { kind: "OPEN" } } }),
    db.transaction.count({ where: { stage: { kind: "OPEN" }, waitingSince: { not: null } } }),
    db.transaction.count({ where: { stage: { kind: "OPEN" }, waitingSince: null, dueDate: { lt: today } } }),
    db.transaction.findMany({ where: { createdAt: { gte: from } }, select: { createdAt: true, serviceTypeId: true, serviceType: { select: { name: true } } } }),
    db.transactionEvent.findMany({
      where: { createdAt: { gte: new Date(Math.min(from.getTime(), now.getTime() - 90 * DAY_MS)) }, stage: { kind: "DONE" }, transaction: { stage: { kind: "DONE" } } },
      orderBy: { createdAt: "asc" },
      select: { transactionId: true, createdAt: true, transaction: { select: { number: true, confidential: true, createdAt: true, dueDate: true, serviceTypeId: true, title: true, serviceType: { select: { name: true } }, assignee: { select: { name: true } } } } },
    }),
    s.showDue ? db.transaction.findMany({
      where: { stage: { kind: "OPEN" }, confidential: false, dueDate: { lt: tomorrow } },
      orderBy: { dueDate: "asc" }, take: 8,
      select: { number: true, dueDate: true, waitingSince: true, serviceType: { select: { name: true } }, title: true, stage: { select: { name: true } }, assignee: { select: { name: true } } },
    }) : Promise.resolve([]),
    db.announcement.findMany({
      where: { archivedAt: null, departments: { isEmpty: true }, publishAt: { lte: now }, OR: [{ pinned: true }, { urgent: true }, { publishAt: { gte: new Date(now.getTime() - 7 * DAY_MS) } }], AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }] },
      orderBy: [{ urgent: "desc" }, { publishAt: "desc" }], take: 5, select: { id: true, title: true, urgent: true },
    }),
    s.showLeaderboard ? leaderboard(month) : Promise.resolve([]),
    scoresBetween(new Date(dayStart.getTime() - 6 * DAY_MS), new Date(dayStart.getTime() + DAY_MS)),
    db.survey.aggregate({ where: { status: "ANSWERED", answeredAt: { gte: monthStart }, overall: { not: null } }, _avg: { overall: true, nps: true }, _count: { overall: true } }),
    s.showComments ? db.survey.findFirst({ where: { status: "ANSWERED", overall: { gte: 4 }, comment: { not: null }, answeredAt: { gte: new Date(now.getTime() - 60 * DAY_MS) } }, orderBy: { answeredAt: "desc" }, select: { comment: true, overall: true } }) : Promise.resolve(null),
    db.transactionEvent.findMany({ where: { createdAt: { gte: new Date(dayStart.getTime() - 27 * DAY_MS) }, byClient: false }, select: { createdAt: true } }),
    s.showCollection ? db.invoice.findMany({ where: { kind: "INVOICE", status: "ISSUED", issueDate: { gte: monthStart } }, select: { total: true, paid: true, credited: true, debited: true } }) : Promise.resolve([]),
    db.employee.findMany({ where: { status: { not: "TERMINATED" } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, jobTitle: true, photoKey: true, photoUpdatedAt: true, userId: true } }),
    db.leaveRequest.findMany({ where: { status: "APPROVED", kind: "LEAVE", startDate: { lte: today }, endDate: { gte: today } }, select: { employeeId: true } }),
    db.attendance.findMany({ where: { date: today, checkIn: { not: null } }, select: { employeeId: true, checkOut: true } }),
    db.transaction.groupBy({ by: ["assigneeId"], where: { stage: { kind: "OPEN" }, assigneeId: { not: null } }, _count: true }),
    s.showOccasions ? getOccasions(30) : Promise.resolve([]),
  ]);

  // أول انتقال لـ«منجزة» لكل معاملة
  const seen = new Set<string>();
  const done = doneEvents.filter((e) => (seen.has(e.transactionId) ? false : (seen.add(e.transactionId), true)));
  const inRange = (d: Date, a: Date, b: Date) => d >= a && d < b;
  const doneToday = done.filter((e) => e.createdAt >= dayStart).length;
  const doneYesterday = done.filter((e) => inRange(e.createdAt, new Date(dayStart.getTime() - DAY_MS), dayStart)).length;
  const mStart = new Date(monthStart.getTime() - H3), lmStart = new Date(lastMonthStart.getTime() - H3);
  const doneMonthList = done.filter((e) => e.createdAt >= mStart);
  const doneMonth = doneMonthList.length;
  const doneLastMonth = done.filter((e) => inRange(e.createdAt, lmStart, mStart)).length;
  // نفس النقطة من الشهر الماضي (حتى اليوم نفسه من الشهر) لمقارنة عادلة
  const doneLastMonthToDate = done.filter((e) => inRange(e.createdAt, lmStart, mStart) && new Date(e.createdAt.getTime() + H3).getUTCDate() <= dom).length;
  const newToday = created.filter((t) => t.createdAt >= dayStart).length;
  const newYesterday = created.filter((t) => inRange(t.createdAt, new Date(dayStart.getTime() - DAY_MS), dayStart)).length;

  // الاتجاه: آخر 14 يوماً
  const trend = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(start14.getTime() + i * DAY_MS);
    const k = rKey(d);
    return { day: k, created: created.filter((t) => rKey(t.createdAt) === k).length, done: done.filter((e) => rKey(e.createdAt) === k).length };
  });

  // أكثر الخدمات طلباً هذا الشهر
  const svc = new Map<string, { name: string; count: number }>();
  for (const t of created.filter((x) => x.createdAt >= mStart)) {
    const k = t.serviceTypeId ?? "-";
    const cur = svc.get(k) ?? { name: t.serviceType?.name ?? "بلا خدمة محددة", count: 0 };
    cur.count++; svc.set(k, cur);
  }
  const services = [...svc.values()].sort((a, b) => b.count - a.count);

  // الإنجاز في الموعد هذا الشهر
  const withDue = doneMonthList.filter((e) => e.transaction.dueDate);
  const onTime = withDue.filter((e) => rKey(e.createdAt) <= e.transaction.dueDate!.toISOString().slice(0, 10)).length;

  // متوسط مدة الإنجاز (آخر 90 يوماً) لأكثر 5 خدمات
  const d90 = done.filter((e) => e.createdAt >= new Date(now.getTime() - 90 * DAY_MS));
  const dur = new Map<string, { name: string; days: number[] }>();
  for (const e of d90) {
    const k = e.transaction.serviceTypeId ?? "-";
    const cur = dur.get(k) ?? { name: e.transaction.serviceType?.name ?? "بلا خدمة محددة", days: [] };
    cur.days.push(Math.max(0, (e.createdAt.getTime() - e.transaction.createdAt.getTime()) / DAY_MS)); dur.set(k, cur);
  }
  const durations = [...dur.values()].sort((a, b) => b.days.length - a.days.length).slice(0, 5)
    .map((x) => ({ name: x.name, count: x.days.length, avg: Math.round((x.days.reduce((a, b) => a + b, 0) / x.days.length) * 10) / 10 }));

  // خريطة النشاط: أيام الأسبوع × الساعات (آخر 4 أسابيع، بتوقيت الرياض)
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  for (const a of activity) { const l = new Date(a.createdAt.getTime() + H3); heat[l.getUTCDay()][l.getUTCHours()]++; }
  const activeHours = heat[0].map((_, h) => heat.reduce((s, row) => s + row[h], 0)).map((v, h) => (v ? h : -1)).filter((h) => h >= 0);
  const hFrom = Math.min(8, ...activeHours), hTo = Math.max(17, ...activeHours);

  const invoiced = invoices.reduce((a, i) => a + n(i.total) - n(i.credited) + n(i.debited), 0);
  const paid = invoices.reduce((a, i) => a + n(i.paid), 0);

  const target = s.monthlyTarget > 0 ? s.monthlyTarget : doneLastMonth;
  const photo = (e: { id: string; photoKey: string | null; photoUpdatedAt: Date | null }) =>
    s.showPhotos && e.photoKey && s.token ? `${boardPath(s.token)}/photo/${e.id}?v=${e.photoUpdatedAt?.getTime() ?? 0}` : null;
  const empByUser = new Map(emps.filter((e) => e.userId).map((e) => [e.userId!, e]));
  const onLeave = new Set(leaves.map((l) => l.employeeId));
  const present = new Map(att.map((a) => [a.employeeId, a.checkOut ? "left" : "in"] as const));
  const maxLoad = Math.max(1, ...loads.map((l) => l._count));

  const star = week.find((r) => r.points > 0);
  const starEmp = star ? empByUser.get(star.userId) : undefined;
  const recent = done.filter((e) => !e.transaction.confidential && e.createdAt >= new Date(now.getTime() - 2 * DAY_MS)).slice(-10).reverse()
    .map((e) => ({ number: e.transaction.number, service: e.transaction.serviceType?.name ?? e.transaction.title, who: e.transaction.assignee ? first(e.transaction.assignee.name) : "—", at: e.createdAt.toISOString() }));

  return {
    now: now.toISOString(), month, dom, daysInMonth,
    stages: stages.map((x) => ({ name: x.name, count: x._count.transactions })),
    open, waiting, overdue, doneToday, doneYesterday, doneMonth, doneLastMonth, doneLastMonthToDate, newToday, newYesterday,
    target, targetAuto: s.monthlyTarget <= 0, projection: dom > 0 ? Math.round((doneMonth / dom) * daysInMonth) : 0,
    trend, services, onTimeRate: pct(onTime, withDue.length), onTimeN: withDue.length, durations,
    csat: csat._avg.overall === null ? null : Math.round(csat._avg.overall * 10) / 10, csatN: csat._count.overall,
    comment: comment?.comment ? { text: comment.comment.length > 160 ? `${comment.comment.slice(0, 157)}…` : comment.comment, score: comment.overall ?? 5 } : null,
    heat, hFrom, hTo,
    collection: s.showCollection ? { rate: pct(paid, invoiced) } : null,
    due: due.map((t) => ({ number: t.number, service: t.serviceType?.name ?? t.title, stage: t.stage.name, who: t.assignee ? first(t.assignee.name) : "—", late: !!t.dueDate && t.dueDate < today && !t.waitingSince, waiting: !!t.waitingSince })),
    announcements,
    top: monthBoard.filter((r) => r.points > 0).slice(0, 5).map((r) => {
      const e = empByUser.get(r.userId);
      return { name: r.name, points: r.points, done: r.done, badges: r.badges.map((b) => ({ icon: b.icon, label: b.label })), photo: e ? photo(e) : null };
    }),
    star: star ? { name: star.name, title: starEmp?.jobTitle ?? "", points: star.points, done: star.done, onTime: star.onTime, rating: star.ratingAvg, badges: star.badges.map((b) => ({ icon: b.icon, label: b.label })), photo: starEmp ? photo(starEmp) : null } : null,
    team: emps.map((e) => ({
      id: e.id, name: e.fullName, first: first(e.fullName), title: e.jobTitle, photo: photo(e),
      status: onLeave.has(e.id) ? "leave" : present.get(e.id) ?? "none",
      load: e.userId ? loads.find((l) => l.assigneeId === e.userId)?._count ?? 0 : 0,
    })) as { id: string; name: string; first: string; title: string; photo: string | null; status: "in" | "left" | "leave" | "none"; load: number }[],
    maxLoad,
    occasions: occasions.filter((o) => o.kind === "new" || o.days <= 7).map((o) => ({ kind: o.kind, name: o.employee.fullName, title: o.employee.jobTitle, days: o.days, years: o.years ?? null, photo: photo(o.employee) })),
    recent,
    prayers: s.showPrayer ? riyadhPrayers(now) : null,
  };
}

export type BoardData = Awaited<ReturnType<typeof boardData>>;
