// صفحة الوظيفة: لوحة المرشحين حسب المرحلة، وقمع التوظيف، وإضافة مرشح
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { CandidateFields, JobFields, StageChip } from "@/components/recruit/RecruitParts";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { ACTIVE_STAGES, EMPLOYMENT_TYPES, JOB_STATUS, SOURCE_LABELS, STAGE, candidateNumber, funnel, interviewSummary, jobNumber } from "@/lib/recruitment";
import { addCandidate, saveJob, setJobStatus } from "../../recruitment-actions";

export const metadata = { title: "وظيفة شاغرة" };

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const job = await db.jobOpening.findUnique({
    where: { id: (await params).id },
    include: {
      orgUnit: { select: { name: true } }, hiringManager: { select: { name: true } },
      candidates: { orderBy: { stageChangedAt: "desc" }, include: { interviews: { select: { status: true, score: true, verdict: true, at: true } } } },
    },
  });
  if (!job) notFound();
  const view = can(user, "employees", "VIEW"), edit = can(user, "employees", "EDIT");
  const mgr = job.hiringManagerId === user.id;
  if (!view && !mgr) redirect("/");
  const canAdd = edit || mgr;
  const [units, users] = edit || canAdd ? await Promise.all([
    db.orgUnit.findMany({ select: { id: true, name: true, section: { select: { name: true } } }, orderBy: [{ section: { order: "asc" } }, { order: "asc" }] }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]) : [[], []];
  const f = funnel(job.candidates);
  const top = f[0].n || 1;
  const closed = job.candidates.filter((c) => !ACTIVE_STAGES.includes(c.stage));
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const publicUrl = `${host.startsWith("localhost") ? "http" : "https"}://${host}/jobs/${job.number}`;

  return (
    <div className="space-y-6">
      <PageHeader title={job.title} subtitle={`${jobNumber(job.number)} · ${EMPLOYMENT_TYPES[job.employmentType]}${job.orgUnit ? ` · ${job.orgUnit.name}` : ""}${job.location ? ` · ${job.location}` : ""}`}
        crumbs={[{ label: "التوظيف", href: "/employees/recruitment" }, { label: jobNumber(job.number) }]}
        actions={edit ? (
          <div className="flex flex-wrap gap-2">
            {job.status !== "OPEN" && <ConfirmForm action={setJobStatus} fields={{ id: job.id, status: "OPEN" }} confirm="إعادة فتح الوظيفة؟" label="فتح" className="btn-secondary" />}
            {job.status === "OPEN" && <ConfirmForm action={setJobStatus} fields={{ id: job.id, status: "ON_HOLD" }} confirm="إيقاف الوظيفة مؤقتاً؟ تختفي من صفحة الوظائف العامة." label="إيقاف مؤقت" className="btn-secondary" />}
            {job.status !== "CLOSED" && <ConfirmForm action={setJobStatus} fields={{ id: job.id, status: "CLOSED" }} confirm="إغلاق الوظيفة؟" label="إغلاق" className="btn-danger" />}
          </div>
        ) : undefined} />

      <section className="card p-5 grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="space-y-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-xs ${JOB_STATUS[job.status].cls}`}>{JOB_STATUS[job.status].label}</span>
            <span className="text-neutral-600">الشواغر: <b>{job.headcount}</b></span>
            <span className="text-neutral-600">مدير التوظيف: <b>{job.hiringManager?.name ?? "الموارد البشرية"}</b></span>
            {job.targetDate && <span className="text-neutral-600">المستهدف: <b>{formatDate(job.targetDate)}</b></span>}
          </div>
          {job.published && job.status === "OPEN" ? (
            <p className="rounded-xl bg-emerald-50 p-2 text-xs text-emerald-800">منشورة — رابط التقديم: <a href={publicUrl} target="_blank" className="font-mono underline" dir="ltr">{publicUrl}</a></p>
          ) : <p className="text-xs text-neutral-500">غير ظاهرة في صفحة الوظائف العامة.</p>}
          <p className="whitespace-pre-line text-neutral-700">{job.description}</p>
        </div>
        <div className="space-y-1.5">
          <h2 className="text-sm font-semibold">قمع التوظيف</h2>
          {f.map((x) => (
            <div key={x.stage} className="flex items-center gap-2 text-xs">
              <span className="w-20 shrink-0">{STAGE[x.stage].label}</span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-navy-700" style={{ width: `${(x.n / top) * 100}%` }} /></div>
              <b className="w-6 text-left tabular-nums">{x.n}</b>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {ACTIVE_STAGES.map((s) => {
          const list = job.candidates.filter((c) => c.stage === s);
          return (
            <div key={s} className="card p-3">
              <div className="mb-2 flex items-center justify-between"><StageChip s={s} /><b className="text-sm tabular-nums">{list.length}</b></div>
              <ul className="space-y-2">
                {list.map((c) => {
                  const iv = interviewSummary(c.interviews);
                  const next = c.interviews.filter((i) => i.status === "SCHEDULED").sort((a, b) => +a.at - +b.at)[0];
                  return (
                    <li key={c.id}>
                      <Link href={`/employees/recruitment/candidates/${c.id}`} prefetch={false} className="block rounded-xl border border-neutral-200 p-3 hover:ring-2 hover:ring-gold-400">
                        <b className="text-sm">{c.fullName}</b>
                        <div className="text-xs text-neutral-500">{candidateNumber(c.number)} · {SOURCE_LABELS[c.source]}{c.yearsExp != null ? ` · ${c.yearsExp} سنوات خبرة` : ""}</div>
                        {iv.count > 0 && <div className="mt-1 text-xs">المقابلات: <b>{iv.avg}/5</b> ({iv.count}){iv.noCount ? <span className="text-red-700"> · {iv.noCount} لا يوصي</span> : null}</div>}
                        {next && <div className="mt-1 text-xs text-violet-700">مقابلة {formatDate(next.at)}</div>}
                      </Link>
                    </li>
                  );
                })}
                {list.length === 0 && <li className="py-3 text-center text-xs text-neutral-400">لا أحد</li>}
              </ul>
            </div>
          );
        })}
      </section>

      {closed.length > 0 && (
        <section className="card overflow-x-auto">
          <h2 className="p-4 font-semibold">خارج المسار ({closed.length})</h2>
          <table className="table">
            <thead><tr><th>المرشح</th><th>المرحلة</th><th>السبب</th><th>التاريخ</th></tr></thead>
            <tbody>
              {closed.map((c) => (
                <tr key={c.id}>
                  <td><Link href={`/employees/recruitment/candidates/${c.id}`} prefetch={false} className="link">{c.fullName}</Link> <span className="text-xs text-neutral-500">{candidateNumber(c.number)}</span></td>
                  <td><StageChip s={c.stage} /></td>
                  <td className="text-xs text-neutral-600">{c.rejectReason ?? "—"}</td>
                  <td className="text-xs">{formatDate(c.stageChangedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {canAdd && job.status !== "CLOSED" && (
        <Collapsible label="إضافة مرشح">
          <ActionForm action={addCandidate} submitLabel="إضافة المرشح"><CandidateFields jobId={job.id} users={users} /></ActionForm>
        </Collapsible>
      )}
      {edit && (
        <Collapsible label="تعديل بيانات الوظيفة">
          <ActionForm action={saveJob} submitLabel="حفظ" resetOnSuccess={false}><JobFields job={job} units={units} users={users} /></ActionForm>
        </Collapsible>
      )}
    </div>
  );
}
