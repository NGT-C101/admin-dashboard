// تبويب «رحلة المستثمر»: مراحل الشركة من الاستحواذ حتى التشغيل، بتقدّم ومواعيد وربط بالمعاملات
import Link from "next/link";
import { ArrowDown, ArrowUp, Check, CircleDashed, Flag, Loader2, MinusCircle, Rocket, Route } from "lucide-react";
import type { JourneyStatus } from "@prisma/client";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import { deleteJourneyStage, moveJourneyStage, saveJourneyStage, startJourney } from "@/app/(dashboard)/clients/journey-actions";
import { type CurrentUser, can } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import { DEFAULT_JOURNEY, JOURNEY_STATUS_LABELS, effectiveStage, journeySummary } from "@/lib/journey";
import { dayInput } from "@/lib/pr";
import { riyadhToday } from "@/lib/time";
import { canSeeTx, visibleTxWhere } from "@/lib/transactions";

const TONE: Record<JourneyStatus, { dot: string; chip: string; icon: typeof Check }> = {
  DONE: { dot: "bg-emerald-400 text-[#0f1c2b] ring-emerald-300/40", chip: "border-emerald-400/40 bg-emerald-500/10 text-emerald-300", icon: Check },
  IN_PROGRESS: { dot: "bg-[var(--id-gold)] text-[#0f1c2b] ring-[var(--id-gold)]/40", chip: "border-[var(--id-gold)]/50 bg-[var(--id-gold)]/10 text-[var(--id-gold-hi)]", icon: Loader2 },
  PENDING: { dot: "bg-[#22364b] text-[#9fb0bd] ring-white/10", chip: "border-white/15 bg-white/5 text-[#b8c4ce]", icon: CircleDashed },
  SKIPPED: { dot: "bg-[#1a2a3a] text-[#6f818e] ring-white/5", chip: "border-white/10 bg-white/[0.03] text-[#7d8f9c]", icon: MinusCircle },
};

type TxOpt = { id: string; number: number; title: string };

function StageFields({ companyId, txs, s }: { companyId: string; txs: TxOpt[]; s?: { id: string; title: string; status: JourneyStatus; dueAt: Date | null; doneAt: Date | null; transactionId: string | null; notes: string | null } }) {
  return (
    <FieldGrid>
      <input type="hidden" name="companyId" value={companyId} />
      {s && <input type="hidden" name="id" value={s.id} />}
      <Field label="اسم المرحلة *"><input name="title" required defaultValue={s?.title} list="journey-titles" className="input" /></Field>
      <Field label="الحالة">
        <select name="status" defaultValue={s?.status ?? "PENDING"} className="input">{Object.entries(JOURNEY_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </Field>
      <Field label="الموعد المستهدف"><DateField name="dueAt" defaultValue={s?.dueAt ? dayInput(s.dueAt) : undefined} /></Field>
      <Field label="تاريخ الإنجاز (للمكتملة)"><DateField name="doneAt" defaultValue={s?.doneAt ? dayInput(s.doneAt) : undefined} /></Field>
      <Field label="المعاملة المرتبطة (تكتمل المرحلة باكتمالها)">
        <select name="transactionId" defaultValue={s?.transactionId ?? ""} className="input">
          <option value="">بدون</option>
          {txs.map((t) => <option key={t.id} value={t.id}>{txNumber(t.number)} — {t.title}</option>)}
        </select>
      </Field>
      <Field label="ملاحظات"><input name="notes" defaultValue={s?.notes ?? ""} className="input" /></Field>
    </FieldGrid>
  );
}

export default async function JourneyTab({ companyId, user }: { companyId: string; user: CurrentUser }) {
  const [co, txs] = await Promise.all([
    db.company.findUnique({
      where: { id: companyId },
      select: {
        id: true, name: true,
        journey: {
          orderBy: [{ order: "asc" }, { createdAt: "asc" }],
          include: { transaction: { select: { id: true, number: true, title: true, confidential: true, assigneeId: true, stageChangedAt: true, participants: { select: { userId: true } }, stage: { select: { name: true, kind: true } } } } },
        },
      },
    }),
    db.transaction.findMany({ where: { AND: [{ companyId }, visibleTxWhere(user)] }, orderBy: { createdAt: "desc" }, take: 80, select: { id: true, number: true, title: true } }),
  ]);
  if (!co) return null;
  const edit = can(user, "clients", "EDIT");
  const seeTx = can(user, "requests");
  const today = riyadhToday();
  const stages = co.journey.map((s) => ({ ...s, eff: effectiveStage(s) }));
  const sum = journeySummary(stages.map((s) => s.eff.status));
  const current = stages.find((s) => s.eff.status === "IN_PROGRESS") ?? stages.find((s) => s.eff.status === "PENDING");
  const late = stages.filter((s) => s.dueAt && s.dueAt < today && s.eff.status !== "DONE" && s.eff.status !== "SKIPPED").length;

  if (!stages.length) {
    return (
      <section className="nx nx-card space-y-3 border-[var(--id-gold)]/25 bg-[#0f1c2b] text-center">
        <Route size={34} className="mx-auto text-[var(--id-gold-hi)]" aria-hidden="true" />
        <h2 className="nx-h">رحلة المستثمر</h2>
        <p className="mx-auto max-w-xl text-sm text-[#b8c4ce]">تابع مراحل {co.name} من الاستحواذ على الكيان الخارجي حتى التشغيل الفعلي. تبدأ الرحلة بسبع مراحل افتراضية يمكنك تعديلها وحذفها وإضافة غيرها، وربط أي مرحلة بمعاملة لتكتمل تلقائياً باكتمالها.</p>
        <ol className="mx-auto flex max-w-3xl flex-wrap justify-center gap-2 text-xs text-[#9fb0bd]">{DEFAULT_JOURNEY.map((t, i) => <li key={t} className="rounded-full border border-white/10 px-3 py-1"><span className="nx-num">{i + 1}.</span> {t}</li>)}</ol>
        {edit
          ? <form action={startJourney}><input type="hidden" name="companyId" value={co.id} /><button className="nx-hero-btn mx-auto"><Rocket size={16} /> بدء رحلة المستثمر</button></form>
          : <p className="text-xs text-[#9fb0bd]">لم تبدأ رحلة هذه الشركة بعد.</p>}
      </section>
    );
  }

  return (
    <div className="nx space-y-4">
      <datalist id="journey-titles">{DEFAULT_JOURNEY.map((t) => <option key={t} value={t} />)}</datalist>
      <section className="nx-card space-y-5 border-[var(--id-gold)]/25 bg-[#0f1c2b]">
        <div className="flex flex-wrap items-center gap-3">
          <Route size={22} className="text-[var(--id-gold-hi)]" aria-hidden="true" />
          <div>
            <h2 className="nx-h">رحلة المستثمر</h2>
            <p className="text-xs text-[#9fb0bd]">{current ? <>المرحلة الحالية: <b className="text-[var(--id-gold-hi)]">{current.title}</b></> : "اكتملت كل المراحل"}</p>
          </div>
          <div className="ms-auto flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-1.5 text-emerald-300"><b className="nx-num">{sum.done}</b> من <b className="nx-num">{sum.total}</b> مكتملة</span>
            {late > 0 && <span className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-1.5 text-rose-300"><b className="nx-num">{late}</b> متأخرة عن موعدها</span>}
          </div>
        </div>

        <div>
          <div className="mb-1 flex justify-between text-xs text-[#9fb0bd]"><span>نسبة الإنجاز</span><b className="nx-num text-[var(--id-gold-hi)]">{sum.pct}%</b></div>
          <div className="h-2 rounded-full bg-white/10"><div className="h-2 rounded-full bg-gradient-to-l from-[var(--id-gold-hi)] to-[var(--id-gold)]" style={{ width: `${Math.max(2, sum.pct)}%` }} /></div>
        </div>

        {/* المسار الأفقي على الشاشات الكبيرة (على الجوال تكفي قائمة التفاصيل) */}
        <ol className="hidden gap-2 lg:grid" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}>
            {stages.map((s, i) => {
              const t = TONE[s.eff.status];
              const Icon = t.icon;
              return (
                <li key={s.id} className="relative flex flex-col items-center text-center">
                  {i < stages.length - 1 && <span className={`absolute start-1/2 top-5 h-0.5 w-full ${s.eff.status === "DONE" ? "bg-emerald-400/60" : "bg-white/10"}`} aria-hidden="true" />}
                  <span className={`relative z-10 grid size-10 place-items-center rounded-full ring-4 ${t.dot} ${s === current ? "outline outline-2 outline-offset-2 outline-[var(--id-gold)]" : ""}`}>
                    {s.eff.status === "PENDING" ? <span className="nx-num text-sm font-bold">{i + 1}</span> : <Icon size={18} aria-hidden="true" />}
                  </span>
                  <span className={`mt-2 text-xs font-semibold leading-snug ${s.eff.status === "SKIPPED" ? "text-[#6f818e] line-through" : "text-white"}`}>{s.title}</span>
                  <span className="mt-1 text-[11px] text-[#9fb0bd]">{s.eff.status === "DONE" && s.eff.doneAt ? formatDate(s.eff.doneAt) : s.dueAt ? `المستهدف ${formatDate(s.dueAt)}` : JOURNEY_STATUS_LABELS[s.eff.status]}</span>
                </li>
              );
            })}
        </ol>
      </section>

      <section className="nx-card space-y-2 border-[var(--id-gold)]/25 bg-[#0f1c2b]">
        <h3 className="nx-h text-base">تفاصيل المراحل</h3>
        <ol className="space-y-2">
          {stages.map((s, i) => {
            const t = TONE[s.eff.status];
            const Icon = t.icon;
            const overdue = s.dueAt && s.dueAt < today && s.eff.status !== "DONE" && s.eff.status !== "SKIPPED";
            const tx = s.transaction;
            const txVisible = tx && canSeeTx(user, tx);
            return (
              <li key={s.id} className="flex flex-wrap items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <span className={`grid size-8 shrink-0 place-items-center rounded-full ring-2 ${t.dot}`}>{s.eff.status === "PENDING" ? <span className="nx-num text-xs font-bold">{i + 1}</span> : <Icon size={15} aria-hidden="true" />}</span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-sm text-white">{s.title}</b>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] ${t.chip}`}>{JOURNEY_STATUS_LABELS[s.eff.status]}</span>
                    {s.eff.auto && <span className="text-[11px] text-[#9fb0bd]">(تلقائياً من المعاملة)</span>}
                    {overdue && <span className="rounded-full border border-rose-400/40 bg-rose-500/10 px-2 py-0.5 text-[11px] text-rose-300">متأخرة</span>}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#9fb0bd]">
                    {s.dueAt && <span><Flag size={12} className="inline text-[var(--id-gold)]" aria-hidden="true" /> المستهدف: {formatDate(s.dueAt)}</span>}
                    {s.eff.doneAt && s.eff.status === "DONE" && <span><Check size={12} className="inline text-emerald-300" aria-hidden="true" /> أُنجزت: {formatDate(s.eff.doneAt)}</span>}
                    {tx && (txVisible && seeTx
                      ? <Link href={`/requests/all/${tx.id}`} className="text-[var(--id-gold-hi)] hover:underline">معاملة <span dir="ltr">{txNumber(tx.number)}</span> — {tx.title} · {tx.stage.name}</Link>
                      : <span>معاملة <span dir="ltr">{txNumber(tx.number)}</span> · {tx.stage.name}</span>)}
                    {s.eff.txCancelled && <span className="text-rose-300">المعاملة المرتبطة أُلغيت</span>}
                  </div>
                  {s.notes && <p className="text-xs text-[#c8d3dc]">{s.notes}</p>}
                </div>
                {edit && (
                  <div className="flex w-full items-center justify-end gap-1.5 sm:w-auto">
                    <form action={moveJourneyStage}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="dir" value="up" /><button disabled={i === 0} className="rounded-lg border border-white/10 p-1.5 text-[#c8d3dc] hover:bg-white/5 disabled:opacity-30" aria-label={`نقل «${s.title}» للأعلى`}><ArrowUp size={14} /></button></form>
                    <form action={moveJourneyStage}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="dir" value="down" /><button disabled={i === stages.length - 1} className="rounded-lg border border-white/10 p-1.5 text-[#c8d3dc] hover:bg-white/5 disabled:opacity-30" aria-label={`نقل «${s.title}» للأسفل`}><ArrowDown size={14} /></button></form>
                    <details className="relative">
                      <summary className="cursor-pointer list-none rounded-lg border border-[var(--id-gold)]/40 px-2.5 py-1 text-xs text-[var(--id-gold-hi)] hover:bg-[var(--id-gold)]/10">تعديل</summary>
                      <div className="fixed inset-x-3 top-20 z-40 max-h-[80vh] overflow-y-auto rounded-xl bg-white p-4 sm:absolute sm:inset-x-auto sm:end-0 sm:top-auto sm:mt-2 sm:w-[40rem] sm:max-w-[90vw] text-neutral-900 shadow-2xl">
                        <ActionForm action={saveJourneyStage} submitLabel="حفظ" resetOnSuccess={false}><StageFields companyId={co.id} txs={txs} s={s} /></ActionForm>
                      </div>
                    </details>
                    <ConfirmForm action={deleteJourneyStage} confirm={`حذف مرحلة «${s.title}»؟`} fields={{ id: s.id }} label="حذف" className="px-1 text-xs text-rose-300 hover:underline" />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        {edit && (
          <div className="rounded-xl bg-white p-1 text-neutral-900">
            <Collapsible label="إضافة مرحلة">
              <ActionForm action={saveJourneyStage} submitLabel="إضافة"><StageFields companyId={co.id} txs={txs} /></ActionForm>
            </Collapsible>
          </div>
        )}
      </section>
    </div>
  );
}
