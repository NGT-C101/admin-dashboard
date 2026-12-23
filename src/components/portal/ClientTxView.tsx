// عرض المعاملة للعميل (المرحلة، الموافقات، رفع المستندات، التسليم، المستجدات)
// يُستخدم في «تابع معاملتك» (برمز المعاملة) وفي بوابة العميل (برمز البوابة + رقم المعاملة)
import type { DocType, Prisma } from "@prisma/client";
import { CheckCircle2, CircleDot, FileSignature, Flag, Hourglass, MessageSquareText, PackageCheck, Route, XCircle } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import { validDocTypesByCompany } from "@/lib/client-service";
import { db } from "@/lib/db";
import { DOC_TYPE_LABELS, docTypesFor } from "@/lib/documents";
import { txNumber } from "@/lib/format";
import { type Lang, portalDict } from "@/lib/portal-i18n";
import { durationStats, expectedFinish, statsFor } from "@/lib/tx-insights";
import { clientDecideApproval, clientUpload } from "@/app/track/actions";

// حقول تعريف الطلب في النماذج: { token } لرابط المتابعة، أو { portal, txId } للبوابة
export type TxKeys = Record<string, string>;
function Hidden({ keys }: { keys: TxKeys }) {
  return <>{Object.entries(keys).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}</>;
}

export async function loadClientTx(where: Prisma.TransactionWhereInput) {
  return db.transaction.findFirst({
    where,
    select: {
      id: true, number: true, title: true, createdAt: true, dueDate: true, pausedDays: true, serviceTypeId: true, govEntityId: true,
      company: { select: { id: true, name: true } }, govEntity: { select: { name: true } },
      serviceType: { select: { requiredDocs: true } }, waitingSince: true, waitingReason: true,
      stage: { select: { id: true, name: true, kind: true, order: true, readyForDelivery: true } },
      events: { where: { external: true, note: { not: null } }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, note: true, createdAt: true } },
      approvals: { where: { status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, title: true, details: true, amount: true, status: true, clientName: true, decidedAt: true } },
      deliveries: { orderBy: { deliveredAt: "desc" }, select: { id: true, deliveredAt: true, recipientName: true, items: true } },
      steps: { select: { doneAt: true } },
    },
  });
}
type ClientTx = NonNullable<Awaited<ReturnType<typeof loadClientTx>>>;

// المستندات المطلوبة للخدمة غير المتوفرة (أو المنتهية) لدى الشركة
export async function missingDocs(tx: { company: { id: string }; serviceType: { requiredDocs: DocType[] } | null }): Promise<DocType[]> {
  if (!tx.serviceType?.requiredDocs.length) return [];
  const have = new Set<DocType>((await validDocTypesByCompany([tx.company.id]))[tx.company.id] ?? []);
  return tx.serviceType.requiredDocs.filter((d) => !have.has(d));
}

export default async function ClientTxView({ tx, keys, lang = "ar" }: { tx: ClientTx; keys: TxKeys; lang?: Lang }) {
  const { t: T, f } = portalDict(lang);
  const t = T.tx;
  const docLabel = (d: DocType) => (T.docs ?? DOC_TYPE_LABELS)[d];
  const stages = await db.stage.findMany({ where: { active: true, kind: "OPEN" }, orderBy: { order: "asc" }, select: { id: true, name: true, order: true } });
  const done = tx.stage.kind === "DONE", cancelled = tx.stage.kind === "CANCELLED";
  const idx = stages.findIndex((s) => s.id === tx.stage.id);
  const steps = [...stages.map((s) => s.name), t.doneStep];
  const current = done ? steps.length - 1 : idx;
  // بلا موعد مستهدف: تقدير من المعاملات المماثلة المنجزة (لا يُعرض إن كان التقدير قد مضى)
  const est = !tx.dueDate && !done && !cancelled ? expectedFinish(tx, statsFor(await durationStats(db, [tx.serviceTypeId]), tx)) : null;
  const late = tx.dueDate && !done && !cancelled && !tx.waitingSince && tx.dueDate < new Date();
  const missing = await missingDocs(tx);
  const types = docTypesFor("company");
  // تواريخ دخول المراحل (من سجل تغيير المرحلة)
  const moves = await db.transactionEvent.findMany({ where: { transactionId: tx.id, stageId: { not: null } }, orderBy: { createdAt: "asc" }, select: { id: true, createdAt: true, stage: { select: { id: true, name: true, kind: true } } } });
  const enteredAt = new Map<string, Date>();
  for (const m of moves) if (m.stage) enteredAt.set(m.stage.id, m.createdAt);
  if (stages[0] && !enteredAt.has(stages[0].id)) enteredAt.set(stages[0].id, tx.createdAt);

  // الحالة الواضحة: بانتظاركم / نعمل عليها / جاهزة / مكتملة
  const pendingApproval = tx.approvals.some((a) => a.status === "PENDING");
  const status = cancelled ? "cancelled" : done ? "done" : tx.stage.readyForDelivery ? "ready" : tx.waitingSince || pendingApproval || missing.length ? "waiting" : "working";
  const banner = {
    cancelled: { cls: "bg-rose-50 text-rose-800", Icon: XCircle, label: t.cancelled, sub: "" },
    done: { cls: "bg-emerald-50 text-emerald-800", Icon: CheckCircle2, label: t.stDone, sub: "" },
    ready: { cls: "bg-emerald-50 text-emerald-800", Icon: PackageCheck, label: t.stReady, sub: t.stReadySub },
    waiting: { cls: "bg-sky-50 text-sky-900", Icon: Hourglass, label: t.stWaiting, sub: t.stWaitingSub },
    working: { cls: "bg-amber-50 text-amber-900", Icon: Route, label: t.stWorking, sub: t.stWorkingSub },
  }[status];
  // نسبة الإنجاز: من خطوات العمل إن وُجدت، وإلا من موقع المرحلة
  const stepsDone = tx.steps.filter((x) => x.doneAt).length;
  const pct = done ? 100 : cancelled ? 0 : tx.steps.length
    ? Math.min(95, Math.round((stepsDone / tx.steps.length) * 100))
    : Math.min(95, Math.round((Math.max(0, current) / Math.max(1, steps.length - 1)) * 100));

  // سجل زمني موحّد: البدء، تغيّر المراحل، مستجدات الفريق، قرارات الموافقة، التسليم
  type Ev = { key: string; at: Date; text: string; sub?: string | null; kind: "start" | "stage" | "note" | "ok" | "no" | "delivery" };
  const timeline: Ev[] = ([
    { key: "start", at: tx.createdAt, text: t.evStart, kind: "start" as const },
    ...moves.filter((m) => m.stage && m.stage.kind !== "CANCELLED").map((m) => ({ key: `s${m.id}`, at: m.createdAt, text: t.evStage(m.stage!.kind === "DONE" ? t.done : m.stage!.name), kind: "stage" as const })),
    ...tx.events.map((e) => ({ key: `n${e.id}`, at: e.createdAt, text: e.note ?? "", kind: "note" as const })),
    ...tx.approvals.filter((a) => a.decidedAt && a.status !== "PENDING").map((a) => ({ key: `a${a.id}`, at: a.decidedAt!, text: a.status === "APPROVED" ? t.evApproved(a.title) : t.evRejected(a.title), kind: a.status === "APPROVED" ? "ok" as const : "no" as const })),
    ...tx.deliveries.map((d) => ({ key: `d${d.id}`, at: d.deliveredAt, text: t.delivered(d.recipientName, f.dateTime(d.deliveredAt)), sub: d.items, kind: "delivery" as const })),
  ] satisfies Ev[]).sort((a, b) => b.at.getTime() - a.at.getTime());
  const evIcon = { start: Flag, stage: Route, note: MessageSquareText, ok: CheckCircle2, no: XCircle, delivery: PackageCheck };

  return (
    <div className="space-y-6 p-5 sm:p-6">
      <div>
        <p className="text-xs text-neutral-500"><bdi dir="ltr">{txNumber(tx.number)}</bdi> · {tx.company.name}</p>
        <h1 className="text-xl font-bold">{tx.title}</h1>
        <p className="mt-1 text-xs text-neutral-500">
          {t.startedOn} {f.date(tx.createdAt)}{tx.govEntity && ` · ${tx.govEntity.name}`}
          {tx.dueDate && !done && !cancelled && <> · {t.expected} {f.date(tx.dueDate)}</>}
          {est && est.date >= new Date() && <> · {t.estimate} {f.date(est.date)}</>}
        </p>
      </div>

      <div role="status" className={`space-y-3 rounded-2xl p-4 ${banner.cls}`}>
        <div className="flex items-center gap-3">
          <banner.Icon size={28} className="shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-xs">{t.current}</div>
            <div className="text-lg font-bold">{banner.label}{!done && !cancelled && <span className="text-sm font-semibold opacity-80"> · {tx.stage.name}</span>}</div>
            {banner.sub && <p className="text-xs">{banner.sub}</p>}
            {late && <p className="mt-1 text-xs">{t.lateNote}</p>}
          </div>
        </div>
        {!cancelled && (
          <div>
            <div className="mb-1 flex items-center justify-between text-xs"><span>{t.progress}</span><b className="tabular-nums">{pct}%</b></div>
            <div className="h-2 overflow-hidden rounded-full bg-white/70" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t.progress}>
              <div className="pt-fill h-full rounded-full bg-current" style={{ width: `${pct}%` }} />
            </div>
            {tx.steps.length > 0 && !done && <p className="mt-1 text-[11px]">{t.stepsDone(stepsDone, tx.steps.length)}</p>}
          </div>
        )}
      </div>

      {/* متى تنتهي؟ الموعد المتوقع + الأيام المتبقية + المراحل الباقية */}
      {!done && !cancelled && (() => {
        const target = tx.dueDate ?? (est && est.date >= new Date() ? est.date : null);
        const left = Math.max(0, stages.length - 1 - Math.max(0, idx));
        const days = target ? Math.ceil((target.getTime() - Date.now()) / 86400000) : null;
        return (
          <section className="pt-when" aria-label={t.whenTitle}>
            <h2 className="text-sm font-bold">{t.whenTitle}</h2>
            <div className="mt-2 flex flex-wrap items-end gap-x-6 gap-y-2">
              {target && <div><div className="pt-when-big">{tx.waitingSince ? "—" : t.whenDays(days ?? 0)}</div><div className="text-xs text-neutral-500">{tx.dueDate ? t.expected : t.estimate}: {f.date(target)}</div></div>}
              <div><div className="pt-when-mid">{t.whenLeft(left)}</div><div className="text-xs text-neutral-500">{tx.stage.name}</div></div>
            </div>
            {tx.waitingSince ? <p className="mt-2 text-xs font-semibold text-amber-800">{t.whenPaused}</p> : target && <p className="mt-2 text-[11px] text-neutral-500">{t.whenNote}</p>}
          </section>
        );
      })()}

      {!cancelled && (
        <ol className="pt-steps space-y-2" style={{ ["--n" as string]: Math.max(0, Math.min(current, steps.length - 1)), ["--total" as string]: Math.max(1, steps.length - 1) }}>
          {steps.map((s, i) => {
            const st = i < current ? "done" : i === current ? "now" : "next";
            return (
              <li key={s + i} className={`pt-step is-${st} flex items-center gap-3 text-sm ${st === "next" ? "text-neutral-400" : ""}`} style={{ ["--i" as string]: i }} aria-current={st === "now" ? "step" : undefined}>
                {st === "done" ? <CheckCircle2 size={20} className="shrink-0 text-emerald-600" /> : st === "now" ? <CircleDot size={20} className="shrink-0 text-amber-600" /> : <span className="size-5 shrink-0 rounded-full border-2 border-neutral-300" />}
                <span className={st === "now" ? "font-bold" : ""}>{s}</span>
                {st !== "next" && stages[i] && enteredAt.get(stages[i].id) && <span className="text-[11px] text-neutral-500">{t.enteredOn} {f.date(enteredAt.get(stages[i].id)!)}</span>}
              </li>
            );
          })}
        </ol>
      )}

      {tx.approvals.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 font-semibold"><FileSignature size={18} /> {t.approvals}</h2>
          {tx.approvals.map((a) => a.status === "PENDING" && !done && !cancelled ? (
            <div key={a.id} className="space-y-3 rounded-2xl border-2 border-amber-300 bg-amber-50/60 p-4">
              <div>
                <p className="font-bold">{a.title}</p>
                {a.amount != null && <p className="mt-1 text-lg font-extrabold text-[#0d1a3d]">{f.sar(a.amount)}</p>}
                {a.details && <p className="mt-1 whitespace-pre-line text-sm text-neutral-700">{a.details}</p>}
              </div>
              <ActionForm action={clientDecideApproval} pendingLabel={T.sending} submitLabel={t.decide} className="space-y-2">
                <Hidden keys={keys} />
                <input type="hidden" name="approvalId" value={a.id} />
                <div className="flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-1.5"><input type="radio" name="decision" value="approve" defaultChecked className="size-4 accent-emerald-600" /> {t.agree}</label>
                  <label className="flex items-center gap-1.5"><input type="radio" name="decision" value="reject" className="size-4 accent-rose-600" /> {t.disagree}</label>
                </div>
                <input name="clientName" required minLength={3} maxLength={100} placeholder={t.deciderName} className="w-full rounded-xl border border-neutral-300 bg-white p-2.5 text-sm" aria-label={t.deciderName} />
                <textarea name="clientNote" rows={2} maxLength={500} placeholder={t.decisionNote} className="w-full rounded-xl border border-neutral-300 bg-white p-2.5 text-sm" aria-label={t.decisionNote} />
                <label className="flex items-start gap-2 text-xs text-neutral-700">
                  <input type="checkbox" name="agree" className="mt-0.5 size-4 accent-emerald-600" />
                  {t.consent}
                </label>
              </ActionForm>
            </div>
          ) : (
            <div key={a.id} className={`flex items-start gap-2 rounded-xl p-3 text-sm ${a.status === "APPROVED" ? "bg-emerald-50 text-emerald-900" : a.status === "REJECTED" ? "bg-rose-50 text-rose-900" : "bg-neutral-50 text-neutral-600"}`}>
              {a.status === "APPROVED" ? <CheckCircle2 size={18} className="mt-0.5 shrink-0" /> : a.status === "REJECTED" ? <XCircle size={18} className="mt-0.5 shrink-0" /> : <CircleDot size={18} className="mt-0.5 shrink-0" />}
              <div>
                <b>{a.title}</b>{a.amount != null && ` — ${f.sar(a.amount)}`}
                <p className="text-xs">{a.status === "APPROVED" ? t.approved : a.status === "REJECTED" ? t.rejected : t.pending}{a.clientName && ` ${a.clientName}`}{a.decidedAt && ` ${t.on} ${f.dateTime(a.decidedAt)}`}</p>
              </div>
            </div>
          ))}
        </section>
      )}

      {!done && !cancelled && (
        <section className="space-y-3 rounded-2xl border border-neutral-200 p-4">
          <h2 className="font-semibold">{t.sendDoc}</h2>
          {tx.waitingSince && <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900">{t.waitingFor}{tx.waitingReason && `: ${tx.waitingReason}`}.</p>}
          {missing.length > 0 && (
            <p className="text-sm">{t.missing} <b>{missing.map(docLabel).join(lang === "en" ? ", " : "، ")}</b></p>
          )}
          <ActionForm action={clientUpload} pendingLabel={T.sending} submitLabel={t.sendDocBtn} className="space-y-2">
            <Hidden keys={keys} />
            <select name="docType" defaultValue={missing[0] ?? "OTHER"} className="w-full rounded-xl border border-neutral-300 bg-white p-2.5 text-sm" aria-label={t.docType}>
              {types.map((d) => <option key={d} value={d}>{docLabel(d)}</option>)}
            </select>
            <input type="file" name="file" required accept="application/pdf,image/jpeg,image/png,image/webp" className="block w-full text-sm file:me-3 file:rounded-lg file:border-0 file:bg-[#0d1a3d] file:px-3 file:py-2 file:text-white" aria-label={t.file} />
            <input name="note" maxLength={300} placeholder={t.note} className="w-full rounded-xl border border-neutral-300 bg-white p-2.5 text-sm" aria-label={t.note} />
            <p className="text-[11px] text-neutral-500">{t.fileHint}</p>
          </ActionForm>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="font-semibold">{t.timeline}</h2>
        {timeline.length <= 1 && <p className="text-sm text-neutral-500">{t.noNews}</p>}
        <ol className="relative space-y-3 ps-7">
          <span className="absolute inset-y-2 start-[9px] w-0.5 rounded bg-neutral-200" aria-hidden="true" />
          {timeline.map((e) => {
            const I = evIcon[e.kind];
            return (
              <li key={e.key} className="relative">
                <span className={`absolute -start-7 top-2.5 grid size-5 place-items-center rounded-full bg-white ${e.kind === "no" ? "text-rose-600" : e.kind === "ok" || e.kind === "delivery" ? "text-emerald-600" : e.kind === "note" ? "text-[#0d1a3d]" : "text-amber-600"}`} aria-hidden="true"><I size={16} /></span>
                <div className={`rounded-xl p-3 text-sm ${e.kind === "note" ? "border border-neutral-200" : "bg-neutral-50"}`}>
                  <div className="text-[11px] text-neutral-500">{f.dateTime(e.at)}</div>
                  <p className="whitespace-pre-line">{e.text}</p>
                  {e.sub && <p className="mt-1 whitespace-pre-line text-xs text-neutral-600">{e.sub}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
