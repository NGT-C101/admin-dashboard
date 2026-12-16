import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { MonthField } from "@/components/ui/DateField";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatSAR, txNumber } from "@/lib/format";
import { computeIncentives, getIncentiveSettings } from "@/lib/incentives";
import { currentMonthKey } from "@/lib/time";
import { approveAllIncentives, approveIncentive, cancelIncentive, saveIncentiveSettingsAction } from "../incentive-actions";

export const dynamic = "force-dynamic";

// حوافز الموظفين الشهرية: الاحتساب من القواعد ← الاعتماد ← الإضافة التلقائية لمسير الشهر
export default async function IncentivesPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireSection("employees", "MANAGE");
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : currentMonthKey();
  const [s, services, awards, run] = await Promise.all([
    getIncentiveSettings(),
    db.serviceType.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.incentiveAward.findMany({ where: { month }, include: { approvedBy: { select: { name: true } } } }),
    db.payrollRun.findUnique({ where: { month }, select: { id: true, status: true } }),
  ]);
  const rows = await computeIncentives(month, s);
  const award = new Map(awards.map((a) => [a.employeeId, a]));
  const locked = !!run && run.status !== "DRAFT";
  const pending = rows.filter((r) => r.total > 0 && !award.has(r.employeeId));
  const approvedTotal = awards.reduce((x, a) => x + Number(a.amount), 0);
  const computedTotal = rows.reduce((x, r) => x + r.total, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="حوافز الموظفين" crumbs={[{ label: "الموارد البشرية" }, { label: "حوافز الموظفين" }]}
        actions={<Link href="/employees/payroll" className="btn-secondary">الرواتب والمستحقات</Link>} />

      <div className="card p-4">
        <Collapsible label="قواعد الحوافز" defaultOpen={!s.enabled}>
          <ActionForm action={saveIncentiveSettingsAction} submitLabel="حفظ القواعد" resetOnSuccess={false}>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={s.enabled} /> تفعيل الحوافز</label>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
              <L label="عن كل معاملة منجزة (ر.س)"><input name="txFlat" defaultValue={s.txFlat || ""} inputMode="decimal" dir="ltr" className="input" placeholder="25" /></L>
              <L label="+ نسبة من أتعاب المعاملة %"><input name="txPercent" defaultValue={s.txPercent || ""} inputMode="decimal" dir="ltr" className="input" placeholder="5" /></L>
              <L label="المعاملة المتأخرة تأخذ % من حافزها"><input name="lateFactor" defaultValue={s.lateFactor} inputMode="decimal" dir="ltr" className="input" /></L>
              <L label="عمولة التحصيل من عملاء الموظف % (قبل الضريبة)"><input name="collectionPercent" defaultValue={s.collectionPercent || ""} inputMode="decimal" dir="ltr" className="input" placeholder="2" /></L>
              <L label="مكافأة التقييم (ر.س)"><input name="ratingBonus" defaultValue={s.ratingBonus || ""} inputMode="decimal" dir="ltr" className="input" placeholder="200" /></L>
              <L label="لمتوسط تقييم لا يقل عن (من 5)"><input name="ratingMin" defaultValue={s.ratingMin} inputMode="decimal" dir="ltr" className="input" /></L>
              <L label="وعدد تقييمات لا يقل عن"><input name="ratingCount" defaultValue={s.ratingCount} inputMode="numeric" dir="ltr" className="input" /></L>
              <L label="مكافأة رضا العملاء (ر.س)"><input name="surveyBonus" defaultValue={s.surveyBonus || ""} inputMode="decimal" dir="ltr" className="input" placeholder="200" /></L>
              <L label="لمتوسط رضا لا يقل عن (من 5)"><input name="surveyMin" defaultValue={s.surveyMin} inputMode="decimal" dir="ltr" className="input" /></L>
              <L label="وعدد استبيانات مُجابة لا يقل عن"><input name="surveyCount" defaultValue={s.surveyCount} inputMode="numeric" dir="ltr" className="input" /></L>
              <L label="الحد الأعلى الشهري للموظف (0 = بلا حد)"><input name="cap" defaultValue={s.cap || ""} inputMode="decimal" dir="ltr" className="input" placeholder="3000" /></L>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="complaintHold" defaultChecked={s.complaintHold} /> حجب حافز المعاملة التي عليها شكوى عميل قائمة حتى تُحل</label>
            {services.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer text-sky-700">مبلغ خاص لخدمات بعينها (يحل محل المبلغ الثابت)</summary>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {services.map((sv) => <L key={sv.id} label={sv.name}><input name={`svc:${sv.id}`} defaultValue={s.services[sv.id] ?? ""} inputMode="decimal" dir="ltr" className="input" /></L>)}
                </div>
              </details>
            )}
            <p className="text-xs text-neutral-500">المعاملة تُحتسب للمسؤول عنها في الشهر الذي أُنجزت فيه أول مرة. التحصيل = دفعات الشهر على فواتير العملاء الذين الموظف مديرُ حسابهم. الحافز المعتمد يُضاف تلقائياً لمسير الشهر (بند «حوافز»)، واعتماد المسير يقفل حوافز شهره.</p>
          </ActionForm>
        </Collapsible>
      </div>

      <form className="card flex flex-wrap items-end gap-3 p-4 text-sm">
        <label className="space-y-1"><span className="block text-xs text-neutral-500">الشهر</span><MonthField name="month" defaultValue={month} /></label>
        <button className="btn-primary">عرض</button>
      </form>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><div className="text-xs text-neutral-500">المحسوب للشهر</div><div className="mt-1 text-2xl font-bold">{formatSAR(computedTotal)}</div></div>
        <div className="card p-4"><div className="text-xs text-neutral-500">المعتمد</div><div className="mt-1 text-2xl font-bold text-emerald-700">{formatSAR(approvedTotal)}</div><div className="text-xs text-neutral-500">{awards.length} موظف</div></div>
        <div className="card p-4"><div className="text-xs text-neutral-500">مسير الشهر</div><div className="mt-1 text-lg font-bold">{run ? <Link href={`/employees/payroll/${run.id}`} className="link">{run.status === "DRAFT" ? "مسودة — أعد الحساب بعد الاعتماد" : "معتمد (الحوافز مقفلة)"}</Link> : "لم يُنشأ بعد"}</div></div>
      </div>

      {!s.enabled && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 ring-1 ring-amber-200">الحوافز غير مفعّلة — الأرقام أدناه للمعاينة فقط.</p>}
      {s.enabled && !locked && pending.length > 0 && (
        <ConfirmForm action={approveAllIncentives} fields={{ month }} confirm={`اعتماد حوافز ${pending.length} موظف بالمبالغ المحسوبة؟`} label={`اعتماد الكل بالمحسوب (${pending.length})`} className="btn-success" />
      )}

      <div className="space-y-3">
        {rows.length === 0 && <p className="card p-6 text-center text-sm text-neutral-500">لا يوجد موظفون مستحقون لهم حساب دخول.</p>}
        {rows.map((r) => {
          const a = award.get(r.employeeId);
          return (
            <div key={r.employeeId} className="card space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="font-semibold">{r.name}</div>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span>المحسوب <b>{formatSAR(r.total)}</b>{r.capped && <span className="text-xs text-amber-700"> (بالحد الأعلى، قبله {formatSAR(r.gross)})</span>}</span>
                  {a && <span className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-700 ring-1 ring-emerald-200">معتمد {formatSAR(a.amount)} — {a.approvedBy.name} {formatDate(a.approvedAt)}</span>}
                </div>
              </div>
              <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg bg-neutral-50 p-2">معاملات منجزة: <b>{r.txs.length}</b>{r.txs.some((t) => t.late) && <span className="text-xs text-rose-700"> ({r.txs.filter((t) => t.late).length} متأخرة)</span>}{r.txs.some((t) => t.held) && <span className="text-xs text-rose-700"> ({r.txs.filter((t) => t.held).length} محجوبة بشكوى)</span>} → <b>{formatSAR(r.txTotal)}</b></div>
                <div className="rounded-lg bg-neutral-50 p-2">تحصيل من عملائه: {formatSAR(r.collected)} (قبل الضريبة {formatSAR(r.collectedNet)}) → <b>{formatSAR(r.collectionTotal)}</b></div>
                <div className="rounded-lg bg-neutral-50 p-2">التقييم: {r.ratingAvg ?? "—"} من 5 ({r.ratingCount} تقييم) → <b>{formatSAR(r.ratingTotal)}</b></div>
                <div className="rounded-lg bg-neutral-50 p-2">رضا العملاء: {r.surveyAvg ?? "—"} من 5 ({r.surveyCount} استبيان) → <b>{formatSAR(r.surveyTotal)}</b></div>
              </div>
              {r.txs.length > 0 && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-sky-700">تفصيل المعاملات</summary>
                  <table className="table mt-2 text-xs">
                    <thead><tr><th>المعاملة</th><th>الخدمة</th><th>الأتعاب</th><th>أُنجزت</th><th>الحافز</th></tr></thead>
                    <tbody>{r.txs.map((t) => (
                      <tr key={t.id}><td><Link href={`/requests/all/${t.id}`} className="link">{txNumber(t.number)}</Link> {t.title}</td><td>{t.service ?? "—"}</td><td>{formatSAR(t.fee)}</td><td>{formatDate(new Date(t.doneAt))}{t.late && <span className="text-rose-700"> · متأخرة</span>}{t.held && <span className="text-rose-700"> · محجوبة: شكوى قائمة</span>}</td><td>{formatSAR(t.amount)}</td></tr>
                    ))}</tbody>
                  </table>
                </details>
              )}
              {s.enabled && !locked && (
                <div className="flex flex-wrap items-end gap-3">
                  <ActionForm action={approveIncentive} submitLabel={a ? "تحديث الاعتماد" : "اعتماد"} resetOnSuccess={false} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="month" value={month} /><input type="hidden" name="employeeId" value={r.employeeId} />
                    <label className="text-xs"><span className="block text-neutral-500">المبلغ</span><input name="amount" defaultValue={(a ? Number(a.amount) : r.total).toFixed(2)} inputMode="decimal" dir="ltr" className="input !w-28" /></label>
                    <label className="text-xs"><span className="block text-neutral-500">سبب التعديل (إن اختلف عن المحسوب)</span><input name="note" defaultValue={a?.note ?? ""} className="input !w-64" /></label>
                  </ActionForm>
                  {a && <ConfirmForm action={cancelIncentive} fields={{ id: a.id }} confirm="إلغاء اعتماد الحافز؟" label="إلغاء الاعتماد" className="text-xs text-rose-700 hover:underline" />}
                </div>
              )}
              {a?.note && <p className="text-xs text-neutral-500">سبب التعديل: {a.note}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-sm"><span className="mb-1 block text-xs text-neutral-600">{label}</span>{children}</label>;
}
