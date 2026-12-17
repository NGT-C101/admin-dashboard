// التوظيف: الوظائف الشاغرة ومسار المرشحين والمقابلات القادمة
import Link from "next/link";
import { redirect } from "next/navigation";
import { Briefcase, CalendarClock, Clock, UserCheck, Users } from "lucide-react";
import { JobFields } from "@/components/recruit/RecruitParts";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime } from "@/lib/format";
import { ACTIVE_STAGES, EMPLOYMENT_TYPES, JOB_STATUS, MODE_LABELS, SOURCE_LABELS, STAGE, avgDaysToHire, candidateNumber, jobNumber } from "@/lib/recruitment";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { saveJob } from "../recruitment-actions";

export const metadata = { title: "التوظيف" };

export default async function RecruitmentPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const user = await requireUser();
  const view = can(user, "employees", "VIEW"), edit = can(user, "employees", "EDIT");
  const all = (await searchParams).show === "all";
  const scope = view ? {} : { hiringManagerId: user.id };
  const [jobs, myInterviews] = await Promise.all([
    db.jobOpening.findMany({
      where: { ...scope, ...(all ? {} : { status: { not: "CLOSED" as const } }) },
      include: { orgUnit: { select: { name: true } }, hiringManager: { select: { name: true } }, candidates: { select: { stage: true, source: true, createdAt: true, stageChangedAt: true } } },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    }),
    db.interview.findMany({
      where: { interviewerId: user.id, status: "SCHEDULED" }, orderBy: { at: "asc" }, take: 10,
      include: { candidate: { select: { id: true, number: true, fullName: true, job: { select: { title: true } } } } },
    }),
  ]);
  if (!view && !jobs.length && !myInterviews.length) redirect("/");

  const today = riyadhToday();
  const since90 = new Date(Date.now() - 90 * DAY_MS);
  const [upcoming, hired90, sources] = view ? await Promise.all([
    db.interview.count({ where: { status: "SCHEDULED", at: { gte: new Date(), lt: new Date(Date.now() + 7 * DAY_MS) } } }),
    db.candidate.findMany({ where: { stage: "HIRED", stageChangedAt: { gte: since90 } }, select: { createdAt: true, stageChangedAt: true } }),
    db.candidate.groupBy({ by: ["source"], where: { createdAt: { gte: since90 } }, _count: true }),
  ]) : [0, [], []];
  const active = jobs.flatMap((j) => j.candidates).filter((c) => ACTIVE_STAGES.includes(c.stage)).length;
  const days = avgDaysToHire(hired90);
  const [units, users] = edit ? await Promise.all([
    db.orgUnit.findMany({ select: { id: true, name: true, section: { select: { name: true } } }, orderBy: [{ section: { order: "asc" } }, { order: "asc" }] }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]) : [[], []];
  const totalSrc = sources.reduce((a, s) => a + s._count, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="التوظيف" subtitle="الوظائف الشاغرة، ومسار المرشحين من التقديم حتى التعيين"
        crumbs={[{ label: "الموظفين", href: "/employees/profiles" }, { label: "التوظيف" }]}
        actions={<Link href="/jobs" target="_blank" prefetch={false} className="btn-secondary">صفحة الوظائف العامة</Link>} />
      {view && (
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-5">
          <Kpi label="وظائف مفتوحة" value={jobs.filter((j) => j.status === "OPEN").length} icon={Briefcase} />
          <Kpi label="مرشحون في المسار" value={active} icon={Users} />
          <Kpi label="مقابلات خلال 7 أيام" value={upcoming} icon={CalendarClock} />
          <Kpi label="عُيّنوا خلال 90 يوماً" value={hired90.length} icon={UserCheck} />
          <Kpi label="متوسط مدة التوظيف" value={days === null ? "—" : `${days} يوماً`} hint="من التقديم حتى التعيين" icon={Clock} />
        </div>
      )}

      {myInterviews.length > 0 && (
        <section className="card p-5 space-y-2">
          <h2 className="font-semibold">مقابلاتي القادمة</h2>
          <ul className="divide-y divide-neutral-100">
            {myInterviews.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <Link href={`/employees/recruitment/candidates/${i.candidate.id}`} prefetch={false} className="link">{i.candidate.fullName} <span className="text-xs text-neutral-500">({candidateNumber(i.candidate.number)})</span></Link>
                <span className="text-neutral-600">{i.candidate.job.title}</span>
                <span className={i.at < new Date() ? "font-semibold text-red-700" : ""}>{formatDateTime(i.at)} · {MODE_LABELS[i.mode]}{i.at < new Date() ? " — بانتظار تقييمك" : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 p-4">
          <h2 className="font-semibold">الوظائف</h2>
          <Link href={all ? "/employees/recruitment" : "/employees/recruitment?show=all"} prefetch={false} className="text-sm link">{all ? "إخفاء المغلقة" : "عرض المغلقة أيضاً"}</Link>
        </div>
        <table className="table">
          <thead><tr><th>الوظيفة</th><th>الحالة</th>{ACTIVE_STAGES.map((s) => <th key={s} className="text-center">{STAGE[s].label}</th>)}<th className="text-center">عُيّن</th><th>المستهدف</th></tr></thead>
          <tbody>
            {jobs.map((j) => {
              const n = (s: string) => j.candidates.filter((c) => c.stage === s).length;
              const late = j.status === "OPEN" && j.targetDate && j.targetDate < today;
              return (
                <tr key={j.id}>
                  <td>
                    <Link href={`/employees/recruitment/${j.id}`} prefetch={false} className="font-medium link">{j.title}</Link>
                    <div className="text-xs text-neutral-500">{jobNumber(j.number)} · {EMPLOYMENT_TYPES[j.employmentType]}{j.orgUnit ? ` · ${j.orgUnit.name}` : ""}{j.hiringManager ? ` · ${j.hiringManager.name}` : ""}{j.published ? " · منشورة" : ""}</div>
                  </td>
                  <td><span className={`rounded-full px-2.5 py-0.5 text-xs ${JOB_STATUS[j.status].cls}`}>{JOB_STATUS[j.status].label}</span></td>
                  {ACTIVE_STAGES.map((s) => <td key={s} className="text-center tabular-nums">{n(s) || <span className="text-neutral-300">0</span>}</td>)}
                  <td className="text-center tabular-nums"><b>{n("HIRED")}</b> / {j.headcount}</td>
                  <td className={`text-xs ${late ? "font-semibold text-red-700" : "text-neutral-600"}`}>{j.targetDate ? formatDate(j.targetDate) : "—"}{late ? " (متأخر)" : ""}</td>
                </tr>
              );
            })}
            {jobs.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-neutral-500">لا توجد وظائف{all ? "" : " مفتوحة"}.</td></tr>}
          </tbody>
        </table>
      </section>

      {view && totalSrc > 0 && (
        <section className="card p-5 space-y-2">
          <h2 className="font-semibold">مصادر المرشحين (آخر 90 يوماً)</h2>
          {sources.sort((a, b) => b._count - a._count).map((s) => (
            <div key={s.source} className="flex items-center gap-2 text-sm">
              <span className="w-32 shrink-0">{SOURCE_LABELS[s.source]}</span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-navy-700" style={{ width: `${(s._count / totalSrc) * 100}%` }} /></div>
              <span className="w-10 text-left tabular-nums">{s._count}</span>
            </div>
          ))}
        </section>
      )}

      {edit && (
        <Collapsible label="وظيفة شاغرة جديدة">
          <ActionForm action={saveJob} submitLabel="إنشاء الوظيفة"><JobFields units={units} users={users} /></ActionForm>
        </Collapsible>
      )}
    </div>
  );
}
