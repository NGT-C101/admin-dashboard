import "server-only";
// تذكيرات تقييم الأداء: تقييم ذاتي وآراء زملاء وتقييم مديرين قبل مواعيد الدورة، وبنود تطوير متأخرة
import { db } from "./db";
import { formatDate } from "./format";
import { notify, sectionUsers } from "./notifications";
import { dueStage } from "./perf360";
import { periodLabel } from "./performance";
import { dateKey } from "./time";

const WHEN = { soon: "يقترب موعد", today: "اليوم آخر موعد", late: "تأخر" } as const;

export async function perfAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  let sent = 0;
  const cycles = await db.reviewCycle.findMany({ where: { status: "OPEN" } });
  for (const c of cycles) {
    const label = periodLabel(c.period);
    const emps = await db.employee.findMany({
      where: { status: { not: "TERMINATED" } },
      select: { id: true, fullName: true, userId: true, manager: { select: { userId: true } },
        reviews: { where: { period: c.period }, select: { status: true } }, selfAssessments: { where: { period: c.period }, select: { submittedAt: true } } },
    });
    const open = emps.filter((e) => !e.reviews.some((r) => r.status !== "DRAFT"));

    // 1) التقييم الذاتي: قبل الموعد بثلاثة أيام ويومه (لا تذكير بعد فواته؛ المدير يكمل دونه)
    const sStage = dueStage(c.selfDue, today);
    if (sStage && sStage !== "late") {
      const to = open.filter((e) => e.userId && !e.selfAssessments[0]?.submittedAt).map((e) => e.userId!);
      if (to.length && (await once(`perf-self:${c.id}:${sStage}`))) {
        await notify({ to, kind: "HR", href: "/me/performance", title: `${WHEN[sStage]} تقييمك الذاتي (${label})`, body: `آخر موعد ${formatDate(c.selfDue)}` });
        sent += to.length;
      }
    }
    // 2) آراء الزملاء المعلّقة
    const pStage = dueStage(c.peerDue, today);
    if (pStage && pStage !== "late") {
      const asks = await db.peerFeedback.findMany({ where: { period: c.period, status: "REQUESTED", employeeId: { in: open.map((e) => e.id) } }, select: { raterId: true } });
      const to = [...new Set(asks.map((a) => a.raterId))];
      if (to.length && (await once(`perf-peer:${c.id}:${pStage}`))) {
        await notify({ to, kind: "HR", href: "/me/performance", title: `${WHEN[pStage]} إبداء رأيك في زملائك (${label})`, body: `آخر موعد ${formatDate(c.peerDue)}` });
        sent += to.length;
      }
    }
    // 3) المديرون: تقييمات لم تُرسل — قبل الموعد ويومه، ثم مرة أسبوعياً بعد فواته (المدير المباشر، أو الموارد البشرية لمن لا مدير له)
    const mStage = dueStage(c.managerDue, today);
    if (mStage && (await once(`perf-mgr:${c.id}:${mStage}:${mStage === "late" ? Math.floor(today.getTime() / (7 * 86_400_000)) : ""}`))) {
      const hr = open.some((e) => !e.manager?.userId) ? await sectionUsers("employees", "MANAGE") : [];
      const per = new Map<string, number>();
      for (const e of open) for (const u of e.manager?.userId ? [e.manager.userId] : hr) if (u !== e.userId) per.set(u, (per.get(u) ?? 0) + 1);
      for (const [u, n] of per) {
        await notify({ to: [u], kind: "HR", href: `/employees/performance?period=${c.period}`, title: `${WHEN[mStage]} تقييم الأداء: ${n} ${n === 1 ? "موظف بانتظار" : "موظفين بانتظار"} تقييمك (${label})`, body: `آخر موعد ${formatDate(c.managerDue)}` });
        sent++;
      }
    }
  }

  // 4) بنود خطة التطوير المتأخرة: مرة لكل بند (للموظف ومديره)
  const late = await db.devAction.findMany({
    where: { doneAt: null, dueDate: { lt: today }, review: { status: { not: "DRAFT" } } },
    select: { id: true, title: true, dueDate: true, review: { select: { employeeId: true, period: true, employee: { select: { fullName: true, userId: true, manager: { select: { userId: true } } } } } } },
  });
  for (const d of late) {
    if (!(await once(`perf-dev:${d.id}:${dateKey(d.dueDate!)}`))) continue;
    const emp = d.review.employee;
    if (emp.userId) await notify({ to: [emp.userId], kind: "HR", href: "/me/performance", title: "بند في خطة تطويرك تجاوز موعده", body: d.title });
    if (emp.manager?.userId) await notify({ to: [emp.manager.userId], kind: "HR", href: `/employees/performance/review?employee=${d.review.employeeId}&period=${d.review.period}`, title: `بند تطوير متأخر لـ ${emp.fullName}`, body: d.title });
    sent++;
  }
  return sent;
}
