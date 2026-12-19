// بوابة العميل: الفواتير والمستحقات والأقساط والرسوم الحكومية، وإرسال إثبات التحويل
import Link from "next/link";
import { CheckCircle2, Clock, CreditCard, FileText, Inbox, XCircle } from "lucide-react";
import { portalClient, portalTxWhere } from "@/lib/client-portal";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { txNumber } from "@/lib/format";
import { portalT } from "@/lib/portal-i18n";
import { formatIban } from "@/lib/hr";
import { allocate, planStatus } from "@/lib/installments";
import { KIND_LABELS, balanceOf, invoiceNumber, num } from "@/lib/invoices";
import { proofNumber } from "@/lib/portal";
import { DAY_MS, dateKey, riyadhToday } from "@/lib/time";
import { submitProof } from "@/app/account/actions";
import { portalPayOnline } from "@/app/portal/pay-actions";
import { onlinePayEnabled } from "@/lib/online-pay";

export async function generateMetadata() { return { title: (await portalT()).t.titles.invoices }; }

const PROOF_STATE = {
  PENDING: { cls: "bg-amber-50 text-amber-800", Icon: Clock },
  ACCEPTED: { cls: "bg-emerald-50 text-emerald-700", Icon: CheckCircle2 },
  REJECTED: { cls: "bg-rose-50 text-rose-700", Icon: XCircle },
} as const;

export default async function PortalInvoices({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ pay?: string }> }) {
  const { token } = await params;
  const payErr = (await searchParams).pay === "err";
  const canPay = onlinePayEnabled();
  const client = await portalClient(token);
  if (!client) return null;
  const { t: T, f } = await portalT();
  const t = T.inv;
  const formatDate = f.date, formatSAR = f.sar;

  const today = riyadhToday();
  const yearAgo = new Date(today.getTime() - 365 * DAY_MS);
  const [invoices, fees, proofs, profile] = await Promise.all([
    db.invoice.findMany({
      where: { clientId: client.id, status: "ISSUED", OR: [{ kind: "INVOICE" }, { issueDate: { gte: yearAgo } }] },
      select: {
        id: true, kind: true, number: true, issueDate: true, dueDate: true, total: true, paid: true, credited: true, debited: true, zatcaStatus: true,
        company: { select: { name: true } }, installments: { select: { id: true, seq: true, dueOn: true, amount: true } },
      },
      orderBy: [{ issueDate: "desc" }, { number: "desc" }],
    }),
    db.txPayment.findMany({
      where: { payer: "OFFICE", reimbursedAt: null, transaction: portalTxWhere(client.id) },
      select: { id: true, amount: true, paidAt: true, sadadNo: true, transaction: { select: { number: true, title: true } } }, orderBy: { paidAt: "asc" },
    }),
    db.paymentProof.findMany({ where: { clientId: client.id }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, number: true, amount: true, paidOn: true, status: true, rejectReason: true, createdAt: true, invoiceId: true } }),
    getCompanyProfile(),
  ]);
  const downloadable = (i: (typeof invoices)[number]) => i.zatcaStatus === null || i.zatcaStatus === "CLEARED";
  const open = invoices.filter((i) => i.kind === "INVOICE" && balanceOf(i) > 0.004).map((i) => {
    const plan = i.installments.length ? planStatus(allocate(i.installments, i.paid, today)) : null;
    const overdue = plan ? Math.min(plan.overdue, balanceOf(i)) : i.dueDate && i.dueDate < today ? balanceOf(i) : 0;
    return { ...i, bal: balanceOf(i), plan, overdue };
  }).reverse();
  const history = invoices.filter((i) => !(i.kind === "INVOICE" && balanceOf(i) > 0.004) && i.issueDate && i.issueDate >= yearAgo);
  const feeTotal = fees.reduce((s, f) => s + num(f.amount), 0);
  const due = open.reduce((s, i) => s + i.bal, 0) + feeTotal;
  const overdue = open.reduce((s, i) => s + i.overdue, 0);
  // إثباتات التحويل المرسلة ولم تُراجَع بعد: بجانب فاتورتها، وما لم يُحدَّد له فاتورة في ملاحظة عامة
  const pendingProofs = proofs.filter((p) => p.status === "PENDING");
  const proofOn = (id: string) => pendingProofs.filter((p) => p.invoiceId === id).reduce((s, p) => s + num(p.amount), 0);
  const openIds = new Set(open.map((i) => i.id));
  const proofGeneral = pendingProofs.filter((p) => !p.invoiceId || !openIds.has(p.invoiceId)).reduce((s, p) => s + num(p.amount), 0);

  return (
    <div className="space-y-6 p-5 sm:p-6">
      <div>
        <h1 className="text-xl font-bold">{t.title}</h1>
        <p className="text-xs text-neutral-500">{t.asOf} {formatDate(today)}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl bg-[#0d1a3d] p-4 text-white"><div className="text-xs text-white/80">{t.totalDue}</div><div className="mt-1 text-2xl font-bold">{formatSAR(due)}</div></div>
        <div className={`rounded-2xl p-4 ${overdue > 0 ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}>
          <div className="text-xs">{t.overdue}</div><div className="mt-1 text-2xl font-bold">{overdue > 0 ? formatSAR(overdue) : t.none}</div>
        </div>
      </div>

      {payErr && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{t.payErr}</p>}

      {open.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-bold">{t.open}</h2>
          {proofGeneral > 0 && <p className="flex items-center gap-2 rounded-xl bg-sky-50 p-2.5 text-xs font-medium text-sky-900 ring-1 ring-sky-200"><Inbox size={14} className="shrink-0" aria-hidden /> {t.proofGeneral(formatSAR(proofGeneral))}</p>}
          {canPay && <p className="flex items-start gap-2 text-xs text-neutral-600"><CreditCard size={14} className="mt-0.5 shrink-0" aria-hidden /> {t.payNote}</p>}
          {open.map((i) => (
            <div key={i.id} className="rounded-xl border border-neutral-200 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><b dir="ltr">{invoiceNumber(i.kind, i.number)}</b> <span className="text-neutral-500">— {i.company.name} — {formatDate(i.issueDate)}</span></div>
                <b>{formatSAR(i.bal)}</b>
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
                <span>
                  {t.total} {formatSAR(i.total)}
                  {i.plan
                    ? <>{i.plan.overdue > 0 && <b className="text-rose-700"> · {t.lateInst} {formatSAR(i.plan.overdue)}</b>}{i.plan.next && <> · {t.nextInst(formatSAR(i.plan.next.remaining), formatDate(i.plan.next.dueOn))}</>}</>
                    : i.dueDate && <> · {i.dueDate < today ? <b className="text-rose-700">{t.wasDue} {formatDate(i.dueDate)}</b> : <>{t.dueOn} {formatDate(i.dueDate)}</>}</>}
                </span>
                {downloadable(i) && <Link href={`/account/${token}/invoice/${i.id}`} className="flex items-center gap-1 font-semibold text-[#0d1a3d] hover:underline"><FileText size={14} /> {t.view}</Link>}
              </div>
              {proofOn(i.id) > 0 && <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-sky-50 px-2 py-1 text-xs font-medium text-sky-900 ring-1 ring-sky-200"><Inbox size={13} aria-hidden /> {t.proofOnInv(formatSAR(proofOn(i.id)))}</p>}
              {canPay && (
                <form action={portalPayOnline} className="mt-2 flex justify-end">
                  <input type="hidden" name="portal" value={token} />
                  <input type="hidden" name="invoiceId" value={i.id} />
                  <button className="flex items-center gap-1.5 rounded-lg bg-[#0d1a3d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1a2b5c]"><CreditCard size={14} aria-hidden /> {t.payNow} {formatSAR(i.bal)}</button>
                </form>
              )}
            </div>
          ))}
        </section>
      )}

      {fees.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-bold">{t.fees} <span className="text-xs font-normal text-neutral-500">{t.feesNote}</span></h2>
          <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 text-sm">
            {fees.map((fe) => (
              <div key={fe.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span><bdi dir="ltr">{txNumber(fe.transaction.number)}</bdi> {fe.transaction.title}<span className="text-xs text-neutral-500"> — {formatDate(fe.paidAt)}{fe.sadadNo ? ` — ${t.sadad} ${fe.sadadNo}` : ""}</span></span>
                <b>{formatSAR(fe.amount)}</b>
              </div>
            ))}
          </div>
        </section>
      )}

      {due <= 0 && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{t.allPaid}</p>}

      {profile.iban && due > 0 && (
        <section className="rounded-2xl bg-neutral-50 p-4 text-sm leading-relaxed">
          <b>{t.bank}</b>
          <p>{profile.legalName}{profile.bankName ? ` — ${profile.bankName}` : ""}</p>
          <p dir="ltr" className="text-start font-mono text-base">{formatIban(profile.iban)}</p>
          <p className="text-xs text-neutral-500">{t.bankNote}</p>
        </section>
      )}

      <section className="space-y-3 rounded-2xl border border-[#0d1a3d]/20 p-4">
        <h2 className="font-bold">{t.proof}</h2>
        <ActionForm action={submitProof} pendingLabel={T.sending} submitLabel={t.proofBtn}>
          <input type="hidden" name="token" value={token} />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm"><span className="mb-1 block">{t.amount}</span><input name="amount" required inputMode="decimal" dir="ltr" defaultValue={due > 0 ? due.toFixed(2) : ""} className="input" /></label>
            <label className="block text-sm"><span className="mb-1 block">{t.paidOn}</span><DateField lang={T.lang} name="paidOn" defaultValue={dateKey(today)} required /></label>
            {open.length > 0 && (
              <label className="block text-sm sm:col-span-2"><span className="mb-1 block">{t.forInv}</span>
                <select name="invoiceId" className="input" defaultValue="">
                  <option value="">{t.general}</option>
                  {open.map((i) => <option key={i.id} value={i.id}>{invoiceNumber(i.kind, i.number)} — {formatSAR(i.bal)}</option>)}
                </select>
              </label>
            )}
            <label className="block text-sm"><span className="mb-1 block">{t.payer}</span><input name="payerName" className="input" placeholder={t.payerPh} /></label>
            <label className="block text-sm"><span className="mb-1 block">{t.ref}</span><input name="reference" dir="auto" className="input" /></label>
            <label className="block text-sm sm:col-span-2"><span className="mb-1 block">{t.proofFile}</span><input type="file" name="file" required accept="application/pdf,image/*" className="input" /></label>
            <label className="block text-sm sm:col-span-2"><span className="mb-1 block">{t.note}</span><input name="note" className="input" /></label>
          </div>
        </ActionForm>
        {proofs.length > 0 && (
          <div className="space-y-1 text-sm">
            <div className="text-xs font-semibold text-neutral-500">{t.prevProofs}</div>
            {proofs.map((p) => {
              const st = PROOF_STATE[p.status];
              return (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-neutral-50 px-3 py-2">
                  <span><bdi dir="ltr">{proofNumber(p.number)}</bdi> — {formatSAR(p.amount)} — {formatDate(p.paidOn)}{p.status === "REJECTED" && p.rejectReason && <span className="block text-xs text-rose-700">{p.rejectReason}</span>}</span>
                  <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${st.cls}`}><st.Icon size={12} /> {t.proofState[p.status]}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {history.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-bold">{t.history}</h2>
          <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 text-sm">
            {history.map((i) => (
              <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span>{(T.invKind ?? KIND_LABELS)[i.kind]} <b dir="ltr">{invoiceNumber(i.kind, i.number)}</b> <span className="text-xs text-neutral-500">— {formatDate(i.issueDate)} — {formatSAR(i.total)}{i.kind === "INVOICE" && ` — ${t.paid}`}</span></span>
                {downloadable(i) && <Link href={`/account/${token}/invoice/${i.id}`} className="text-xs font-semibold text-[#0d1a3d] hover:underline">{t.view}</Link>}
              </div>
            ))}
          </div>
        </section>
      )}

    </div>
  );
}
