// ذكاء المعاملات: المدة المعتادة من التاريخ الفعلي، الموعد المتوقع، مؤشر خطر التأخير، وقائمة الفحص من ملاحظات الجهات
import type { PrismaClient } from "@prisma/client";
import { DAY_MS, riyadhToday } from "./time";
import { daysAr, stuckLevel } from "./tx-workflow";

export type DurStats = { n: number; median: number; p80: number; scope: "entity" | "service" };
const MIN_SAMPLE = 3;

const quantile = (sorted: number[], q: number) => {
  const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
};
// مدة الإنجاز الفعلية بالأيام (بعد خصم أيام انتظار العميل)
export const doneDays = (t: { createdAt: Date; stageChangedAt: Date; pausedDays: number }) =>
  Math.max(0, (t.stageChangedAt.getTime() - t.createdAt.getTime()) / DAY_MS - t.pausedDays);

// إحصاءات المدة لكل خدمة، ولكل (خدمة + جهة)، من المعاملات المنجزة خلال آخر 18 شهراً
export async function durationStats(db: PrismaClient, serviceIds: (string | null)[]) {
  const ids = [...new Set(serviceIds.filter((x): x is string => !!x))];
  const map = new Map<string, DurStats>();
  if (!ids.length) return map;
  const rows = await db.transaction.findMany({
    where: { serviceTypeId: { in: ids }, stage: { kind: "DONE" }, stageChangedAt: { gte: new Date(Date.now() - 540 * DAY_MS) } },
    select: { createdAt: true, stageChangedAt: true, pausedDays: true, serviceTypeId: true, govEntityId: true }, take: 20000,
  });
  const groups = new Map<string, number[]>();
  const push = (k: string, v: number) => groups.set(k, [...(groups.get(k) ?? []), v]);
  for (const r of rows) {
    const d = doneDays(r);
    push(`${r.serviceTypeId}|*`, d);
    if (r.govEntityId) push(`${r.serviceTypeId}|${r.govEntityId}`, d);
  }
  for (const [k, v] of groups) {
    if (v.length < MIN_SAMPLE) continue;
    v.sort((a, b) => a - b);
    map.set(k, { n: v.length, median: quantile(v, 0.5), p80: Math.max(quantile(v, 0.8), 1), scope: k.endsWith("|*") ? "service" : "entity" });
  }
  return map;
}
export const statsFor = (m: Map<string, DurStats>, t: { serviceTypeId: string | null; govEntityId: string | null }) =>
  !t.serviceTypeId ? null : (t.govEntityId && m.get(`${t.serviceTypeId}|${t.govEntityId}`)) || m.get(`${t.serviceTypeId}|*`) || null;

type OpenTx = { createdAt: Date; pausedDays: number; waitingSince: Date | null };
const waitedDays = (t: OpenTx, now: number) => (t.waitingSince ? Math.max(0, (now - t.waitingSince.getTime()) / DAY_MS) : 0);
// عمر المعاملة الفعلي (بلا أيام الانتظار)
export const activeAge = (t: OpenTx, now = Date.now()) => Math.max(0, (now - t.createdAt.getTime()) / DAY_MS - t.pausedDays - waitedDays(t, now));

// الموعد المتوقع: تاريخ الفتح + المدة الوسيطة للمعاملات المماثلة (+ أيام الانتظار)، والحد الأعلى المعتاد (80%)
export function expectedFinish(t: OpenTx, st: DurStats | null, now = Date.now()) {
  if (!st) return null;
  const shift = (t.pausedDays + waitedDays(t, now)) * DAY_MS;
  const at = (d: number) => new Date(riyadhToday(new Date(t.createdAt.getTime() + d * DAY_MS + shift)).getTime());
  return { date: at(st.median), latest: at(st.p80), n: st.n, scope: st.scope, median: st.median };
}

export type RiskInput = OpenTx & {
  dueDate: Date | null; stageChangedAt: Date; acceptedAt: Date | null; assigneeId: string | null;
  stage: { name: string; kind: string; maxDays: number | null };
  openGovNotes: number; lastActivity: Date | null;
};
export type RiskKey = "overdue" | "owner" | "slow" | "forecast" | "dueSoon" | "stuck" | "govNotes" | "waiting" | "idle";
export type Risk = { score: number; level: "low" | "medium" | "high"; overdue: boolean; reasons: string[]; keys: RiskKey[] };
// محاور رادار التعثر (تجميع أسباب الخطر)
export const RISK_AXES: { key: RiskKey; label: string }[] = [
  { key: "overdue", label: "تجاوز الموعد" }, { key: "dueSoon", label: "موعد قريب" }, { key: "forecast", label: "توقع التأخر" },
  { key: "slow", label: "بطء عن المعتاد" }, { key: "stuck", label: "تعثر المرحلة" }, { key: "govNotes", label: "ملاحظات الجهة" },
  { key: "waiting", label: "انتظار العميل" }, { key: "idle", label: "بلا تحديث" }, { key: "owner", label: "الإسناد والاستلام" },
];
export const RISK_LABELS = { high: "خطر عالٍ", medium: "خطر متوسط", low: "منخفض" } as const;
export const RISK_STYLES = {
  high: "bg-rose-50 text-rose-700 ring-rose-200",
  medium: "bg-amber-50 text-amber-800 ring-amber-200",
  low: "bg-emerald-50 text-emerald-700 ring-emerald-200",
} as const;
const dateAr = (d: Date) => d.toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "long", timeZone: "UTC" });

// مؤشر خطر التأخير (0–100) مع الأسباب، قبل أن تتأخر المعاملة فعلاً
export function txRisk(t: RiskInput, st: DurStats | null, now = Date.now()): Risk {
  const today = riyadhToday(new Date(now)).getTime();
  const reasons: string[] = [], keys: RiskKey[] = [];
  let score = 0;
  const add = (k: RiskKey, n: number, why: string) => { score += n; reasons.push(why); if (!keys.includes(k)) keys.push(k); };
  const overdue = !!t.dueDate && t.dueDate.getTime() < today && !t.waitingSince;
  if (overdue) add("overdue", 100, "تجاوزت موعدها المستهدف");
  if (!t.assigneeId) add("owner", 25, "بلا موظف مسؤول");
  else if (!t.acceptedAt && now - t.stageChangedAt.getTime() > DAY_MS) add("owner", 20, "لم يستلمها المسؤول بتعهد بعد");
  const age = activeAge(t, now);
  if (st && !t.waitingSince) {
    if (age > st.p80) add("slow", 35, `عمرها ${daysAr(Math.round(age))} وتجاوزت مدة 80% من المعاملات المماثلة (${daysAr(Math.ceil(st.p80))})`);
    else if (age > st.median) add("slow", 15, `تجاوزت المدة المعتادة للمعاملات المماثلة (${daysAr(Math.ceil(st.median))})`);
  }
  const exp = expectedFinish(t, st, now);
  if (!overdue && exp && t.dueDate && exp.date.getTime() > t.dueDate.getTime()) add("forecast", 30, `الإنجاز المتوقع (${dateAr(exp.date)}) بعد الموعد المستهدف (${dateAr(t.dueDate)})`);
  if (!overdue && t.dueDate && !t.waitingSince) {
    const left = Math.round((t.dueDate.getTime() - today) / DAY_MS);
    if (left <= 2) add("dueSoon", 20, left === 0 ? "موعدها اليوم" : left === 1 ? "موعدها غداً" : "موعدها بعد يومين");
  }
  const stuck = stuckLevel(t, now);
  if (stuck) add("stuck", 15 * stuck, `متعثرة في مرحلة «${t.stage.name}»`);
  if (t.openGovNotes) add("govNotes", 20, t.openGovNotes === 1 ? "عليها ملاحظة جهة لم تُعالج" : `عليها ${t.openGovNotes} ملاحظات جهة لم تُعالج`);
  if (t.waitingSince && now - t.waitingSince.getTime() > 5 * DAY_MS) add("waiting", 10, `متوقفة بانتظار العميل منذ ${daysAr(Math.floor((now - t.waitingSince.getTime()) / DAY_MS))}`);
  const idle = t.lastActivity ? Math.floor((now - t.lastActivity.getTime()) / DAY_MS) : null;
  if (idle !== null && idle >= 7 && !t.waitingSince) add("idle", 15, `لا يوجد أي تحديث عليها منذ ${daysAr(idle)}`);
  score = Math.min(100, score);
  return { score, overdue, reasons, keys, level: score >= 50 ? "high" : score >= 25 ? "medium" : "low" };
}

// الحقول اللازمة لحساب الخطر (للاستعلامات)
export const RISK_SELECT = {
  createdAt: true, pausedDays: true, waitingSince: true, dueDate: true, stageChangedAt: true, acceptedAt: true, assigneeId: true,
  serviceTypeId: true, govEntityId: true,
  stage: { select: { name: true, kind: true, maxDays: true } },
  govNotes: { where: { resolvedAt: null }, select: { id: true } },
  events: { orderBy: { createdAt: "desc" as const }, take: 1, select: { createdAt: true } },
} as const;
export const riskInput = <T extends { govNotes: unknown[]; events: { createdAt: Date }[] }>(t: T) => ({
  ...t, openGovNotes: t.govNotes.length, lastActivity: t.events[0]?.createdAt ?? null,
});

// قائمة الفحص قبل الرفع: أسباب ملاحظات الجهات التي تكررت سابقاً في الخدمة نفسها
const norm = (s: string) => s.replace(/[.،,:؛;!؟?"«»()\-–—]/g, " ").replace(/[إأآ]/g, "ا").replace(/ة\b/g, "ه").replace(/\s+/g, " ").trim();
export async function govChecklist(db: PrismaClient, serviceTypeId: string, excludeTxId: string) {
  const notes = await db.txGovNote.findMany({
    where: { transactionId: { not: excludeTxId }, transaction: { serviceTypeId }, createdAt: { gte: new Date(Date.now() - 730 * DAY_MS) } },
    orderBy: { createdAt: "desc" }, take: 500, select: { reason: true, kind: true, details: true },
  });
  const groups = new Map<string, { reason: string; count: number; rejected: number; details: string | null }>();
  for (const n of notes) {
    const k = norm(n.reason);
    if (!k) continue;
    const g = groups.get(k) ?? { reason: n.reason.trim(), count: 0, rejected: 0, details: n.details };
    g.count++;
    if (n.kind === "REJECTED") g.rejected++;
    groups.set(k, g);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || b.rejected - a.rejected).slice(0, 10);
}
export const CHECKLIST_NOTE = "راجع قائمة الفحص قبل الرفع";
