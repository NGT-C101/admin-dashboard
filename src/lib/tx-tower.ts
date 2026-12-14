// برج مراقبة المعاملات: تصنيف الحالة، نسبة الإنجاز، المؤشرات، رادار التعثر، وخريطة ضغط العمل على الموظفين
import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { DAY_MS, GREGORIAN_MONTHS, riyadhToday } from "./time";
import { RISK_AXES, RISK_SELECT, durationStats, riskInput, statsFor, txRisk } from "./tx-insights";
import { STALLED_DAYS, stuckLevel } from "./tx-workflow";

export type TowerStatus = "active" | "done" | "overdue" | "waiting" | "stalled";
// ألوان من اللوحة الفئوية المعتمدة على الخلفية الداكنة (ترتيب الدائرة ثابت ومتحقق منه: كل لونين متجاورين مميزان لعمى الألوان)
export const TOWER_STATUS: { key: TowerStatus; label: string; color: string }[] = [
  { key: "active", label: "قيد التنفيذ", color: "#338ced" },
  { key: "overdue", label: "متأخرة", color: "#e76624" },
  { key: "done", label: "مكتملة", color: "#00a888" },
  { key: "waiting", label: "بانتظار العميل", color: "#d28e05" },
  { key: "stalled", label: "متوقفة", color: "#e24d8b" },
];

type StatusInput = { stage: { kind: string }; dueDate: Date | null; waitingSince: Date | null; createdAt: Date; lastActivity: Date | null };
// حالة واحدة لكل معاملة (الحالات متنافية ومجموعها = الإجمالي بلا الملغاة)
export function towerStatus(t: StatusInput, now = Date.now()): TowerStatus | null {
  if (t.stage.kind === "DONE") return "done";
  if (t.stage.kind !== "OPEN") return null;
  if (t.waitingSince) return "waiting";
  if (t.dueDate && t.dueDate.getTime() < now) return "overdue";
  const last = Math.max(t.createdAt.getTime(), t.lastActivity?.getTime() ?? 0);
  if (now - last > STALLED_DAYS * DAY_MS) return "stalled";
  return "active";
}

// نسبة إنجاز المعاملة: من خطوات العمل إن وُجدت، وإلا من موقع مرحلتها بين المراحل الجارية
export function txProgress(t: { stage: { kind: string; order: number }; steps: { doneAt: Date | null }[] }, openOrders: number[]) {
  if (t.stage.kind === "DONE") return 100;
  if (t.steps.length) return Math.round((t.steps.filter((s) => s.doneAt).length / t.steps.length) * 100);
  const i = openOrders.indexOf(t.stage.order);
  return i < 0 || !openOrders.length ? 0 : Math.round((i / openOrders.length) * 100);
}

// فترة البرج من مفتاحها (كل الفترات، هذا الشهر، آخر 90 يوماً، هذه السنة)
export const TOWER_PERIODS: [string, string][] = [["all", "كل الفترات"], ["month", "هذا الشهر"], ["90", "آخر 90 يوماً"], ["year", "هذه السنة"]];
export function towerRange(p: string, today: Date): { from: Date | null; to: Date | null } {
  if (p === "month") return { from: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)), to: today };
  if (p === "90") return { from: new Date(today.getTime() - 89 * DAY_MS), to: today };
  if (p === "year") return { from: new Date(Date.UTC(today.getUTCFullYear(), 0, 1)), to: today };
  return { from: null, to: null };
}

export type TowerFilter = { clientId?: string; from?: Date | null; to?: Date | null };

export async function towerData(scope: Prisma.TransactionWhereInput, f: TowerFilter) {
  const now = Date.now();
  const today = riyadhToday();
  const where: Prisma.TransactionWhereInput = {
    AND: [
      scope,
      f.clientId ? { company: { clientId: f.clientId } } : {},
      f.from || f.to ? { createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lt: new Date(f.to.getTime() + DAY_MS) } : {}) } } : {},
    ],
  };
  const [rows, stages, cancelled] = await Promise.all([
    db.transaction.findMany({
      where: { AND: [where, { stage: { kind: { in: ["OPEN", "DONE"] } } }] },
      orderBy: { createdAt: "desc" }, take: 20000,
      select: {
        id: true, number: true, title: true, confidential: true,
        ...RISK_SELECT,
        stage: { select: { name: true, kind: true, maxDays: true, order: true } },
        serviceType: { select: { name: true, department: true } }, govEntity: { select: { name: true } },
        assignee: { select: { id: true, name: true } }, steps: { select: { doneAt: true } },
      },
    }),
    db.stage.findMany({ where: { kind: "OPEN", active: true }, orderBy: { order: "asc" }, select: { order: true } }),
    db.transaction.count({ where: { AND: [where, { stage: { kind: "CANCELLED" } }] } }),
  ]);
  const openOrders = stages.map((s) => s.order);
  const stats = await durationStats(db, rows.filter((r) => r.stage.kind === "OPEN").map((r) => r.serviceTypeId));

  const list = rows.map((t) => {
    const ri = riskInput(t);
    const status = towerStatus(ri, now)!;
    const risk = t.stage.kind === "OPEN" ? txRisk(ri, statsFor(stats, t), now) : null;
    const dept = t.serviceType?.department || t.govEntity?.name || "عام";
    return { t, status, risk, dept, progress: txProgress(t, openOrders) };
  });

  // المؤشرات
  const total = list.length;
  const counts = Object.fromEntries(TOWER_STATUS.map((s) => [s.key, 0])) as Record<TowerStatus, number>;
  for (const x of list) counts[x.status]++;

  // معدل الإنجاز الشهري: نسبة المنجزة في موعدها من منجزات كل شهر (آخر 6 أشهر)
  const months: { key: string; label: string; done: number; onTime: number; pct: number | null }[] = [];
  const base = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - i, 1));
    months.push({ key: d.toISOString().slice(0, 7), label: GREGORIAN_MONTHS[d.getUTCMonth()], done: 0, onTime: 0, pct: null });
  }
  for (const x of list) {
    if (x.status !== "done") continue;
    const k = new Date(x.t.stageChangedAt.getTime() + 3 * 3600000).toISOString().slice(0, 7); // بتوقيت الرياض
    const m = months.find((y) => y.key === k);
    if (!m) continue;
    m.done++;
    if (!x.t.dueDate || x.t.stageChangedAt.getTime() < x.t.dueDate.getTime() + DAY_MS) m.onTime++;
  }
  for (const m of months) m.pct = m.done ? Math.round((m.onTime / m.done) * 100) : null;

  // الإنجاز حسب القسم
  const deptMap = new Map<string, { name: string; n: number; done: number }>();
  for (const x of list) {
    const d = deptMap.get(x.dept) ?? { name: x.dept, n: 0, done: 0 };
    d.n++; if (x.status === "done") d.done++;
    deptMap.set(x.dept, d);
  }
  const depts = [...deptMap.values()].sort((a, b) => b.n - a.n).slice(0, 6).map((d) => ({ ...d, pct: Math.round((d.done / d.n) * 100) }));

  // رادار التعثر: نسبة المعاملات الجارية المتأثرة بكل سبب
  const open = list.filter((x) => x.risk);
  const radar = RISK_AXES.map((a) => {
    const n = open.filter((x) => x.risk!.keys.includes(a.key)).length;
    return { ...a, n, pct: open.length ? Math.round((n / open.length) * 100) : 0 };
  });

  // التنبيهات التشغيلية
  const highRisk = open.filter((x) => x.risk!.level === "high" && !x.risk!.overdue).length;
  const stuck = open.filter((x) => stuckLevel(x.t, now) > 0).length;
  const govOpen = open.filter((x) => x.t.govNotes.length).length;
  const noOwner = open.filter((x) => !x.t.assigneeId).length;
  const alerts = [
    { n: highRisk, tone: "red", text: "معرّضة لتجاوز موعد التسليم", href: "/requests/risk" },
    { n: counts.overdue, tone: "red", text: "تجاوزت موعدها المستهدف", href: "/requests/all?status=overdue" },
    { n: counts.waiting, tone: "gold", text: "بانتظار مستندات أو رد من العميل", href: "/requests/followups" },
    { n: stuck, tone: "gold", text: "متعثرة في مرحلتها فوق الحد", href: "/requests/all?status=stuck" },
    { n: counts.stalled, tone: "gold", text: `بلا أي تحديث منذ ${STALLED_DAYS} يوماً`, href: "/requests/all?status=stalled" },
    { n: govOpen, tone: "blue", text: "عليها ملاحظات جهة لم تُعالج", href: "/requests/gov-notes" },
    { n: noOwner, tone: "blue", text: "بلا موظف مسؤول", href: "/requests/all?assignee=none&status=open" },
  ].filter((a) => a.n > 0);

  // خريطة الضغط: الموظفون × الأيام الـ14 القادمة (عدد المواعيد المستحقة) + المتأخر + الحمل الجاري
  const days = Array.from({ length: 14 }, (_, i) => new Date(today.getTime() + i * DAY_MS));
  const people = new Map<string, { id: string; name: string; open: number; overdue: number; cells: number[] }>();
  for (const x of open) {
    const a = x.t.assignee;
    if (!a) continue;
    const p = people.get(a.id) ?? { id: a.id, name: a.name, open: 0, overdue: 0, cells: days.map(() => 0) };
    p.open++;
    if (x.status === "overdue") p.overdue++;
    else if (x.t.dueDate && x.status !== "waiting") {
      const i = Math.floor((riyadhToday(x.t.dueDate).getTime() - today.getTime()) / DAY_MS);
      if (i >= 0 && i < 14) p.cells[i]++;
    }
    people.set(a.id, p);
  }
  const heat = { days, rows: [...people.values()].sort((a, b) => b.overdue - a.overdue || b.open - a.open).slice(0, 12) };

  const latest = list.slice(0, 6);
  return { total, counts, cancelled, months, depts, radar, openCount: open.length, alerts, heat, latest };
}
