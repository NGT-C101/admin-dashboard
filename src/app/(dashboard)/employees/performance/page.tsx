import Link from "next/link";
import { redirect } from "next/navigation";
import EmployeeAvatar from "@/components/EmployeeAvatar";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { REVIEW_STATUS_LABELS, currentPeriod, periodLabel, periodOptions, rating, type Scores } from "@/lib/performance";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import { formatDate } from "@/lib/format";
import { avgScores, distribution, selfGap } from "@/lib/perf360";
import { DAY_MS, dateKey, riyadhToday } from "@/lib/time";
import { closeCycle, openCycle } from "../perf360-actions";

export default async function PerformancePage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const user = await requireUser();
  const isLineManager = !!user.employeeId && (await db.employee.count({ where: { managerId: user.employeeId } })) > 0;
  const canView = can(user, "employees", "VIEW");
  if (!canView && !isLineManager) redirect("/");
  const period = periodOptions().includes((await searchParams).period ?? "") ? (await searchParams).period! : currentPeriod();

  const emps = await db.employee.findMany({
    where: { status: { not: "TERMINATED" }, ...(canView ? {} : { managerId: user.employeeId }), ...(user.employeeId ? { id: { not: user.employeeId } } : {}) },
    include: { reviews: { where: { period }, include: { reviewer: { select: { name: true } } } }, selfAssessments: { where: { period }, select: { submittedAt: true, scores: true } }, peerFeedback: { where: { period }, select: { status: true } }, manager: { select: { userId: true, fullName: true } }, position: { select: { title: true } } },
    orderBy: { fullName: "asc" },
  });
  const done = emps.filter((e) => e.reviews[0] && e.reviews[0].status !== "DRAFT");
  const avg = done.length ? done.reduce((a, e) => a + e.reviews[0].overall, 0) / done.length : null;
  const mayReview = (e: (typeof emps)[number]) => e.manager?.userId === user.id || can(user, "employees", "EDIT");
  const cycle = await db.reviewCycle.findUnique({ where: { period } });
  const manage = can(user, "employees", "MANAGE");
  const today = riyadhToday();
  const plus = (d: number) => dateKey(new Date(today.getTime() + d * DAY_MS));
  const selfSent = emps.filter((e) => e.selfAssessments[0]?.submittedAt).length;
  // المعايرة: توزيع الدرجات، ومتوسط كل مقيّم، وفجوة التقييم الذاتي
  const dist = distribution(done.map((e) => e.reviews[0].overall));
  const byReviewer = [...done.reduce((m, e) => {
    const k = e.reviews[0].reviewer.name; const x = m.get(k) ?? { n: 0, sum: 0 };
    m.set(k, { n: x.n + 1, sum: x.sum + e.reviews[0].overall }); return m;
  }, new Map<string, { n: number; sum: number }>())].map(([name, x]) => ({ name, n: x.n, avg: x.sum / x.n })).sort((a, b) => b.avg - a.avg);
  const gaps = done.flatMap((e) => {
    const s = e.selfAssessments[0];
    const g = s?.submittedAt ? selfGap(avgScores(s.scores as Scores), avgScores(e.reviews[0].scores as Scores)) : null;
    return g?.flag ? [{ e, g }] : [];
  });

  return (
    <div className="space-y-6">
      <PageHeader title="تقييم الأداء" crumbs={[{ label: "الموظفين", href: "/employees/profiles" }, { label: "تقييم الأداء" }]} />
      <form className="flex flex-wrap items-end gap-2">
        <label className="text-sm space-y-1"><span className="block text-neutral-600">فترة التقييم</span>
          <select name="period" defaultValue={period} className="input w-auto">{periodOptions().map((p) => <option key={p} value={p}>{periodLabel(p)}</option>)}</select></label>
        <button className="btn-secondary">عرض</button>
      </form>
      <section className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">دورة التقييم — {periodLabel(period)}</h2>
          {cycle && <span className={`rounded-full px-3 py-0.5 text-xs ${cycle.status === "OPEN" ? "bg-emerald-50 text-emerald-800" : "bg-neutral-100 text-neutral-600"}`}>{cycle.status === "OPEN" ? "جارية" : "مغلقة"}</span>}
        </div>
        {cycle ? (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <span>التقييم الذاتي حتى <b>{formatDate(cycle.selfDue)}</b> ({selfSent} من {emps.length})</span>
            <span>آراء الزملاء حتى <b>{formatDate(cycle.peerDue)}</b></span>
            <span>تقييم المديرين حتى <b>{formatDate(cycle.managerDue)}</b></span>
            {manage && <ConfirmForm action={closeCycle} fields={{ id: cycle.id, reopen: cycle.status === "OPEN" ? "0" : "1" }}
              confirm={cycle.status === "OPEN" ? "إغلاق الدورة؟ يتوقف التقييم الذاتي والتذكيرات." : "إعادة فتح الدورة؟"} label={cycle.status === "OPEN" ? "إغلاق الدورة" : "إعادة فتح"} className="btn-secondary !py-1 !text-xs" />}
          </div>
        ) : manage ? (
          <Collapsible label="بدء دورة تقييم لهذه الفترة">
            <ActionForm action={openCycle} submitLabel="بدء الدورة وإبلاغ الموظفين" className="space-y-3">
              <input type="hidden" name="period" value={period} />
              <p className="text-sm text-neutral-600">يُطلب من كل موظف تقييم نفسه، ويطلب كل مدير آراء زملاء الموظف، ثم يُكمل المدير التقييم. تصل التذكيرات تلقائياً قبل كل موعد.</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="آخر موعد للتقييم الذاتي"><DateField name="selfDue" required defaultValue={plus(7)} /></Field>
                <Field label="آخر موعد لآراء الزملاء"><DateField name="peerDue" required defaultValue={plus(10)} /></Field>
                <Field label="آخر موعد لتقييم المديرين"><DateField name="managerDue" required defaultValue={plus(14)} /></Field>
              </div>
              <Field label="رسالة للموظفين (اختيارية)"><textarea name="note" rows={2} maxLength={500} className="input" /></Field>
            </ActionForm>
          </Collapsible>
        ) : <p className="text-sm text-neutral-500">لا توجد دورة تقييم لهذه الفترة.</p>}
      </section>
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        {[["الموظفون", emps.length], ["تم تقييمهم", done.length], ["بانتظار التقييم", emps.length - done.length], ["متوسط الأداء", avg === null ? "—" : avg.toFixed(2)]].map(([l, v]) => (
          <div key={l as string} className="card p-4"><div className="text-2xl font-bold">{v}</div><div className="text-sm text-neutral-500">{l}</div></div>
        ))}
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>الموظف</th><th>المدير المباشر</th><th>تقييم ذاتي</th><th>الزملاء</th><th>الحالة</th><th>الدرجة</th><th>التقدير</th><th></th></tr></thead>
          <tbody>
            {emps.map((e) => {
              const r = e.reviews[0];
              const rt = r && r.status !== "DRAFT" ? rating(r.overall) : null;
              return (
                <tr key={e.id}>
                  <td><div className="flex items-center gap-2"><EmployeeAvatar name={e.fullName} size="sm" /><div>
                    <div className="font-medium">{e.fullName}</div><div className="text-xs text-neutral-500">{e.position?.title ?? e.jobTitle}</div></div></div></td>
                  <td className="text-sm">{e.manager?.fullName ?? "—"}</td>
                  <td className="text-xs">{e.selfAssessments[0]?.submittedAt ? <span className="text-emerald-700">✓ أُرسل</span> : e.selfAssessments[0] ? "مسودة" : <span className="text-neutral-400">—</span>}</td>
                  <td className="text-xs tabular-nums">{e.peerFeedback.length ? `${e.peerFeedback.filter((f) => f.status === "SUBMITTED").length} من ${e.peerFeedback.length}` : <span className="text-neutral-400">—</span>}</td>
                  <td className="text-xs">{r ? REVIEW_STATUS_LABELS[r.status] : <span className="text-neutral-400">لم يبدأ</span>}</td>
                  <td className="font-bold">{rt ? r!.overall.toFixed(2) : "—"}</td>
                  <td>{rt && <span className={`rounded-full px-2.5 py-0.5 text-xs ${rt.cls}`}>{rt.label}</span>}</td>
                  <td className="text-left">
                    {(mayReview(e) || r) && (
                      <Link href={`/employees/performance/review?employee=${e.id}&period=${period}`} className={r && r.status !== "DRAFT" ? "link text-sm" : "btn-primary !py-1 !text-xs"}>
                        {r && r.status !== "DRAFT" ? "عرض" : r ? "إكمال التقييم" : "تقييم"}
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
            {emps.length === 0 && <tr><td colSpan={8} className="text-center text-neutral-500 py-8">لا يوجد موظفون للتقييم</td></tr>}
          </tbody>
        </table>
      </div>
      {canView && done.length > 0 && (
        <section className="grid gap-4 lg:grid-cols-3">
          <div className="card p-5 space-y-2">
            <h2 className="font-semibold">توزيع التقديرات</h2>
            <p className="text-xs text-neutral-500">{done.length} تقييمات مكتملة — للتأكد من أن التقديرات ليست مرتفعة أو منخفضة للجميع.</p>
            {dist.map((b) => (
              <div key={b.key} className="flex items-center gap-2 text-sm">
                <span className="w-28 shrink-0">{b.label}</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-navy-700" style={{ width: `${b.pct}%` }} /></div>
                <span className="w-16 text-left text-xs tabular-nums"><b>{b.n}</b> · {b.pct}%</span>
              </div>
            ))}
          </div>
          <div className="card p-5 space-y-2">
            <h2 className="font-semibold">متوسط كل مقيّم</h2>
            <p className="text-xs text-neutral-500">فرق كبير بين المقيّمين قد يعني تساهلاً أو تشدداً يحتاج معايرة.</p>
            <ul className="divide-y divide-neutral-100 text-sm">
              {byReviewer.map((x) => <li key={x.name} className="flex justify-between py-1.5"><span>{x.name} <span className="text-xs text-neutral-500">({x.n})</span></span><b className="tabular-nums">{x.avg.toFixed(2)}</b></li>)}
            </ul>
          </div>
          <div className="card p-5 space-y-2">
            <h2 className="font-semibold">فجوة التقييم الذاتي</h2>
            <p className="text-xs text-neutral-500">موظفون يختلف تقييمهم لأنفسهم عن تقييم المدير بدرجة أو أكثر — يستحقون حواراً.</p>
            <ul className="divide-y divide-neutral-100 text-sm">
              {gaps.map(({ e, g }) => (
                <li key={e.id} className="flex items-center justify-between gap-2 py-1.5">
                  <Link href={`/employees/performance/review?employee=${e.id}&period=${period}`} prefetch={false} className="link">{e.fullName}</Link>
                  <span className={`text-xs ${g.flag === "over" ? "text-amber-700" : "text-sky-700"}`}>{g.flag === "over" ? "تقييمه لنفسه أعلى" : "تقييمه لنفسه أقل"} بـ {Math.abs(g.gap).toFixed(1)}</span>
                </li>
              ))}
              {gaps.length === 0 && <li className="py-2 text-neutral-500">لا توجد فجوات كبيرة.</li>}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}
