import Link from "next/link";
import SignatureStamp from "@/components/signature/SignatureStamp";
import { latestSignature } from "@/lib/signature";
import { notFound, redirect } from "next/navigation";
import { Printer } from "lucide-react";
import { cancelViolation, decideViolation, recordPaperReply, replyViolation } from "../../discipline-actions";
import ActionForm from "@/components/ui/ActionForm";
import SignFields from "@/components/signature/SignFields";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  CATEGORY_LABELS, MAX_DAYS_PER_VIOLATION, STEP_KINDS, VIOLATION_INCLUDE, VIOLATION_STATUS_LABELS, VIOLATION_STATUS_STYLES, canDecideViolations,
  deductionFor, isMonetary, mayDecideNow, occurrenceOf, parseSteps, penaltyRemaining, stepText, suggestedStep, violationNumber,
} from "@/lib/discipline";
import { formatDate, formatDateTime, formatSAR } from "@/lib/format";
import { totalWage } from "@/lib/hr";
import { monthLabel, riyadhToday } from "@/lib/time";

const ORDINAL = ["الأولى", "الثانية", "الثالثة", "الرابعة"];

export default async function ViolationPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const v = await db.violation.findUnique({ where: { id }, include: { ...VIOLATION_INCLUDE, deductions: { orderBy: { month: "asc" } } } });
  if (!v) notFound();
  const hr = can(user, "employees", "EDIT");
  const decider = canDecideViolations(user);
  const own = v.employeeId === user.employeeId;
  const manager = !!v.employee.manager?.userId && v.employee.manager.userId === user.id;
  if (!hr && !own && !manager && v.reportedById !== user.id) redirect("/");

  const replySig = v.reply && !v.replyPaper ? await latestSignature("VIOLATION_REPLY", v.id) : null;
  const today = riyadhToday();
  const n = violationNumber(v.number);
  const open = v.status === "PENDING_REPLY" || v.status === "REPLIED";
  const canDecideNow = decider && mayDecideNow(v, today) && (!own || user.isAdmin);
  const occurrence = open ? await occurrenceOf(v) : v.occurrence ?? 1;
  const suggested = suggestedStep(v.type.steps, occurrence);
  const wageRow = canDecideNow ? await db.employee.findUnique({ where: { id: v.employeeId }, select: { basicSalary: true, housingAllowance: true, transportAllowance: true, otherAllowances: true } }) : null;
  const wage = wageRow ? totalWage(wageRow) : 0;
  const preview = suggested && isMonetary(suggested.kind) && wage > 0 ? deductionFor(suggested, wage) : null;
  const deducted = v.deductions.reduce((s, d) => s + Number(d.amount), 0);

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader title={`مخالفة ${n}`} crumbs={[{ label: "المخالفات والجزاءات", href: hr || manager ? "/employees/discipline" : "/me" }, { label: n }]}
        actions={<div className="flex flex-wrap items-center gap-2">
          <Badge className={VIOLATION_STATUS_STYLES[v.status]}>{VIOLATION_STATUS_LABELS[v.status]}</Badge>
          {v.status === "DECIDED" && <Link href={`/employees/discipline/${v.id}/print`} className="btn-secondary !py-1.5"><Printer size={15} /> قرار الجزاء</Link>}
        </div>} />

      <section className="card p-5 space-y-3">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div><dt className="inline text-neutral-500">الموظف: </dt><dd className="inline">{hr ? <Link href={`/employees/profiles/${v.employee.id}?tab=discipline`} className="link">{v.employee.fullName}</Link> : v.employee.fullName}</dd></div>
          <div><dt className="inline text-neutral-500">المسمى: </dt><dd className="inline">{[v.employee.jobTitle, v.employee.orgDepartment].filter(Boolean).join(" — ")}</dd></div>
          <div className="sm:col-span-2"><dt className="inline text-neutral-500">المخالفة: </dt><dd className="inline font-semibold">{v.type.name}</dd> <span className="text-xs text-neutral-500">({CATEGORY_LABELS[v.type.category]})</span></div>
          <div><dt className="inline text-neutral-500">تاريخ الوقوع: </dt><dd className="inline">{formatDate(v.occurredAt)}</dd></div>
          <div><dt className="inline text-neutral-500">تاريخ الاكتشاف: </dt><dd className="inline">{formatDate(v.discoveredAt)}</dd></div>
          <div><dt className="inline text-neutral-500">سجّلها: </dt><dd className="inline">{v.reportedBy.name} — {formatDateTime(v.createdAt)}</dd></div>
          <div><dt className="inline text-neutral-500">مهلة الرد حتى: </dt><dd className="inline">{formatDate(v.replyDeadline)}</dd></div>
        </dl>
        <p className="whitespace-pre-line rounded-xl bg-neutral-50 p-3 text-sm">{v.description}</p>
      </section>

      <section className="card p-5 space-y-3">
        <h2 className="font-semibold">إفادة الموظف</h2>
        {v.reply ? (
          <div className="space-y-1">
            <p className="whitespace-pre-line rounded-xl bg-sky-50 p-3 text-sm">{v.reply}</p>
            <p className="text-xs text-neutral-500">{v.replyPaper ? "إفادة ورقية سجّلتها الموارد البشرية" : "من المنصة"} — {formatDateTime(v.repliedAt!)}</p>
            {replySig && <SignatureStamp sig={replySig} label="توقيع الموظف على الإفادة" />}
          </div>
        ) : v.status === "PENDING_REPLY" ? (
          own ? (
            <ActionForm action={replyViolation} submitLabel="إرسال إفادتي">
              <input type="hidden" name="id" value={v.id} />
              <p className="text-sm text-neutral-600">من حقك توضيح ما حدث قبل اتخاذ أي قرار. اكتب إفادتك قبل {formatDate(v.replyDeadline)}.</p>
              <Field label="إفادتي"><textarea name="reply" required rows={4} maxLength={4000} className="input" /></Field>
              <SignFields />
            </ActionForm>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-neutral-600">{v.replyDeadline < today ? "انتهت مهلة الرد دون إفادة من الموظف." : `بانتظار إفادة الموظف حتى ${formatDate(v.replyDeadline)}.`}</p>
              {hr && (
                <Collapsible label="تسجيل إفادة ورقية (للموظف بلا حساب أو المكتوبة)">
                  <ActionForm action={recordPaperReply} submitLabel="تسجيل الإفادة">
                    <input type="hidden" name="id" value={v.id} />
                    <Field label="ملخص إفادة الموظف"><textarea name="reply" required rows={3} className="input" /></Field>
                  </ActionForm>
                </Collapsible>
              )}
            </div>
          )
        ) : <p className="text-sm text-neutral-500">لم يقدّم الموظف إفادة.</p>}
      </section>

      {open && decider && (
        <section className="card p-5 space-y-4">
          <h2 className="font-semibold">قرار الموارد البشرية</h2>
          <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            هذه المرة <b>{ORDINAL[occurrence - 1]}</b> لهذه المخالفة خلال 180 يوماً — الجزاء في اللائحة: <b>{suggested ? stepText(suggested) : "—"}</b>
            {preview && <> (≈ {formatSAR(preview.amount)}{preview.capped ? `، بعد التخفيض إلى الحد الأقصى أجر ${MAX_DAYS_PER_VIOLATION} أيام` : ""})</>}
            <div className="text-xs mt-1">التسلسل: {parseSteps(v.type.steps).map((s, i) => `${ORDINAL[i]}: ${stepText(s)}`).join(" · ")}</div>
          </div>
          {canDecideNow ? (
            <ActionForm action={decideViolation} submitLabel="إصدار القرار">
              <input type="hidden" name="id" value={v.id} />
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2"><input type="radio" name="decision" value="penalty" defaultChecked className="accent-rose-600" /> توقيع جزاء</label>
                <label className="flex items-center gap-2"><input type="radio" name="decision" value="dismiss" className="accent-emerald-600" /> حفظ المخالفة دون جزاء</label>
              </div>
              <FieldGrid>
                <Field label="الجزاء">
                  <select name="kind" defaultValue={suggested?.kind ?? "WARNING"} className="input">
                    {STEP_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </Field>
                <Field label="القيمة (النسبة % أو عدد الأيام)"><input name="value" defaultValue={suggested?.value ?? ""} inputMode="decimal" dir="ltr" className="input" /></Field>
                <Field label="ملاحظة / أسباب القرار (مطلوبة عند الحفظ دون جزاء)" wide><textarea name="note" rows={2} className="input" /></Field>
              </FieldGrid>
              <p className="text-xs text-neutral-500">يمكنك اختيار جزاء أخف من اللائحة. الحسم يُخصم تلقائياً من مسير الشهر القادم بحد أقصى أجر 5 أيام في الشهر، والفصل يُنفَّذ من ملف الموظف بعد القرار.</p>
            </ActionForm>
          ) : (
            <p className="text-sm text-neutral-600">{own && !user.isAdmin ? "لا يمكنك البت في مخالفة عليك." : "يصدر القرار بعد رد الموظف أو انتهاء مهلة الرد."}</p>
          )}
        </section>
      )}

      {(v.status === "DECIDED" || v.status === "DISMISSED" || v.status === "CANCELLED") && (
        <section className="card p-5 space-y-3">
          <h2 className="font-semibold">القرار</h2>
          {v.status === "DECIDED" ? (
            <>
              <p className="text-lg font-bold text-red-700">{v.penaltyText}</p>
              <p className="text-sm text-neutral-600">المرة {ORDINAL[(v.occurrence ?? 1) - 1]} خلال 180 يوماً</p>
              {v.deductionAmount && (
                <div className="grid gap-3 sm:grid-cols-3 text-sm">
                  <div className="rounded-xl bg-neutral-50 p-3"><div className="text-xs text-neutral-500">مبلغ الحسم</div><b className="tabular-nums">{formatSAR(v.deductionAmount)}</b></div>
                  <div className="rounded-xl bg-neutral-50 p-3"><div className="text-xs text-neutral-500">خُصم</div><b className="tabular-nums text-emerald-700">{formatSAR(deducted)}</b></div>
                  <div className="rounded-xl bg-neutral-50 p-3"><div className="text-xs text-neutral-500">المتبقي (يبدأ من {v.deductFrom ? monthLabel(v.deductFrom) : "—"})</div><b className="tabular-nums">{formatSAR(penaltyRemaining(v))}</b></div>
                </div>
              )}
              {(v.penaltyKind === "DISMISS" || v.penaltyKind === "DISMISS_EOS") && hr && (
                <p className="text-sm text-amber-800">لتنفيذ الفصل سجّل انتهاء الخدمة من <Link href={`/employees/profiles/${v.employeeId}?tab=job`} className="link">ملف الموظف</Link>.</p>
              )}
            </>
          ) : <p className="font-semibold">{VIOLATION_STATUS_LABELS[v.status]}</p>}
          {v.decisionNote && <p className="whitespace-pre-line text-sm"><span className="text-neutral-500">ملاحظة: </span>{v.decisionNote}</p>}
          {v.decidedBy && <p className="text-xs text-neutral-500">{v.decidedBy.name} — {formatDateTime(v.decidedAt!)}</p>}
        </section>
      )}

      {decider && v.status !== "CANCELLED" && v.deductions.length === 0 && (
        <Collapsible label="إلغاء المخالفة">
          <ActionForm action={cancelViolation} submitLabel="إلغاء المخالفة" confirm="إلغاء هذه المخالفة نهائياً؟">
            <input type="hidden" name="id" value={v.id} />
            <Field label="سبب الإلغاء"><textarea name="note" required rows={2} className="input" /></Field>
          </ActionForm>
        </Collapsible>
      )}
    </div>
  );
}
