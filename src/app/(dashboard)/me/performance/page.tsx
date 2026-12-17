// تقييمي: التقييم الذاتي في الدورة الجارية، وآراء مطلوبة مني في زملائي، وخطة تطويري
import Link from "next/link";
import { redirect } from "next/navigation";
import ScoreInput from "@/components/ScoreInput";
import { CompareTable, DevPlan, SelfText } from "@/components/perf/Perf360Parts";
import ActionForm from "@/components/ui/ActionForm";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { PEER_KEYS } from "@/lib/perf360";
import { CRITERIA, periodLabel, type Scores } from "@/lib/performance";
import { saveSelf, submitPeer } from "@/app/(dashboard)/employees/perf360-actions";

export const metadata = { title: "تقييمي" };

export default async function MyPerformancePage() {
  const user = await requireUser();
  const [cycles, asks, reviews] = await Promise.all([
    db.reviewCycle.findMany({ where: { status: "OPEN" }, orderBy: { selfDue: "asc" } }),
    db.peerFeedback.findMany({ where: { raterId: user.id, status: "REQUESTED" }, include: { employee: { select: { fullName: true, jobTitle: true, reviews: { select: { period: true, status: true } } } } }, orderBy: { createdAt: "asc" } }),
    user.employeeId ? db.performanceReview.findMany({ where: { employeeId: user.employeeId, status: { not: "DRAFT" } }, include: { devActions: { orderBy: [{ doneAt: { sort: "asc", nulls: "first" } }, { dueDate: { sort: "asc", nulls: "last" } }] } }, orderBy: { periodStart: "desc" }, take: 4 }) : Promise.resolve([]),
  ]);
  if (!user.employeeId && !asks.length) redirect("/me");
  const pendingAsks = asks.filter((f) => !f.employee.reviews.some((r) => r.period === f.period && r.status !== "DRAFT"));
  const selves = user.employeeId ? await db.selfAssessment.findMany({ where: { employeeId: user.employeeId, period: { in: cycles.map((c) => c.period) } } }) : [];
  const locked = new Set(reviews.map((r) => r.period));
  const myCycles = user.employeeId ? cycles.filter((c) => !locked.has(c.period)) : [];

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader title="تقييمي" subtitle="قيّم نفسك بصدق، وأبدِ رأيك في زملائك، وتابع خطة تطويرك" crumbs={[{ label: "خدماتي", href: "/me" }, { label: "تقييمي" }]} />

      {myCycles.map((c) => {
        const s = selves.find((x) => x.period === c.period);
        const sc = (s?.scores ?? {}) as Scores;
        return (
          <section key={c.id} className="card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">تقييمي الذاتي — {periodLabel(c.period)}</h2>
              <span className={`rounded-full px-3 py-0.5 text-xs ${s?.submittedAt ? "bg-emerald-50 text-emerald-800" : "bg-gold-100 text-navy-900"}`}>
                {s?.submittedAt ? `أُرسل ${formatDate(s.submittedAt)}` : `آخر موعد ${formatDate(c.selfDue)}`}
              </span>
            </div>
            {c.note && <p className="text-sm text-neutral-600 whitespace-pre-line">{c.note}</p>}
            {s?.submittedAt ? (<><CompareTable self={sc} /><SelfText s={s} /><p className="text-xs text-neutral-500">وصل تقييمك لمديرك، وسيظهر لك تقييمه هنا وفي «خدماتي» عند إرساله.</p></>) : (
              <ActionForm action={saveSelf} submitLabel="حفظ" resetOnSuccess={false} className="space-y-4">
                <input type="hidden" name="period" value={c.period} />
                <div>{CRITERIA.map((k) => <ScoreInput key={k.key} name={`s_${k.key}`} label={k.label} hint={k.hint} value={sc[k.key]} />)}</div>
                <div className="grid gap-4 md:grid-cols-3">
                  <Field label="أبرز إنجازاتك في الفترة"><textarea name="achievements" rows={4} maxLength={2000} defaultValue={s?.achievements ?? ""} className="input" /></Field>
                  <Field label="التحديات التي واجهتك"><textarea name="challenges" rows={4} maxLength={2000} defaultValue={s?.challenges ?? ""} className="input" /></Field>
                  <Field label="ما تحتاجه من دعم أو تدريب"><textarea name="support" rows={4} maxLength={2000} defaultValue={s?.support ?? ""} className="input" /></Field>
                </div>
                <label className="flex items-center gap-2 rounded-xl bg-neutral-50 p-3 text-sm">
                  <input type="checkbox" name="submit" value="1" className="size-4 accent-brand-600" />
                  <span><b>إرسال لمديري</b> — لا يمكن التعديل بعد الإرسال (اتركه دون تحديد للحفظ كمسودة)</span>
                </label>
              </ActionForm>
            )}
          </section>
        );
      })}

      {pendingAsks.map((f) => (
        <section key={f.id} className="card p-5 space-y-3 ring-2 ring-gold-400/60">
          <h2 className="text-lg font-semibold">رأيك في أداء {f.employee.fullName}</h2>
          <p className="text-sm text-neutral-600">{f.employee.jobTitle} · {periodLabel(f.period)} — يصل رأيك لمديره مجمّعاً مع آراء زملاء آخرين دون اسمك.</p>
          <ActionForm action={submitPeer} submitLabel="إرسال رأيي" className="space-y-3">
            <input type="hidden" name="id" value={f.id} />
            <div>{PEER_KEYS.map((k) => { const c = CRITERIA.find((x) => x.key === k)!; return <ScoreInput key={k} name={`p_${k}`} label={c.label} hint={c.hint} />; })}</div>
            <Field label="ملاحظة بنّاءة (اختيارية)"><textarea name="comment" rows={2} maxLength={1000} className="input" placeholder="ما الذي يتميّز به؟ وما الذي لو حسّنه لكان أفضل؟" /></Field>
          </ActionForm>
          <ActionForm action={submitPeer} submitLabel="أعتذر عن إبداء الرأي" tone="danger" confirm="الاعتذار عن إبداء رأيك في هذا الزميل؟">
            <input type="hidden" name="id" value={f.id} /><input type="hidden" name="decline" value="1" />
          </ActionForm>
        </section>
      ))}

      {reviews.filter((r) => r.devActions.length).map((r) => (
        <div key={r.id} className="space-y-2">
          <div className="flex items-center justify-between text-sm"><b>{periodLabel(r.period)}</b>
            <Link href={`/employees/performance/review?employee=${r.employeeId}&period=${r.period}`} prefetch={false} className="link">عرض التقييم</Link></div>
          <DevPlan items={r.devActions} reviewId={r.id} manage={false} tick />
        </div>
      ))}

      {!myCycles.length && !pendingAsks.length && !reviews.some((r) => r.devActions.length) && (
        <div className="card p-10 text-center text-neutral-500">لا يوجد ما يحتاج إجراءً منك الآن. ستصلك إشعارات عند بدء دورة تقييم أو طلب رأيك في زميل.</div>
      )}
    </div>
  );
}
