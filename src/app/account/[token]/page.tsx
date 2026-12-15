// صفحة عامة: «حساب العميل» — المستحقات والفواتير والأقساط والرسوم الحكومية، وإرسال إثبات التحويل (بلا تسجيل دخول)
import Image from "next/image";
import Link from "next/link";
import { CheckCircle2, Clock, FileText, XCircle } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { BRAND } from "@/lib/brand";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { formatDate, formatSAR, txNumber } from "@/lib/format";
import { formatIban } from "@/lib/hr";
import { allocate, planStatus } from "@/lib/installments";
import { KIND_LABELS, balanceOf, invoiceNumber, num } from "@/lib/invoices";
import { proofNumber, validPortalToken } from "@/lib/portal";
import { DAY_MS, dateKey, riyadhToday } from "@/lib/time";
import { submitProof } from "../actions";

export const metadata = { title: "حساب العميل", robots: { index: false } };
export const dynamic = "force-dynamic";

const PROOF_STATE = {
  PENDING: { label: "قيد المراجعة", cls: "bg-amber-50 text-amber-800", Icon: Clock },
  ACCEPTED: { label: "تم التسجيل", cls: "bg-emerald-50 text-emerald-700", Icon: CheckCircle2 },
  REJECTED: { label: "لم يُعتمد", cls: "bg-rose-50 text-rose-700", Icon: XCircle },
} as const;

export default async function ClientAccountPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const client = validPortalToken(token) ? await db.client.findUnique({ where: { portalToken: token }, select: { id: true, name: true } }) : null;
  const shell = (body: React.ReactNode) => (
    <main className="min-h-screen bg-[#e8ecf4] px-3 py-6 text-ink sm:py-10">
      <div className="mx-auto w-full max-w-2xl overflow-hidden rounded-3xl bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 bg-[#0d1a3d] px-5 py-4 text-[#e7cf95]">
          <div><b className="font-display text-lg">حساب العميل</b><p className="text-xs text-white/80">{BRAND.company}</p></div>
          <Image src={BRAND.logoOnDark} alt={BRAND.short} width={80} height={44} className="h-9 w-auto" />
        </div>
        {body}
      </div>
    </main>
  );
  if (!client) return shell(<p className="flex items-center gap-2 p-6 font-bold text-red-700"><XCircle size={22} /> الرابط غير صالح أو أُوقف. يسعدنا تواصلكم معنا مباشرة.</p>);

  const today = riyadhToday();
  const yearAgo = new Date(today.getTime() - 365 * DAY_MS);
  const [invoices, fees, proofs, txs, profile] = await Promise.all([
    db.invoice.findMany({
      where: { clientId: client.id, status: "ISSUED", OR: [{ kind: "INVOICE" }, { issueDate: { gte: yearAgo } }] },
      select: {
        id: true, kind: true, number: true, issueDate: true, dueDate: true, total: true, paid: true, credited: true, debited: true, zatcaStatus: true,
        company: { select: { name: true } }, installments: { select: { id: true, seq: true, dueOn: true, amount: true } },
      },
      orderBy: [{ issueDate: "desc" }, { number: "desc" }],
    }),
    db.txPayment.findMany({
      where: { payer: "OFFICE", reimbursedAt: null, transaction: { company: { clientId: client.id } } },
      select: { id: true, amount: true, paidAt: true, sadadNo: true, transaction: { select: { number: true, title: true } } }, orderBy: { paidAt: "asc" },
    }),
    db.paymentProof.findMany({ where: { clientId: client.id }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, number: true, amount: true, paidOn: true, status: true, rejectReason: true, createdAt: true } }),
    db.transaction.findMany({
      where: { company: { clientId: client.id }, confidential: false, stage: { kind: "OPEN" } },
      select: { id: true, number: true, title: true, trackToken: true, stage: { select: { name: true } }, company: { select: { name: true } } },
      orderBy: { createdAt: "desc" }, take: 20,
    }),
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

  return shell(
    <div className="space-y-6 p-5 sm:p-6">
      <div>
        <h1 className="text-xl font-bold">{client.name}</h1>
        <p className="text-xs text-neutral-500">كشف مختصر بتاريخ {formatDate(today)}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl bg-[#0d1a3d] p-4 text-white"><div className="text-xs text-white/80">إجمالي المستحق عليكم</div><div className="mt-1 text-2xl font-bold">{formatSAR(due)}</div></div>
        <div className={`rounded-2xl p-4 ${overdue > 0 ? "bg-rose-50 text-rose-800" : "bg-emerald-50 text-emerald-800"}`}>
          <div className="text-xs">المتأخر عن موعده</div><div className="mt-1 text-2xl font-bold">{overdue > 0 ? formatSAR(overdue) : "لا يوجد"}</div>
        </div>
      </div>

      {open.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-bold">الفواتير المستحقة</h2>
          {open.map((i) => (
            <div key={i.id} className="rounded-xl border border-neutral-200 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><b dir="ltr">{invoiceNumber(i.kind, i.number)}</b> <span className="text-neutral-500">— {i.company.name} — {formatDate(i.issueDate)}</span></div>
                <b>{formatSAR(i.bal)}</b>
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
                <span>
                  الإجمالي {formatSAR(i.total)}
                  {i.plan
                    ? <>{i.plan.overdue > 0 && <b className="text-rose-700"> · أقساط متأخرة {formatSAR(i.plan.overdue)}</b>}{i.plan.next && <> · القسط القادم {formatSAR(i.plan.next.remaining)} في {formatDate(i.plan.next.dueOn)}</>}</>
                    : i.dueDate && <> · {i.dueDate < today ? <b className="text-rose-700">استحقت {formatDate(i.dueDate)}</b> : <>تستحق {formatDate(i.dueDate)}</>}</>}
                </span>
                {downloadable(i) && <Link href={`/account/${token}/invoice/${i.id}`} className="flex items-center gap-1 font-semibold text-[#0d1a3d] hover:underline"><FileText size={14} /> عرض / تنزيل</Link>}
              </div>
            </div>
          ))}
        </section>
      )}

      {fees.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-bold">رسوم حكومية سددناها عنكم <span className="text-xs font-normal text-neutral-500">(خارج الفواتير، بلا ضريبة)</span></h2>
          <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 text-sm">
            {fees.map((f) => (
              <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span><bdi dir="ltr">{txNumber(f.transaction.number)}</bdi> {f.transaction.title}<span className="text-xs text-neutral-500"> — {formatDate(f.paidAt)}{f.sadadNo ? ` — سداد ${f.sadadNo}` : ""}</span></span>
                <b>{formatSAR(f.amount)}</b>
              </div>
            ))}
          </div>
        </section>
      )}

      {due <= 0 && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">لا توجد مستحقات قائمة — شكراً لكم.</p>}

      {profile.iban && due > 0 && (
        <section className="rounded-2xl bg-neutral-50 p-4 text-sm leading-relaxed">
          <b>للسداد بالتحويل البنكي</b>
          <p>{profile.legalName}{profile.bankName ? ` — ${profile.bankName}` : ""}</p>
          <p dir="ltr" className="text-right font-mono text-base">{formatIban(profile.iban)}</p>
          <p className="text-xs text-neutral-500">يُرجى ذكر رقم الفاتورة في وصف التحويل، ثم إرسال صورة الحوالة من النموذج أدناه.</p>
        </section>
      )}

      <section className="space-y-3 rounded-2xl border border-[#0d1a3d]/20 p-4">
        <h2 className="font-bold">إرسال إثبات تحويل</h2>
        <ActionForm action={submitProof} submitLabel="إرسال الإثبات">
          <input type="hidden" name="token" value={token} />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm"><span className="mb-1 block">المبلغ المحوَّل (ر.س) *</span><input name="amount" required inputMode="decimal" dir="ltr" defaultValue={due > 0 ? due.toFixed(2) : ""} className="input" /></label>
            <label className="block text-sm"><span className="mb-1 block">تاريخ التحويل *</span><DateField name="paidOn" defaultValue={dateKey(today)} required /></label>
            {open.length > 0 && (
              <label className="block text-sm sm:col-span-2"><span className="mb-1 block">عن الفاتورة (اختياري)</span>
                <select name="invoiceId" className="input" defaultValue="">
                  <option value="">المستحقات عموماً (الأقدم أولاً)</option>
                  {open.map((i) => <option key={i.id} value={i.id}>{invoiceNumber(i.kind, i.number)} — {formatSAR(i.bal)}</option>)}
                </select>
              </label>
            )}
            <label className="block text-sm"><span className="mb-1 block">اسم المحوِّل</span><input name="payerName" className="input" placeholder="كما يظهر في البنك" /></label>
            <label className="block text-sm"><span className="mb-1 block">رقم العملية / المرجع</span><input name="reference" dir="auto" className="input" /></label>
            <label className="block text-sm sm:col-span-2"><span className="mb-1 block">صورة الحوالة أو الإيصال (PDF أو صورة) *</span><input type="file" name="file" required accept="application/pdf,image/*" className="input" /></label>
            <label className="block text-sm sm:col-span-2"><span className="mb-1 block">ملاحظة</span><input name="note" className="input" /></label>
          </div>
        </ActionForm>
        {proofs.length > 0 && (
          <div className="space-y-1 text-sm">
            <div className="text-xs font-semibold text-neutral-500">إثباتاتكم السابقة</div>
            {proofs.map((p) => {
              const st = PROOF_STATE[p.status];
              return (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-neutral-50 px-3 py-2">
                  <span><bdi dir="ltr">{proofNumber(p.number)}</bdi> — {formatSAR(p.amount)} — {formatDate(p.paidOn)}{p.status === "REJECTED" && p.rejectReason && <span className="block text-xs text-rose-700">{p.rejectReason}</span>}</span>
                  <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${st.cls}`}><st.Icon size={12} /> {st.label}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {history.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-bold">فواتير وإشعارات آخر 12 شهراً</h2>
          <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 text-sm">
            {history.map((i) => (
              <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span>{KIND_LABELS[i.kind]} <b dir="ltr">{invoiceNumber(i.kind, i.number)}</b> <span className="text-xs text-neutral-500">— {formatDate(i.issueDate)} — {formatSAR(i.total)}{i.kind === "INVOICE" && " — مسددة"}</span></span>
                {downloadable(i) && <Link href={`/account/${token}/invoice/${i.id}`} className="text-xs font-semibold text-[#0d1a3d] hover:underline">عرض / تنزيل</Link>}
              </div>
            ))}
          </div>
        </section>
      )}

      {txs.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-bold">معاملاتكم الجارية</h2>
          <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 text-sm">
            {txs.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span><bdi dir="ltr">{txNumber(t.number)}</bdi> {t.title} <span className="text-xs text-neutral-500">— {t.company.name}</span></span>
                {t.trackToken ? <Link href={`/track/${t.trackToken}`} className="text-xs font-semibold text-[#0d1a3d] hover:underline">{t.stage.name} — متابعة</Link> : <span className="text-xs text-neutral-600">{t.stage.name}</span>}
              </div>
            ))}
          </div>
        </section>
      )}

      <p className="text-center text-xs text-neutral-400">هذا الرابط خاص بحسابكم — يُرجى عدم مشاركته مع غير المختصين.</p>
    </div>,
  );
}
