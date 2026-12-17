import "server-only";
// تذكيرات التوظيف: مقابلات اليوم والغد، مقابلات بلا تقييم، متقدمون جدد لم يُفرزوا، وظائف تجاوزت موعدها
import { db } from "./db";
import { formatDateTime } from "./format";
import { notify, sectionUsers } from "./notifications";
import { candidateNumber, jobNumber } from "./recruitment";
import { DAY_MS } from "./time";

const BASE = "/employees/recruitment";

export async function recruitAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  let sent = 0;
  const now = new Date();
  // 1) مقابلات اليوم والغد: تذكير المقابِل
  const soon = await db.interview.findMany({
    where: { status: "SCHEDULED", at: { gte: now, lt: new Date(today.getTime() + 2 * DAY_MS) } },
    select: { id: true, at: true, interviewerId: true, candidateId: true, candidate: { select: { number: true, job: { select: { title: true } } } } },
  });
  for (const i of soon) {
    if (!(await once(`iv-soon:${i.id}`))) continue;
    await notify({ to: [i.interviewerId], kind: "HR", href: `${BASE}/candidates/${i.candidateId}`, title: `تذكير: مقابلة توظيف ${formatDateTime(i.at)}`, body: `${i.candidate.job.title} — ${candidateNumber(i.candidate.number)}` });
    sent++;
  }
  // 2) مقابلات مضى موعدها دون تقييم: المقابِل، ثم مدير التوظيف بعد 3 أيام
  const due = await db.interview.findMany({
    where: { status: "SCHEDULED", at: { lt: new Date(now.getTime() - 2 * 3600_000) } },
    select: { id: true, at: true, interviewerId: true, candidateId: true, candidate: { select: { number: true, job: { select: { title: true, hiringManagerId: true, createdById: true } } } } },
  });
  for (const i of due) {
    if (await once(`iv-fb:${i.id}`)) {
      await notify({ to: [i.interviewerId], kind: "HR", href: `${BASE}/candidates/${i.candidateId}`, title: "يرجى تسجيل تقييم مقابلة توظيف", body: `${i.candidate.job.title} — ${candidateNumber(i.candidate.number)}` });
      sent++;
    }
    if (i.at < new Date(now.getTime() - 3 * DAY_MS) && (await once(`iv-fb2:${i.id}`))) {
      await notify({ to: [i.candidate.job.hiringManagerId ?? i.candidate.job.createdById], kind: "HR", href: `${BASE}/candidates/${i.candidateId}`, title: "مقابلة توظيف مضى عليها 3 أيام دون تقييم", body: `${i.candidate.job.title} — ${candidateNumber(i.candidate.number)}` });
      sent++;
    }
  }
  // 3) متقدمون جدد لم يُفرزوا خلال 3 أيام: ملخص لكل مدير توظيف
  const stale = await db.candidate.findMany({
    where: { stage: "NEW", createdAt: { lt: new Date(now.getTime() - 3 * DAY_MS) }, job: { status: "OPEN" } },
    select: { id: true, jobId: true, job: { select: { title: true, hiringManagerId: true } } },
  });
  const hr = stale.length ? await sectionUsers("employees", "MANAGE") : [];
  const box = new Map<string, { n: number; job: string; jobId: string }>();
  for (const c of stale) {
    if (!(await once(`cand-new:${c.id}`))) continue;
    for (const u of c.job.hiringManagerId ? [c.job.hiringManagerId] : hr) {
      const x = box.get(u) ?? { n: 0, job: c.job.title, jobId: c.jobId };
      box.set(u, { ...x, n: x.n + 1 });
    }
  }
  for (const [u, x] of box) {
    await notify({ to: [u], kind: "HR", href: x.n === 1 ? `${BASE}/${x.jobId}` : BASE, title: x.n === 1 ? `متقدم على ${x.job} بانتظار الفرز منذ 3 أيام` : `${x.n} متقدمين بانتظار الفرز منذ 3 أيام أو أكثر` });
    sent++;
  }
  // 4) وظائف مفتوحة تجاوزت موعدها المستهدف: أسبوعياً
  const week = Math.floor(today.getTime() / (7 * DAY_MS));
  const late = await db.jobOpening.findMany({ where: { status: "OPEN", targetDate: { lt: today } }, select: { id: true, number: true, title: true, hiringManagerId: true } });
  for (const j of late) {
    if (!(await once(`job-late:${j.id}:${week}`))) continue;
    await notify({ to: [j.hiringManagerId, ...(await sectionUsers("employees", "MANAGE"))], kind: "HR", href: `${BASE}/${j.id}`, title: `وظيفة ${j.title} (${jobNumber(j.number)}) تجاوزت موعدها المستهدف ولم تُشغل` });
    sent++;
  }
  return sent;
}
