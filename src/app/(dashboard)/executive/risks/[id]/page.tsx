// صفحة الخطر: التقييم الحالي والمستهدف، إجراءات المعالجة، المراجعة الدورية وسجلها، التعديل والإغلاق
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LevelBadge, RiskFields } from "@/components/risks/RiskParts";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { canOpenRisk, canSeeRisks } from "@/lib/risk-server";
import { IMPACT_LABELS, LIKELIHOOD_LABELS, RISK_CATEGORY_LABELS, RISK_RESPONSE_LABELS, RISK_STATUS_LABELS, reviewDue, riskNumber, riskScore } from "@/lib/risks";
import { riyadhToday } from "@/lib/time";
import { addRiskAction, closeRisk, deleteRisk, reviewRisk, toggleRiskAction, updateRisk } from "../actions";

const SCALE = [1, 2, 3, 4, 5];

export default async function RiskPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const r = await db.risk.findUnique({
    where: { id },
    include: {
      owner: { select: { name: true } },
      actions: { orderBy: [{ doneAt: { sort: "asc", nulls: "first" } }, { dueAt: { sort: "asc", nulls: "last" } }], include: { assignee: { select: { name: true } } } },
      reviews: { orderBy: { createdAt: "desc" }, include: { createdBy: { select: { name: true } } } },
    },
  });
  if (!r) notFound();
  if (!(await canOpenRisk(user, r))) redirect("/");
  const exec = await canSeeRisks(user);
  const manage = exec || r.ownerId === user.id;
  const today = riyadhToday();
  const users = manage ? await db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [];
  const closed = r.status === "CLOSED";

  return (
    <div className="space-y-6">
      <PageHeader title={r.title} subtitle={`${RISK_CATEGORY_LABELS[r.category]} · ${riskNumber(r.number)}`}
        crumbs={[...(exec ? [{ label: "الإدارة التنفيذية", href: "/executive" }, { label: "سجل المخاطر", href: "/executive/risks" }] : [{ label: "خدماتي", href: "/me" }]), { label: riskNumber(r.number) }]} />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4"><p className="text-xs text-neutral-500">المستوى الحالي</p><p className="mt-1"><LevelBadge l={r.likelihood} i={r.impact} /></p><p className="mt-1 text-xs text-neutral-600">احتمال {LIKELIHOOD_LABELS[r.likelihood]} × أثر {IMPACT_LABELS[r.impact]}</p></div>
        <div className="card p-4"><p className="text-xs text-neutral-500">المستهدف بعد المعالجة</p>{r.targetLikelihood && r.targetImpact ? <><p className="mt-1"><LevelBadge l={r.targetLikelihood} i={r.targetImpact} /></p><p className="mt-1 text-xs text-neutral-600">{RISK_RESPONSE_LABELS[r.response]}</p></> : <p className="mt-1 text-sm text-neutral-500">لم يُحدَّد · {RISK_RESPONSE_LABELS[r.response]}</p>}</div>
        <div className="card p-4"><p className="text-xs text-neutral-500">الحالة والمسؤول</p><p className="mt-1 font-semibold">{RISK_STATUS_LABELS[r.status]}</p><p className="text-xs text-neutral-600">{r.owner?.name ?? "بلا مسؤول"}</p></div>
        <div className="card p-4"><p className="text-xs text-neutral-500">المراجعة القادمة</p><p className={`mt-1 font-semibold ${!closed && reviewDue(r, today) ? "text-amber-700" : ""}`}>{closed ? "—" : formatDate(r.nextReviewAt)}</p><p className="text-xs text-neutral-600">كل {r.reviewEveryDays} يوماً</p></div>
      </div>
      {(r.cause || r.description) && (
        <section className="card space-y-2 p-5 text-sm">
          {r.cause && <p><b>السبب: </b>{r.cause}</p>}
          {r.description && <p className="whitespace-pre-line text-neutral-700">{r.description}</p>}
        </section>
      )}
      {closed && <p className="card p-4 text-sm"><b>أُغلق</b> {r.closedAt ? formatDate(r.closedAt) : ""} — {r.closeNote}</p>}

      <section className="card p-0">
        <h2 className="p-4 text-base font-bold">إجراءات المعالجة</h2>
        <ul className="divide-y divide-neutral-100">
          {r.actions.map((a) => {
            const late = !a.doneAt && a.dueAt && a.dueAt < today;
            const mayTick = manage || a.assigneeId === user.id;
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                {mayTick ? (
                  <form action={toggleRiskAction}><input type="hidden" name="id" value={a.id} /><button aria-label={a.doneAt ? "إعادة فتح" : "تم"} className={`h-5 w-5 rounded border ${a.doneAt ? "border-emerald-600 bg-emerald-600 text-white" : "border-neutral-400 bg-white"} text-xs leading-none`}>{a.doneAt ? "✓" : ""}</button></form>
                ) : <span className={`h-5 w-5 rounded border ${a.doneAt ? "bg-emerald-600" : ""}`} />}
                <span className={`min-w-0 flex-1 ${a.doneAt ? "text-neutral-400 line-through" : ""}`}>{a.title}</span>
                <span className="text-xs text-neutral-600">{a.assignee?.name ?? "—"}</span>
                <span className={`text-xs ${late ? "font-semibold text-red-700" : "text-neutral-500"}`}>{a.dueAt ? formatDate(a.dueAt) : ""}{late ? " (متأخر)" : ""}</span>
              </li>
            );
          })}
          {r.actions.length === 0 && <li className="p-4 text-center text-sm text-neutral-500">لا إجراءات بعد.</li>}
        </ul>
        {manage && !closed && (
          <div className="border-t border-neutral-100 p-4">
            <ActionForm action={addRiskAction} submitLabel="إضافة إجراء" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <input type="hidden" name="riskId" value={r.id} />
              <Field label="الإجراء" wide><input name="title" required maxLength={200} placeholder="تفعيل نسخة احتياطية يومية خارج السيرفر" className="input" /></Field>
              <Field label="المكلّف"><select name="assigneeId" defaultValue="" className="input"><option value="">—</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
              <Field label="الموعد"><DateField name="dueAt" /></Field>
            </ActionForm>
          </div>
        )}
      </section>

      {manage && !closed && (
        <section className="card p-5">
          <h2 className="mb-3 text-base font-bold">تسجيل مراجعة</h2>
          <ActionForm action={reviewRisk} submitLabel="حفظ المراجعة" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input type="hidden" name="id" value={r.id} />
            <Field label="الاحتمال الآن"><select name="likelihood" defaultValue={r.likelihood} className="input">{SCALE.map((n) => <option key={n} value={n}>{n} — {LIKELIHOOD_LABELS[n]}</option>)}</select></Field>
            <Field label="الأثر الآن"><select name="impact" defaultValue={r.impact} className="input">{SCALE.map((n) => <option key={n} value={n}>{n} — {IMPACT_LABELS[n]}</option>)}</select></Field>
            <Field label="الحالة"><select name="status" defaultValue={r.status} className="input">{(["OPEN", "MITIGATING", "ACCEPTED"] as const).map((s) => <option key={s} value={s}>{RISK_STATUS_LABELS[s]}</option>)}</select></Field>
            <Field label="ما الذي تغيّر؟" wide><input name="note" required maxLength={1000} className="input" /></Field>
          </ActionForm>
        </section>
      )}

      <section className="card p-0">
        <h2 className="p-4 text-base font-bold">سجل المراجعات</h2>
        <ul className="divide-y divide-neutral-100">
          {r.reviews.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span className="w-28 text-xs text-neutral-500">{formatDate(v.createdAt)}</span>
              <LevelBadge l={v.likelihood} i={v.impact} />
              <span className="min-w-0 flex-1 text-xs text-neutral-700">{v.note}<span className="block text-neutral-500">{v.createdBy.name} · احتمال {v.likelihood} × أثر {v.impact} = {riskScore(v.likelihood, v.impact)}</span></span>
            </li>
          ))}
        </ul>
      </section>

      {exec && (
        <div className="space-y-3">
          {!closed && <Collapsible label="تعديل بيانات الخطر"><ActionForm action={updateRisk} submitLabel="حفظ" resetOnSuccess={false}><RiskFields r={r} users={users} /></ActionForm></Collapsible>}
          {closed ? (
            <ActionForm action={closeRisk} submitLabel="إعادة فتح الخطر" resetOnSuccess={false}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="op" value="reopen" /></ActionForm>
          ) : (
            <Collapsible label="إغلاق الخطر">
              <ActionForm action={closeRisk} submitLabel="إغلاق" className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="id" value={r.id} />
                <Field label="سبب الإغلاق"><input name="closeNote" required maxLength={500} placeholder="زال السبب / عولج بالكامل" className="input" /></Field>
              </ActionForm>
            </Collapsible>
          )}
          {user.isAdmin && <form action={deleteRisk}><input type="hidden" name="id" value={r.id} /><button className="text-sm text-red-700 hover:underline">حذف الخطر نهائياً</button></form>}
        </div>
      )}
      {!exec && <p className="text-xs text-neutral-500"><Link href="/me" className="link">العودة لخدماتي</Link></p>}
    </div>
  );
}
