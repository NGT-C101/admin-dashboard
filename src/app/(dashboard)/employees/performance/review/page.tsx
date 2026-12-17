import { notFound, redirect } from "next/navigation";
import SignatureStamp from "@/components/signature/SignatureStamp";
import { latestSignature } from "@/lib/signature";
import { periodGoalsPct, pctColor, pctText } from "@/lib/goals";
import Link from "next/link";
import MetricsPanel from "@/components/MetricsPanel";
import PrintButton from "@/components/PrintButton";
import ReviewView from "@/components/ReviewView";
import TrainingInReview from "@/components/hr/TrainingInReview";
import ScoreInput from "@/components/ScoreInput";
import ActionForm from "@/components/ui/ActionForm";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { CRITERIA, canReview, computeMetrics, periodLabel, periodRange, type Scores } from "@/lib/performance";
import { reopenReview, saveReview } from "../../review-actions";
import { cancelPeer, requestPeers } from "../../perf360-actions";
import { CompareTable, DevPlan, SelfText } from "@/components/perf/Perf360Parts";
import { PEER_MAX, peerSummary } from "@/lib/perf360";
import { formatDate } from "@/lib/format";
import Collapsible from "@/components/ui/Collapsible";

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ employee?: string; period?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const range = periodRange(sp.period ?? "");
  if (!range || !sp.employee) notFound();
  const e = await db.employee.findUnique({ where: { id: sp.employee }, include: { manager: { select: { userId: true } }, position: { select: { title: true } } } });
  if (!e) notFound();
  const r = await db.performanceReview.findUnique({ where: { employeeId_period: { employeeId: e.id, period: sp.period! } }, include: { reviewer: { select: { name: true } } } });
  const reviewer = canReview(user, e);
  if (!reviewer && !can(user, "employees", "VIEW") && user.employeeId !== e.id) redirect("/");
  const title = `تقييم أداء ${e.fullName}`;
  const crumbs = [{ label: "تقييم الأداء", href: `/employees/performance?period=${sp.period}` }, { label: periodLabel(sp.period!) }];
  const owner = user.employeeId === e.id;
  const manage = reviewer || can(user, "employees", "MANAGE");
  // تقييم 360: التقييم الذاتي وآراء الزملاء وخطة التطوير
  const [self, peerList, devs, cycle] = await Promise.all([
    db.selfAssessment.findUnique({ where: { employeeId_period: { employeeId: e.id, period: sp.period! } } }),
    db.peerFeedback.findMany({ where: { employeeId: e.id, period: sp.period! }, include: { rater: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
    r ? db.devAction.findMany({ where: { reviewId: r.id }, orderBy: [{ doneAt: { sort: "asc", nulls: "first" } }, { dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] }) : Promise.resolve([]),
    db.reviewCycle.findUnique({ where: { period: sp.period! } }),
  ]);
  const peers = peerList.length ? peerSummary(peerList) : null;
  const selfSent = self?.submittedAt ? self : null;
  // التعليقات بلا أسماء ولا ترتيب زمني (لا تُعرض للموظف نفسه)
  const comments = peers && !peers.hidden && !owner ? peerList.filter((f) => f.status === "SUBMITTED" && f.comment).map((f) => f.comment!).sort() : [];
  const Comments = comments.length ? (
    <div className="space-y-2"><h3 className="text-sm font-semibold">ملاحظات الزملاء (دون أسماء)</h3>
      {comments.map((c, i) => <blockquote key={i} className="rounded-xl border-r-4 border-emerald-500 bg-emerald-50/50 p-3 text-sm whitespace-pre-line">{c}</blockquote>)}</div>
  ) : null;

  if (r && r.status !== "DRAFT") {
    return (
      <div className="space-y-6 max-w-5xl">
        <PageHeader title={title} crumbs={crumbs} actions={<div className="print:hidden flex gap-2">
          {can(user, "employees", "MANAGE") && <form action={reopenReview}><input type="hidden" name="id" value={r.id} /><button className="btn-secondary">إعادة فتح التقييم</button></form>}
          <PrintButton /></div>} />
        <ReviewView r={r} reviewerName={r.reviewer.name} />
        {(selfSent || (peers && !peers.hidden)) && (
          <section className="card p-5 space-y-4 print:break-inside-avoid">
            <h2 className="font-semibold">مقارنة 360</h2>
            <CompareTable manager={r.scores as Scores} self={selfSent?.scores as Scores | undefined} peers={peers} />
            {selfSent && <SelfText s={selfSent} />}
            {Comments}
          </section>
        )}
        {(manage || owner) && <DevPlan items={devs} reviewId={r.id} manage={manage} tick={manage || owner} />}
        {r.status === "ACKNOWLEDGED" && await (async () => { const sig = await latestSignature("REVIEW_ACK", r.id); return sig ? <SignatureStamp sig={sig} label="اطلاع الموظف على التقييم" /> : null; })()}
        <TrainingInReview employeeId={e.id} start={range.start} end={range.end} />
      </div>
    );
  }
  if (!reviewer) return <div className="card p-10 text-center text-neutral-500">لم يُستكمل هذا التقييم بعد</div>;

  const metrics = await computeMetrics(e, range.start, range.end);
  const goals = await periodGoalsPct(e, range.start, range.end);
  const scores = (r?.scores ?? {}) as Scores;
  const asked = new Set(peerList.map((f) => f.raterId));
  const colleagues = (await db.user.findMany({
    where: { active: true, id: { not: user.id }, employee: { status: { not: "TERMINATED" }, id: { not: e.id } } },
    select: { id: true, name: true, employee: { select: { orgUnitId: true, orgUnit: { select: { name: true } } } } }, orderBy: { name: "asc" },
  })).filter((c) => !asked.has(c.id)).sort((a, b) => Number(b.employee?.orgUnitId === e.orgUnitId) - Number(a.employee?.orgUnitId === e.orgUnitId));
  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader title={title} crumbs={crumbs} />
      <section className="card p-5">
        <h2 className="font-semibold">مؤشرات الفترة (تلقائية من المنصة)</h2>
        <p className="text-xs text-neutral-500 mb-3">{e.position?.title ?? e.jobTitle} · {periodLabel(sp.period!)} — تُحفظ مع التقييم عند إرساله.</p>
        <MetricsPanel m={metrics} />
      </section>
      <section className="card p-5 space-y-2">
        <h2 className="font-semibold">الأهداف الشهرية في الفترة</h2>
        {goals ? (
          <p className="text-sm">متوسط الإنجاز <b style={{ color: pctColor(goals.pct) }}>{pctText(goals.pct)}</b> في {goals.months} {goals.months === 1 ? "شهر" : "أشهر"} — يمثّل <b>50%</b> من الدرجة النهائية، والمعايير أدناه 50%.</p>
        ) : <p className="text-sm text-neutral-500">لا توجد أهداف شهرية معتمدة للموظف في هذه الفترة، فالدرجة النهائية = متوسط المعايير. <Link href={`/employees/goals/${e.id}`} className="link">وضع أهداف</Link></p>}
      </section>
      <TrainingInReview employeeId={e.id} start={range.start} end={range.end} />
      <section className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">التقييم الذاتي</h2>
          {cycle && <span className="text-xs text-neutral-500">موعده {formatDate(cycle.selfDue)}</span>}
        </div>
        {selfSent ? (<><CompareTable self={selfSent.scores as Scores} peers={peers} /><SelfText s={selfSent} /></>)
          : <p className="text-sm text-neutral-500">{cycle ? "لم يرسل الموظف تقييمه الذاتي بعد." : "لا توجد دورة تقييم لهذه الفترة، فلا يُطلب تقييم ذاتي. يمكن بدء دورة من صفحة تقييم الأداء."}</p>}
      </section>
      <section className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">آراء الزملاء (360)</h2>
          {peers && <span className="text-sm text-neutral-600">وصل {peers.submitted} من {peers.asked}</span>}
        </div>
        <p className="text-xs text-neutral-500">يقيّم الزملاء أربعة معايير (الجودة، خدمة العملاء، التعاون، المبادرة). تظهر لك النتيجة مجمّعة دون ربطها بأسمائهم.</p>
        {peerList.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {peerList.map((f) => (
              <li key={f.id} className="flex items-center gap-2 rounded-full bg-neutral-100 px-3 py-1 text-xs">
                {f.rater.name} · {f.status === "SUBMITTED" ? "أرسل" : f.status === "DECLINED" ? "اعتذر" : "بانتظاره"}
                {f.status === "REQUESTED" && <form action={cancelPeer}><input type="hidden" name="id" value={f.id} /><button className="text-red-700 hover:underline">إلغاء</button></form>}
              </li>
            ))}
          </ul>
        )}
        {Comments}
        {peerList.length < PEER_MAX && (
          <Collapsible label="طلب رأي زملاء">
            <ActionForm action={requestPeers} submitLabel="إرسال الطلب" className="space-y-3">
              <input type="hidden" name="employeeId" value={e.id} /><input type="hidden" name="period" value={sp.period} />
              <Field label={`اختر الزملاء (حتى ${PEER_MAX - peerList.length}) — اضغط Ctrl لاختيار أكثر من واحد`}>
                <select name="raterId" multiple size={7} required className="input">
                  {colleagues.map((c) => <option key={c.id} value={c.id}>{c.name}{c.employee?.orgUnit ? ` — ${c.employee.orgUnit.name}` : ""}</option>)}
                </select>
              </Field>
            </ActionForm>
          </Collapsible>
        )}
      </section>
      <ActionForm action={saveReview} submitLabel="حفظ" resetOnSuccess={false} className="space-y-5">
        <input type="hidden" name="employeeId" value={e.id} /><input type="hidden" name="period" value={sp.period} />
        <section className="card p-5">
          <h2 className="font-semibold mb-1">تقييم المعايير</h2>
          {CRITERIA.map((c) => {
            const sv = (selfSent?.scores as Scores | undefined)?.[c.key];
            const pv = peers && !peers.hidden ? peers.per[c.key] : null;
            const note = [sv ? `تقييمه لنفسه: ${sv}` : "", pv ? `الزملاء: ${pv}` : ""].filter(Boolean).join(" · ");
            return <ScoreInput key={c.key} name={`c_${c.key}`} label={c.label} hint={c.hint} value={scores[c.key]} note={note || undefined} />;
          })}
        </section>
        <section className="card p-5 grid gap-4 md:grid-cols-3">
          <Field label="نقاط القوة"><textarea name="strengths" rows={4} defaultValue={r?.strengths ?? ""} className="input" /></Field>
          <Field label="مجالات التحسين"><textarea name="improvements" rows={4} defaultValue={r?.improvements ?? ""} className="input" /></Field>
          <Field label="الأهداف للفترة القادمة"><textarea name="goals" rows={4} defaultValue={r?.goals ?? ""} className="input" /></Field>
        </section>
        <label className="card p-4 flex items-center gap-2 text-sm">
          <input type="checkbox" name="submitToEmployee" className="size-4 accent-brand-600" />
          <span><b>إرسال التقييم للموظف</b> — لا يمكن التعديل بعد الإرسال (اتركه دون تحديد للحفظ كمسودة)</span>
        </label>
      </ActionForm>
      {r ? <DevPlan items={devs} reviewId={r.id} manage tick /> : <p className="text-sm text-neutral-500">احفظ التقييم مسودةً أولاً لتتمكن من إضافة خطة التطوير.</p>}
    </div>
  );
}
