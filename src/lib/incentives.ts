import "server-only";
// حوافز الموظفين الشهرية: عن كل معاملة منجزة (مبلغ ثابت أو حسب الخدمة أو نسبة من الأتعاب)،
// وعمولة على ما حُصِّل من عملاء الموظف (قبل الضريبة)، ومكافأة التقييم ورضا العملاء، بحد أعلى شهري.
// المعاملة التي عليها شكوى قائمة يُحجب حافزها حتى تُحل.
import { db } from "@/lib/db";
import { eligibleWhere } from "@/lib/payroll";
import { monthBounds } from "@/lib/time";

export type IncentiveSettings = {
  enabled: boolean;
  txFlat: number; // مبلغ عن كل معاملة منجزة
  txPercent: number; // نسبة من أتعاب المعاملة %
  services: Record<string, number>; // مبلغ خاص لخدمة بعينها (يحل محل المبلغ الثابت)
  lateFactor: number; // نسبة الحافز للمعاملة المنجزة بعد موعدها % (100 = بلا أثر)
  collectionPercent: number; // عمولة على المحصَّل من عملاء الموظف (قبل الضريبة) %
  ratingBonus: number; // مكافأة شهرية لمتوسط تقييم مرتفع
  ratingMin: number; // الحد الأدنى للمتوسط (من 5)
  ratingCount: number; // أقل عدد تقييمات في الشهر
  cap: number; // الحد الأعلى الشهري للموظف (0 = بلا حد)
  complaintHold: boolean; // حجب حافز المعاملة ما دامت عليها شكوى عميل قائمة
  surveyBonus: number; // مكافأة شهرية لرضا العملاء في استبيانات معاملاته
  surveyMin: number; // الحد الأدنى لمتوسط الرضا (من 5)
  surveyCount: number; // أقل عدد استبيانات مُجابة في الشهر
};
export const DEFAULT_INCENTIVES: IncentiveSettings = {
  enabled: false, txFlat: 0, txPercent: 0, services: {}, lateFactor: 50, collectionPercent: 0, ratingBonus: 0, ratingMin: 4.5, ratingCount: 3, cap: 0,
  complaintHold: true, surveyBonus: 0, surveyMin: 4.5, surveyCount: 2,
};
const KEY = "incentive-settings";

export async function getIncentiveSettings(): Promise<IncentiveSettings> {
  const row = await db.appMeta.findUnique({ where: { key: KEY } });
  try { return row ? { ...DEFAULT_INCENTIVES, ...JSON.parse(row.value) } : DEFAULT_INCENTIVES; } catch { return DEFAULT_INCENTIVES; }
}
export async function saveIncentiveSettings(s: IncentiveSettings) {
  await db.appMeta.upsert({ where: { key: KEY }, update: { value: JSON.stringify(s) }, create: { key: KEY, value: JSON.stringify(s) } });
}

const r2 = (n: number) => Math.round(n * 100) / 100;
export type TxItem = { id: string; number: number; title: string; service: string | null; fee: number; doneAt: string; late: boolean; held: boolean; amount: number };
export type IncentiveRow = {
  employeeId: string; name: string; userId: string | null;
  txs: TxItem[]; txTotal: number;
  collected: number; collectedNet: number; collectionTotal: number;
  ratingAvg: number | null; ratingCount: number; ratingTotal: number;
  surveyAvg: number | null; surveyCount: number; surveyTotal: number;
  gross: number; total: number; capped: boolean;
};

/** احتساب حوافز الشهر لكل موظف مستحق (له حساب دخول) */
export async function computeIncentives(month: string, s?: IncentiveSettings): Promise<IncentiveRow[]> {
  const set = s ?? (await getIncentiveSettings());
  const { start, end } = monthBounds(month);
  const emps = await db.employee.findMany({ where: { ...eligibleWhere(month), userId: { not: null } }, select: { id: true, fullName: true, userId: true }, orderBy: { fullName: "asc" } });
  const userIds = emps.map((e) => e.userId!);
  const [txs, pays, ratings, surveys] = await Promise.all([
    // معاملة منجزة حالياً، وأول انتقال لمرحلة «مكتملة» داخل الشهر
    db.transaction.findMany({
      where: { assigneeId: { in: userIds }, stage: { kind: "DONE" }, events: { some: { createdAt: { gte: start, lt: end }, stage: { kind: "DONE" } } } },
      select: {
        id: true, number: true, title: true, fee: true, dueDate: true, assigneeId: true, serviceTypeId: true, serviceType: { select: { name: true } },
        events: { where: { stage: { kind: "DONE" } }, select: { createdAt: true }, orderBy: { createdAt: "asc" }, take: 1 },
        complaints: { where: { status: { not: "RESOLVED" } }, select: { id: true }, take: 1 },
      },
    }),
    set.collectionPercent > 0
      ? db.invoicePayment.findMany({
        where: { paidOn: { gte: start, lt: end }, invoice: { client: { accountManagerId: { in: userIds } } } },
        select: { amount: true, invoice: { select: { subtotal: true, total: true, client: { select: { accountManagerId: true } } } } },
      })
      : Promise.resolve([]),
    set.ratingBonus > 0 ? db.txRating.groupBy({ by: ["userId"], where: { userId: { in: userIds }, createdAt: { gte: start, lt: end } }, _avg: { score: true }, _count: true }) : Promise.resolve([]),
    // رضا العملاء من استبيانات ما بعد التسليم المُجابة في الشهر
    set.surveyBonus > 0
      ? db.survey.groupBy({ by: ["employeeId"], where: { employeeId: { in: userIds }, status: "ANSWERED", answeredAt: { gte: start, lt: end }, overall: { not: null } }, _avg: { overall: true }, _count: true })
      : Promise.resolve([]),
  ]);

  return emps.map((e) => {
    const mine = txs.filter((t) => t.assigneeId === e.userId && t.events[0] && t.events[0].createdAt >= start);
    const items: TxItem[] = mine.map((t) => {
      const doneAt = t.events[0].createdAt;
      const fee = Number(t.fee ?? 0);
      const base = (t.serviceTypeId && set.services[t.serviceTypeId] != null ? set.services[t.serviceTypeId] : set.txFlat) + (fee * set.txPercent) / 100;
      // متأخرة: أُنجزت بعد يوم الموعد (بتوقيت الرياض)
      const late = !!t.dueDate && new Date(doneAt.getTime() + 3 * 3600_000).toISOString().slice(0, 10) > new Date(t.dueDate.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
      // شكوى قائمة على المعاملة: يُحجب حافزها حتى تُحل الشكوى
      const held = set.complaintHold && t.complaints.length > 0;
      return { id: t.id, number: t.number, title: t.title, service: t.serviceType?.name ?? null, fee, doneAt: doneAt.toISOString(), late, held, amount: held ? 0 : r2(late ? (base * set.lateFactor) / 100 : base) };
    }).sort((a, b) => a.doneAt.localeCompare(b.doneAt));
    const txTotal = r2(items.reduce((x, i) => x + i.amount, 0));
    const myPays = pays.filter((p) => p.invoice.client.accountManagerId === e.userId);
    const collected = r2(myPays.reduce((x, p) => x + Number(p.amount), 0));
    // الصافي قبل الضريبة: نسبة ما قبل الضريبة في فاتورة الدفعة
    const collectedNet = r2(myPays.reduce((x, p) => x + (Number(p.invoice.total) > 0 ? (Number(p.amount) * Number(p.invoice.subtotal)) / Number(p.invoice.total) : 0), 0));
    const collectionTotal = r2((collectedNet * set.collectionPercent) / 100);
    const rt = ratings.find((r) => r.userId === e.userId);
    const ratingAvg = rt?._avg.score ?? null, ratingCount = rt?._count ?? 0;
    const ratingTotal = ratingAvg !== null && ratingCount >= set.ratingCount && ratingAvg >= set.ratingMin ? set.ratingBonus : 0;
    const sv = surveys.find((r) => r.employeeId === e.userId);
    const surveyAvg = sv?._avg.overall ?? null, surveyCount = sv?._count ?? 0;
    const surveyTotal = surveyAvg !== null && surveyCount >= set.surveyCount && surveyAvg >= set.surveyMin ? set.surveyBonus : 0;
    const gross = r2(txTotal + collectionTotal + ratingTotal + surveyTotal);
    const capped = set.cap > 0 && gross > set.cap;
    return { employeeId: e.id, name: e.fullName, userId: e.userId, txs: items, txTotal, collected, collectedNet, collectionTotal, ratingAvg: ratingAvg === null ? null : Math.round(ratingAvg * 10) / 10, ratingCount, ratingTotal, surveyAvg: surveyAvg === null ? null : Math.round(surveyAvg * 10) / 10, surveyCount, surveyTotal, gross, total: capped ? set.cap : gross, capped };
  });
}

/** لقطة مختصرة تُحفظ مع الاعتماد */
export function snapshot(r: IncentiveRow) {
  return {
    txs: r.txs.map((t) => ({ n: t.number, title: t.title, fee: t.fee, late: t.late, held: t.held, amount: t.amount })),
    txTotal: r.txTotal, collected: r.collected, collectedNet: r.collectedNet, collectionTotal: r.collectionTotal,
    ratingAvg: r.ratingAvg, ratingCount: r.ratingCount, ratingTotal: r.ratingTotal, surveyAvg: r.surveyAvg, surveyCount: r.surveyCount, surveyTotal: r.surveyTotal, gross: r.gross, capped: r.capped,
  };
}
