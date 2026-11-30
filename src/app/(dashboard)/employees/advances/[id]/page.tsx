import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  cancelActiveAdvance, cancelAdvance, hrDecision, managerDecision, recordRepayment, rescheduleAdvance, toggleSkipMonth,
} from "../../advance-actions";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import { MonthField } from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import {
  ADVANCE_INCLUDE, ADVANCE_STATUS_LABELS, ADVANCE_STATUS_STYLES, MAX_INSTALLMENTS, REPAYMENT_LABELS, advanceNumber, canApproveAdvance,
  defaultStartMonth, isManagerFor, mayDecideOwn, paidOf, projectedSchedule, remainingOf,
} from "@/lib/advances";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime, formatSAR } from "@/lib/format";
import { totalWage } from "@/lib/hr";
import { currentMonthKey, monthLabel } from "@/lib/time";

export default async function AdvancePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const a = await db.salaryAdvance.findUnique({ where: { id }, include: ADVANCE_INCLUDE });
  if (!a) notFound();
  const hr = canApproveAdvance(user);
  const manager = isManagerFor(user, a);
  const own = a.employeeId === user.employeeId || a.requestedById === user.id;
  if (!hr && !manager && !own) redirect("/");

  const wageRow = hr ? await db.employee.findUnique({ where: { id: a.employeeId }, select: { basicSalary: true, housingAllowance: true, transportAllowance: true, otherAllowances: true } }) : null;
  const wage = wageRow ? totalWage(wageRow) : 0;
  const n = advanceNumber(a.number);
  const paid = paidOf(a), left = remainingOf(a);
  const month = currentMonthKey();
  const schedule = a.status === "ACTIVE" ? projectedSchedule(a, month) : [];
  const pending = a.status === "PENDING_MANAGER" || a.status === "PENDING_HR";
  const canManagerAct = a.status === "PENDING_MANAGER" && manager && mayDecideOwn(user, a.employeeId);
  const canHrAct = pending && hr && mayDecideOwn(user, a.employeeId);
  const startMonth = canHrAct ? await defaultStartMonth() : month;
  const terminated = a.employee.status === "TERMINATED";

  const info: [string, React.ReactNode][] = [
    ["الموظف", hr ? <Link href={`/employees/profiles/${a.employee.id}`} className="link">{a.employee.fullName}</Link> : a.employee.fullName],
    ["المسمى الوظيفي", a.employee.jobTitle ?? "—"],
    ["المبلغ المطلوب", formatSAR(a.requestedAmount)],
    ...(a.status === "ACTIVE" || a.status === "SETTLED" ? [
      ["المبلغ المعتمد", formatSAR(a.amount)] as [string, React.ReactNode],
      ["القسط الشهري", `${formatSAR(a.installmentAmount ?? 0)} × ${a.installments}`] as [string, React.ReactNode],
      ["أول شهر خصم", a.startMonth ? monthLabel(a.startMonth) : "—"] as [string, React.ReactNode],
    ] : [["عدد الأقساط المطلوب", String(a.installments)] as [string, React.ReactNode]]),
    ["قدّم الطلب", `${a.requestedBy.name} — ${formatDateTime(a.createdAt)}`],
    ...(a.managerDecidedBy ? [["المدير المباشر", `${a.managerDecidedBy.name} — ${formatDateTime(a.managerDecidedAt!)}`] as [string, React.ReactNode]] : []),
    ...(a.approvedBy ? [[a.status === "REJECTED" ? "قرار الموارد البشرية" : "اعتمدها", `${a.approvedBy.name} — ${formatDateTime(a.approvedAt!)}`] as [string, React.ReactNode]] : []),
  ];

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader title={`سلفة ${n}`} crumbs={[{ label: "الموظفين" }, { label: "السلف", href: hr || manager ? "/employees/advances" : "/me" }, { label: n }]}
        actions={<Badge className={ADVANCE_STATUS_STYLES[a.status]}>{ADVANCE_STATUS_LABELS[a.status]}</Badge>} />

      {terminated && left > 0 && a.status === "ACTIVE" && (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          انتهت خدمة الموظف وعليه {formatSAR(left)} من هذه السلفة — تُخصم من مستحقات نهاية الخدمة. سجّل التسوية من الأسفل بعد صرف المستحقات.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-4"><div className="text-sm text-neutral-500">المبلغ</div><div className="text-2xl font-bold tabular-nums">{formatSAR(a.amount)}</div></div>
        <div className="card p-4"><div className="text-sm text-neutral-500">المسدد</div><div className="text-2xl font-bold tabular-nums text-emerald-700">{formatSAR(paid)}</div></div>
        <div className="card p-4"><div className="text-sm text-neutral-500">المتبقي</div><div className={`text-2xl font-bold tabular-nums ${left > 0 ? "text-brand-800" : "text-emerald-700"}`}>{formatSAR(left)}</div></div>
      </div>

      <section className="card p-5">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {info.map(([k, v]) => <div key={k}><dt className="inline text-neutral-500">{k}: </dt><dd className="inline">{v}</dd></div>)}
        </dl>
        {a.reason && <p className="mt-3 text-sm whitespace-pre-line"><span className="text-neutral-500">السبب: </span>{a.reason}</p>}
        {a.exceptionNote && <p className="mt-2 text-sm text-amber-800">استثناء من الحد الأقصى: {a.exceptionNote}</p>}
        {a.rejectReason && <p className="mt-2 text-sm text-red-700">سبب الرفض: {a.rejectReason}</p>}
        {pending && own && (
          <form action={cancelAdvance} className="mt-4">
            <input type="hidden" name="id" value={a.id} />
            <button className="btn-secondary">إلغاء الطلب</button>
          </form>
        )}
      </section>

      {canManagerAct && (
        <section className="card p-5 space-y-3">
          <h2 className="font-semibold">قرارك كمدير مباشر</h2>
          <ActionForm action={managerDecision} submitLabel="إرسال القرار">
            <input type="hidden" name="id" value={a.id} />
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" name="decision" value="approve" defaultChecked className="accent-brand-600" /> موافقة وإحالة للموارد البشرية</label>
              <label className="flex items-center gap-2"><input type="radio" name="decision" value="reject" className="accent-brand-600" /> رفض</label>
            </div>
            <Field label="ملاحظة (مطلوبة عند الرفض)"><textarea name="note" rows={2} className="input" /></Field>
          </ActionForm>
        </section>
      )}

      {canHrAct && (
        <section className="card p-5 space-y-3">
          <h2 className="font-semibold">اعتماد الموارد البشرية</h2>
          {a.status === "PENDING_MANAGER" && <p className="text-sm text-amber-800">الطلب ما زال بانتظار المدير المباشر؛ اعتمادك الآن يتجاوز هذه الخطوة.</p>}
          {wage > 0 ? (
            <p className="text-sm text-neutral-600">إجمالي راتب الموظف الشهري {formatSAR(wage)} (الحد الأقصى للسلفة دون استثناء).</p>
          ) : <p className="text-sm text-amber-800">لا يوجد راتب مسجّل لهذا الموظف — أدخله من ملفه قبل الاعتماد حتى تُخصم الأقساط من المسير.</p>}
          <ActionForm action={hrDecision} submitLabel="حفظ القرار">
            <input type="hidden" name="id" value={a.id} />
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" name="decision" value="approve" defaultChecked className="accent-brand-600" /> اعتماد</label>
              <label className="flex items-center gap-2"><input type="radio" name="decision" value="reject" className="accent-brand-600" /> رفض</label>
            </div>
            <FieldGrid>
              <Field label="المبلغ المعتمد (ريال)"><input name="amount" defaultValue={Number(a.requestedAmount)} inputMode="decimal" dir="ltr" className="input" /></Field>
              <Field label="عدد الأقساط"><input name="installments" type="number" min={1} max={MAX_INSTALLMENTS} defaultValue={a.installments} className="input" /></Field>
              <div className="space-y-1"><span className="text-sm text-neutral-600">أول شهر خصم</span><MonthField name="startMonth" defaultValue={startMonth} /></div>
              <Field label="سبب الاستثناء (إن تجاوز المبلغ راتب شهر)" wide><input name="exceptionNote" maxLength={300} className="input" /></Field>
              <Field label="سبب الرفض (عند الرفض)" wide><textarea name="note" rows={2} className="input" /></Field>
            </FieldGrid>
          </ActionForm>
        </section>
      )}

      {a.status === "ACTIVE" && schedule.length > 0 && (
        <section className="card p-5 space-y-3">
          <h2 className="font-semibold">الأقساط القادمة المتوقعة</h2>
          <ul className="grid gap-2 sm:grid-cols-3 text-sm">
            {schedule.map((s) => (
              <li key={s.month} className="flex justify-between rounded-lg bg-neutral-50 px-3 py-2"><span>{monthLabel(s.month)}</span><b className="tabular-nums">{formatSAR(s.amount)}</b></li>
            ))}
          </ul>
          {a.skipMonths.filter((m) => m >= month).length > 0 && (
            <p className="text-xs text-amber-800">أشهر مؤجلة: {a.skipMonths.filter((m) => m >= month).map(monthLabel).join("، ")}</p>
          )}
        </section>
      )}

      <section className="card p-5 space-y-3">
        <h2 className="font-semibold">سجل السداد</h2>
        {a.repayments.length === 0 ? <p className="text-sm text-neutral-500">لم يُسدَّد شيء بعد.</p> : (
          <table className="w-full text-sm">
            <thead className="text-neutral-500 text-right"><tr><th className="py-2 font-medium">التاريخ</th><th className="py-2 font-medium">النوع</th><th className="py-2 font-medium">المبلغ</th><th className="py-2 font-medium">ملاحظة</th></tr></thead>
            <tbody className="divide-y divide-neutral-100">
              {a.repayments.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 tabular-nums">{r.month ? monthLabel(r.month) : formatDateTime(r.createdAt)}</td>
                  <td className="py-2">{REPAYMENT_LABELS[r.kind]}</td>
                  <td className="py-2 font-semibold tabular-nums">{formatSAR(r.amount)}</td>
                  <td className="py-2 text-neutral-600">{[r.note, r.createdBy?.name].filter(Boolean).join(" — ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {hr && a.status === "ACTIVE" && mayDecideOwn(user, a.employeeId) && (
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="card p-5 space-y-3">
            <h3 className="font-semibold">تأجيل قسط شهر</h3>
            <p className="text-xs text-neutral-500">لا يُخصم قسط في الشهر المؤجل ويمتد السداد شهراً. اختر الشهر نفسه مرة أخرى لإلغاء التأجيل.</p>
            <ActionForm action={toggleSkipMonth} submitLabel="تأجيل / إلغاء التأجيل" resetOnSuccess={false}>
              <input type="hidden" name="id" value={a.id} />
              <MonthField name="month" defaultValue={schedule[0]?.month ?? month} />
            </ActionForm>
          </div>
          <div className="card p-5 space-y-3">
            <h3 className="font-semibold">إعادة جدولة المتبقي</h3>
            <p className="text-xs text-neutral-500">يُقسَّم المتبقي ({formatSAR(left)}) على عدد أقساط جديد.</p>
            <ActionForm action={rescheduleAdvance} submitLabel="حفظ">
              <input type="hidden" name="id" value={a.id} />
              <Field label="عدد الأقساط الجديد"><input name="installments" type="number" min={1} max={MAX_INSTALLMENTS} required className="input" /></Field>
            </ActionForm>
          </div>
          <div className="card p-5 space-y-3">
            <h3 className="font-semibold">تسجيل سداد مباشر</h3>
            <ActionForm action={recordRepayment} submitLabel="تسجيل السداد" confirm="تسجيل هذا المبلغ كمسدد من السلفة؟">
              <input type="hidden" name="id" value={a.id} />
              <input type="hidden" name="kind" value="CASH" />
              <Field label="المبلغ (ريال)"><input name="amount" required inputMode="decimal" dir="ltr" className="input" /></Field>
              <Field label="ملاحظة"><input name="note" placeholder="مثال: تحويل بنكي" className="input" /></Field>
            </ActionForm>
          </div>
          <div className="card p-5 space-y-3">
            <h3 className="font-semibold">تسوية من مستحقات نهاية الخدمة</h3>
            {terminated ? (
              <ActionForm action={recordRepayment} submitLabel={`خصم المتبقي (${formatSAR(left)}) من المستحقات`} confirm="تسجيل خصم المتبقي من مستحقات نهاية الخدمة؟">
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="kind" value="SETTLEMENT" />
                <Field label="ملاحظة"><input name="note" className="input" /></Field>
              </ActionForm>
            ) : <p className="text-sm text-neutral-500">متاحة بعد تسجيل انتهاء خدمة الموظف.</p>}
            {a.repayments.length === 0 && (
              <form action={cancelActiveAdvance} className="pt-2 border-t border-neutral-100">
                <input type="hidden" name="id" value={a.id} />
                <button className="btn-secondary">إلغاء السلفة (لم تُصرف)</button>
              </form>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
