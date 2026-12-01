import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { agreeGoalPlan, copyPreviousGoals, deleteGoal, sendGoalPlan, updateGoalProgress } from "../../goal-actions";
import { GoalForm, PctBar } from "@/components/hr/GoalParts";
import ActionForm from "@/components/ui/ActionForm";
import SignFields from "@/components/signature/SignFields";
import SignatureStamp from "@/components/signature/SignatureStamp";
import { latestSignature } from "@/lib/signature";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { METRIC_INFO, PLAN_STATUS_LABELS, PLAN_STATUS_STYLES, canSetGoals, goalActual, goalPct, monthActuals, planPct } from "@/lib/goals";
import { currentMonthKey, monthLabel } from "@/lib/time";

const shift = (m: string, k: number) => {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + k, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const num = (v: number | null) => (v == null ? "—" : Number.isInteger(v) ? String(v) : v.toFixed(1));

export default async function EmployeeGoalsPage({ params, searchParams }: { params: Promise<{ employeeId: string }>; searchParams: Promise<{ month?: string }> }) {
  const user = await requireUser();
  const { employeeId } = await params;
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : currentMonthKey();
  const e = await db.employee.findUnique({
    where: { id: employeeId },
    select: { id: true, fullName: true, jobTitle: true, hireDate: true, userId: true, manager: { select: { userId: true, fullName: true } } },
  });
  if (!e) notFound();
  const setter = canSetGoals(user, e);
  const own = user.employeeId === e.id;
  if (!setter && !own) redirect("/");

  const plan = await db.goalPlan.findUnique({ where: { employeeId_month: { employeeId, month } }, include: { goals: { orderBy: { order: "asc" } }, setBy: { select: { name: true } } } });
  const actuals = await monthActuals(e, month);
  const goals = plan?.goals ?? [];
  const pct = goals.length ? planPct(goals, actuals) : null;
  const totalWeight = goals.reduce((s, g) => s + g.weight, 0);
  const base = `/employees/goals/${e.id}`;

  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader title={`أهداف ${e.fullName}`} crumbs={[{ label: "الأهداف الشهرية", href: setter ? `/employees/goals?month=${month}` : "/me" }, { label: e.fullName }]}
        actions={plan && <Badge className={PLAN_STATUS_STYLES[plan.status]}>{PLAN_STATUS_LABELS[plan.status]}</Badge>} />

      <div className="flex items-center justify-between gap-3">
        <Link href={`${base}?month=${shift(month, -1)}`} className="btn-secondary !py-1.5"><ChevronRight size={16} /> الشهر السابق</Link>
        <span className="font-display text-lg font-bold text-white">{monthLabel(month)}</span>
        <Link href={`${base}?month=${shift(month, 1)}`} className="btn-secondary !py-1.5">الشهر التالي <ChevronLeft size={16} /></Link>
      </div>

      {goals.length > 0 && (
        <section className="card p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">نسبة إنجاز الشهر</h2>
            {plan?.agreedAt && <span className="text-xs text-neutral-500">وافق الموظف {formatDateTime(plan.agreedAt)}</span>}
          </div>
          <PctBar pct={pct} label="إنجاز الشهر" />
          {!e.userId && <p className="text-xs text-amber-800">الموظف ليس لديه حساب دخول، فالمؤشرات المرتبطة بالمعاملات وعروض الأسعار لا تُحسب تلقائياً.</p>}
          {plan?.employeeComment && <p className="text-sm"><span className="text-neutral-500">تعليق الموظف: </span>{plan.employeeComment}</p>}
        </section>
      )}

      <section className="card p-0 overflow-x-auto">
        <table className="table min-w-[720px]">
          <thead><tr><th>الهدف</th><th>القياس</th><th>المستهدف</th><th>المحقق</th><th className="w-56">الإنجاز</th><th>الوزن</th>{setter && <th />}</tr></thead>
          <tbody>
            {goals.length === 0 && <tr><td colSpan={7} className="py-10 text-center text-neutral-500">لا توجد أهداف لهذا الشهر{setter ? " — أضف أول هدف من الأسفل" : ""}</td></tr>}
            {goals.map((g) => {
              const actual = goalActual(g, actuals);
              const info = METRIC_INFO[g.metric];
              return (
                <tr key={g.id} className="align-top">
                  <td>
                    <div className="font-medium">{g.title}</div>
                    {g.progressNote && <div className="text-xs text-neutral-500">{g.progressNote}</div>}
                    {g.metric === "MANUAL" && (own || setter) && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs text-brand-700">تحديث المحقق</summary>
                        <ActionForm action={updateGoalProgress} submitLabel="حفظ" resetOnSuccess={false} className="mt-2 flex flex-wrap items-end gap-2">
                          <input type="hidden" name="goalId" value={g.id} />
                          <input name="value" required inputMode="decimal" dir="ltr" defaultValue={g.manualValue == null ? "" : Number(g.manualValue)} aria-label="القيمة المحققة" className="input !py-1 w-24" />
                          <input name="note" defaultValue={g.progressNote ?? ""} placeholder="ملاحظة" aria-label="ملاحظة" className="input !py-1 w-48" />
                        </ActionForm>
                      </details>
                    )}
                  </td>
                  <td className="text-xs">{info.label}{info.auto && <div className="text-emerald-700">تلقائي</div>}</td>
                  <td className="tabular-nums">{num(Number(g.target))} <span className="text-xs text-neutral-500">{info.unit}</span></td>
                  <td className="tabular-nums font-semibold">{num(actual)}</td>
                  <td><PctBar pct={goalPct(g, actual)} label={g.title} /></td>
                  <td className="tabular-nums text-neutral-600">{totalWeight ? `${Math.round((g.weight / totalWeight) * 100)}%` : "—"}</td>
                  {setter && (
                    <td>
                      <form action={deleteGoal}><input type="hidden" name="goalId" value={g.id} /><button className="p-1 text-red-600 hover:text-red-800" aria-label={`حذف ${g.title}`}><Trash2 size={15} /></button></form>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {plan?.status === "AGREED" && (async () => {
        const sig = await latestSignature("GOALS_AGREE", plan.id);
        return sig ? <div className="flex flex-wrap items-center gap-3"><SignatureStamp sig={sig} label="موافقة الموظف على الأهداف" /></div> : null;
      })()}

      {own && plan?.status === "SENT" && (
        <section className="card p-5 space-y-3 ring-2 ring-gold-400">
          <h2 className="font-semibold">أهدافك لهذا الشهر بانتظار موافقتك</h2>
          <ActionForm action={agreeGoalPlan} submitLabel="اطلعت وأوافق على الأهداف — توقيع">
            <input type="hidden" name="planId" value={plan.id} />
            <Field label="تعليق (اختياري)"><textarea name="comment" rows={2} className="input" /></Field>
            <SignFields />
          </ActionForm>
        </section>
      )}

      {setter && (
        <div className="space-y-3">
          <Collapsible label="إضافة هدف" defaultOpen={goals.length === 0}><GoalForm employeeId={e.id} month={month} /></Collapsible>
          {goals.length > 0 && (
            <Collapsible label="تعديل الأهداف">
              <div className="space-y-4 divide-y divide-neutral-100">
                {goals.map((g) => <div key={g.id} className="pt-4 first:pt-0"><GoalForm employeeId={e.id} month={month} goal={g} /></div>)}
              </div>
            </Collapsible>
          )}
          <div className="flex flex-wrap gap-3">
            {goals.length === 0 && (
              <ActionForm action={copyPreviousGoals} submitLabel="نسخ أهداف الشهر السابق" className="flex flex-col gap-2">
                <input type="hidden" name="employeeId" value={e.id} /><input type="hidden" name="month" value={month} />
              </ActionForm>
            )}
            {plan && goals.length > 0 && plan.status !== "AGREED" && (
              <ActionForm action={sendGoalPlan} submitLabel={plan.status === "SENT" ? "إعادة الإرسال للموظف" : "إرسال الأهداف للموظف للموافقة"} className="flex flex-col gap-2">
                <input type="hidden" name="planId" value={plan.id} />
              </ActionForm>
            )}
          </div>
          {plan && <p className="text-xs text-navy-200">وضعها: {plan.setBy.name}. أي تعديل بعد موافقة الموظف يعيدها لموافقته.</p>}
        </div>
      )}
    </div>
  );
}
