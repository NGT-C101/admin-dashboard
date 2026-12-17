import Link from "next/link";
import { Paperclip } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import PageHeader from "@/components/ui/PageHeader";
import { planAllocation, planError } from "@/lib/allocate";
import { can, requireSection } from "@/lib/auth";
import LockedChip from "@/components/ui/LockedChip";
import { isLocked, lockedThrough } from "@/lib/period-lock";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatSAR } from "@/lib/format";
import { invoiceNumber } from "@/lib/invoices";
import { proofNumber, twinBankLine } from "@/lib/portal";
import { acceptProof, rejectProof, reopenProof } from "../portal-actions";

export const dynamic = "force-dynamic";

const TABS = [["PENDING", "بانتظار المراجعة"], ["ACCEPTED", "مقبولة"], ["REJECTED", "مرفوضة"]] as const;
type Tab = (typeof TABS)[number][0];

// إثباتات التحويل المرسلة من العملاء عبر رابط «حساب العميل»
export default async function ProofsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireSection("accounts");
  const lock = await lockedThrough();
  const sp = await searchParams;
  const tab: Tab = TABS.some(([k]) => k === sp.tab) ? (sp.tab as Tab) : "PENDING";
  const edit = can(user, "accounts", "EDIT"), manage = can(user, "accounts", "MANAGE");
  const [rows, counts] = await Promise.all([
    db.paymentProof.findMany({
      where: { status: tab }, orderBy: { createdAt: tab === "PENDING" ? "asc" : "desc" }, take: 100,
      include: {
        client: { select: { id: true, name: true } }, invoice: { select: { id: true, number: true } }, reviewedBy: { select: { name: true } },
        documents: { select: { id: true, fileName: true } },
        payments: { select: { id: true, amount: true, bankLineId: true, paidOn: true, invoice: { select: { id: true, number: true } } } },
        govFees: { select: { id: true, amount: true, bankLineId: true, reimbursedAt: true } },
      },
    }),
    db.paymentProof.groupBy({ by: ["status"], _count: true }),
  ]);
  const cnt = (s: Tab) => counts.find((c) => c.status === s)?._count ?? 0;
  // معاينة ما سيُسجَّل عند القبول، وتنبيه إن كان التحويل مسجلاً من كشف البنك
  const previews = new Map(await Promise.all(rows.filter((r) => r.status === "PENDING").map(async (r) => {
    const plan = await planAllocation(r.clientId, Math.round(Number(r.amount) * 100), r.invoiceId ? "inv" : "client", r.invoiceId);
    const twin = await twinBankLine(r.clientId, Number(r.amount), r.paidOn);
    const parts = plan.alloc.map((a) => `${invoiceNumber("INVOICE", a.inv.number)} ${formatSAR(a.cents / 100)}`);
    if (plan.feeIds.length) parts.push(`استرداد ${plan.feeIds.length} رسوم حكومية ${formatSAR(plan.feeCents / 100)}`);
    return [r.id, { error: planError(plan, "التحويل"), text: parts.join("، "), twin }] as const;
  })));

  return (
    <div className="space-y-6">
      <PageHeader title="إثباتات التحويل من العملاء" crumbs={[{ label: "الحسابات" }, { label: "إثباتات التحويل" }]}
        actions={<Link href="/accounts/bank" className="btn-secondary">مطابقة كشف البنك</Link>} />
      <p className="text-xs text-neutral-500">يرسلها العميل من رابط «حساب العميل» (يُنشأ من كشف حسابه). القبول يسجل الدفعات على فواتيره (المذكورة أولاً ثم الأقدم) ثم يسترد رسومه الحكومية؛ وعند رفع كشف البنك يُربط الإيداع المطابق بالإثبات دون تكرار.</p>

      <nav className="flex flex-wrap gap-2" aria-label="الحالة">
        {TABS.map(([k, l]) => (
          <Link key={k} href={`/accounts/proofs?tab=${k}`} aria-current={tab === k ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-sm ring-1 ${tab === k ? "bg-navy-800 text-white ring-navy-800" : "ring-neutral-200 hover:bg-neutral-50"}`}>{l} ({cnt(k)})</Link>
        ))}
      </nav>

      {rows.length === 0 ? <p className="card p-6 text-center text-sm text-neutral-500">لا يوجد شيء هنا.</p> : rows.map((r) => {
        const pv = previews.get(r.id);
        const linkedToBank = [...r.payments, ...r.govFees].some((p) => p.bankLineId);
        return (
          <div key={r.id} className="card space-y-3 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 text-sm">
                <div><b dir="ltr">{proofNumber(r.number)}</b> — <Link href={`/accounts/statements/${r.client.id}`} className="link font-semibold">{r.client.name}</Link></div>
                <div className="text-neutral-600">
                  تاريخ التحويل {formatDate(r.paidOn)}{r.invoice && <> · عن <Link href={`/accounts/invoices/${r.invoice.id}`} className="link" dir="ltr">{invoiceNumber("INVOICE", r.invoice.number)}</Link></>}
                  {r.payerName && <> · المحوِّل: {r.payerName}</>}{r.reference && <> · مرجع <span dir="ltr">{r.reference}</span></>}
                </div>
                {r.note && <div className="text-neutral-600">«{r.note}»</div>}
                <div className="text-xs text-neutral-500">أُرسل {formatDateTime(r.createdAt)}{r.reviewedBy && <> · راجعه {r.reviewedBy.name}</>}</div>
                {r.documents.map((d) => <a key={d.id} href={`/api/files/${d.id}`} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1 text-sm"><Paperclip size={14} /> {d.fileName}</a>)}
              </div>
              <div className="text-xl font-bold text-emerald-700">{formatSAR(r.amount)}</div>
            </div>

            {r.status === "PENDING" && pv && (
              <>
                {pv.twin && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800 ring-1 ring-amber-200">يوجد إيداع بنفس المبلغ مطابَق من كشف البنك بتاريخ {formatDate(pv.twin.date)} ({pv.twin.description}) — إن كان هو نفسه فاختر «مسجل من كشف البنك» حتى لا تتكرر الدفعة.</p>}
                {!pv.twin && <p className={`text-sm ${pv.error ? "text-rose-700" : "text-neutral-700"}`}>{pv.error ?? <>عند القبول يُسجَّل: <b>{pv.text}</b></>}</p>}
                {edit && (
                  <div className="grid gap-4 lg:grid-cols-2">
                    <ActionForm action={acceptProof} submitLabel="قبول وتسجيل" resetOnSuccess={false} confirm="قبول الإثبات وتسجيل الدفعات؟ تأكد من وصول المبلغ في البنك.">
                      <input type="hidden" name="id" value={r.id} />
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-sm"><span className="mb-1 block text-neutral-600">المبلغ الواصل فعلاً</span><input name="amount" inputMode="decimal" dir="ltr" className="input" defaultValue={Number(r.amount).toFixed(2)} /></label>
                        <label className="block text-sm"><span className="mb-1 block text-neutral-600">التوزيع</span>
                          <select name="mode" className="input" defaultValue={pv.twin ? "linked" : "auto"}>
                            <option value="auto">{r.invoice ? "الفاتورة المذكورة ثم الأقدم ثم الرسوم" : "الفواتير الأقدم أولاً ثم الرسوم"}</option>
                            <option value="gov">الرسوم الحكومية أولاً</option>
                            {pv.twin && <option value="linked">مسجل من كشف البنك (بلا دفعة جديدة)</option>}
                          </select>
                        </label>
                      </div>
                    </ActionForm>
                    <Collapsible label="رفض الإثبات">
                      <ActionForm action={rejectProof} submitLabel="رفض" tone="danger">
                        <input type="hidden" name="id" value={r.id} />
                        <input name="reason" required minLength={5} className="input" placeholder="يظهر للعميل: لم يصل المبلغ / الصورة غير واضحة…" />
                      </ActionForm>
                    </Collapsible>
                  </div>
                )}
              </>
            )}

            {r.status === "ACCEPTED" && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  {r.payments.length === 0 && r.govFees.length === 0 ? "مسجل من كشف البنك (بلا دفعة)" : <>
                    {r.payments.map((p, k) => <span key={p.id}>{k > 0 && "، "}<Link href={`/accounts/invoices/${p.invoice.id}`} className="link" dir="ltr">{invoiceNumber("INVOICE", p.invoice.number)}</Link> {formatSAR(p.amount)}</span>)}
                    {r.govFees.length > 0 && <span>{r.payments.length > 0 && "، "}استرداد {r.govFees.length} رسوم {formatSAR(r.govFees.reduce((s, f) => s + Number(f.amount), 0))}</span>}
                  </>}
                  {linkedToBank && <span className="text-xs text-emerald-700"> · مربوط بإيداع من كشف البنك</span>}
                </span>
                {isLocked(lock, ...r.payments.map((p) => p.paidOn), ...r.govFees.map((f) => f.reimbursedAt)) ? <LockedChip /> : manage && !linkedToBank && <ConfirmForm action={reopenProof} fields={{ id: r.id }} confirm="التراجع عن القبول؟ تُحذف الدفعات المسجلة منه ويعود بانتظار المراجعة." label="تراجع عن القبول" className="text-xs text-rose-700 hover:underline" />}
              </div>
            )}
            {r.status === "REJECTED" && <p className="text-sm text-rose-700">السبب: {r.rejectReason}</p>}
          </div>
        );
      })}
    </div>
  );
}
