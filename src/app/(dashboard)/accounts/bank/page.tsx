import Link from "next/link";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import LockedChip from "@/components/ui/LockedChip";
import { isLocked, lockedThrough } from "@/lib/period-lock";
import { govDueByClient, learnedPayers, openInvoices, suggest, type GovDue } from "@/lib/bank";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatSAR } from "@/lib/format";
import { invoiceNumber } from "@/lib/invoices";
import { proofNumber } from "@/lib/portal";
import { riyadhToday } from "@/lib/time";
import { ignoreBankLine, importStatement, matchBankLine, reopenBankLine } from "../bank-actions";

export const dynamic = "force-dynamic";

const TABS = [["OPEN", "غير مطابقة"], ["MATCHED", "مطابقة"], ["IGNORED", "متجاهلة"]] as const;
type Tab = (typeof TABS)[number][0];

// مطابقة كشف البنك: كل إيداع يُربط بفاتورة فيُسجَّل دفعة، مع اقتراح الفاتورة الأنسب
export default async function BankPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireSection("accounts");
  const lock = await lockedThrough();
  const sp = await searchParams;
  const tab: Tab = TABS.some(([k]) => k === sp.tab) ? (sp.tab as Tab) : "OPEN";
  const edit = can(user, "accounts", "EDIT"), manage = can(user, "accounts", "MANAGE");
  const today = riyadhToday();
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const [lines, counts, openSum, monthMatched] = await Promise.all([
    db.bankLine.findMany({
      where: { status: tab }, orderBy: [{ date: tab === "OPEN" ? "asc" : "desc" }, { createdAt: "asc" }], take: 200,
      include: {
        client: { select: { id: true, name: true } }, matchedBy: { select: { name: true } },
        payments: { select: { id: true, amount: true, paidOn: true, invoice: { select: { id: true, number: true } } } },
        govFees: { select: { id: true, amount: true, reimbursedAt: true } },
      },
    }),
    db.bankLine.groupBy({ by: ["status"], _count: true }),
    db.bankLine.aggregate({ where: { status: "OPEN" }, _sum: { amount: true } }),
    db.bankLine.aggregate({ where: { status: "MATCHED", matchedAt: { gte: monthStart } }, _sum: { amount: true }, _count: true }),
  ]);
  const cnt = (s: Tab) => counts.find((c) => c.status === s)?._count ?? 0;
  const [inv, learned, gov] = tab === "OPEN" && edit && lines.length
    ? await Promise.all([openInvoices(today), learnedPayers(), govDueByClient()])
    : [[], new Map<string, string>(), new Map<string, GovDue>()];
  // إثباتات تحويل قُبلت وسُجلت دفعاتها ولم تُربط بإيداع بعد: الإيداع المطابق يُربط بها بدل تسجيل دفعة ثانية
  const proofs = tab === "OPEN" && edit && lines.length ? await db.paymentProof.findMany({
    where: {
      status: "ACCEPTED", OR: [{ payments: { some: {} } }, { govFees: { some: {} } }],
      payments: { none: { bankLineId: { not: null } } }, govFees: { none: { bankLineId: { not: null } } },
    },
    select: { id: true, number: true, amount: true, paidOn: true, client: { select: { name: true } } },
  }) : [];
  const proofFor = (l: { amount: unknown; date: Date }) => proofs.find((p) => Math.round(Number(p.amount) * 100) === Math.round(Number(l.amount) * 100) && Math.abs(p.paidOn.getTime() - l.date.getTime()) <= 5 * 86400000);
  const clients = [...new Map([...inv.map((i) => [i.clientId, i.clientName] as const), ...[...gov].map(([id, g]) => [id, g.name] as const)]).entries()].sort((a, b) => a[1].localeCompare(b[1], "ar"));

  return (
    <div className="space-y-6">
      <PageHeader title="مطابقة كشف البنك" crumbs={[{ label: "الحسابات" }, { label: "مطابقة كشف البنك" }]}
        actions={<Link href="/accounts/payments" className="btn-secondary">المدفوعات والتحصيلات</Link>} />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><div className="text-xs text-neutral-500">إيداعات غير مطابقة</div><div className="mt-1 text-2xl font-bold text-amber-700">{cnt("OPEN")}</div><div className="text-xs text-neutral-500">{formatSAR(Number(openSum._sum.amount ?? 0))}</div></div>
        <div className="card p-4"><div className="text-xs text-neutral-500">طوبق هذا الشهر</div><div className="mt-1 text-2xl font-bold text-emerald-700">{monthMatched._count}</div><div className="text-xs text-neutral-500">{formatSAR(Number(monthMatched._sum.amount ?? 0))}</div></div>
        <div className="card p-4"><div className="text-xs text-neutral-500">متجاهلة</div><div className="mt-1 text-2xl font-bold">{cnt("IGNORED")}</div></div>
      </div>

      {edit && (
        <Collapsible label="رفع كشف حساب بنكي (xlsx أو csv)" defaultOpen={cnt("OPEN") === 0}>
            <ActionForm action={importStatement} submitLabel="رفع الكشف">
              <input type="file" name="file" accept=".xlsx,.csv" required className="input" />
              <p className="text-xs leading-relaxed text-neutral-500">
                صدّر الكشف من الخدمات المصرفية للشركات بصيغة Excel أو CSV. يُكتشف صف العناوين تلقائياً (التاريخ، البيان/الوصف، دائن/إيداع أو المبلغ، المرجع)،
                وتُؤخذ الإيداعات فقط. رفع الكشف نفسه مرة أخرى لا يكرر الإيداعات.
              </p>
            </ActionForm>
        </Collapsible>
      )}

      <nav className="flex flex-wrap gap-2" aria-label="الحالة">
        {TABS.map(([k, l]) => (
          <Link key={k} href={`/accounts/bank?tab=${k}`} aria-current={tab === k ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-sm ring-1 ${tab === k ? "bg-navy-800 text-white ring-navy-800" : "ring-neutral-200 hover:bg-neutral-50"}`}>{l} ({cnt(k)})</Link>
        ))}
      </nav>

      {lines.length === 0 ? (
        <p className="card p-6 text-center text-sm text-neutral-500">{tab === "OPEN" ? "لا توجد إيداعات بانتظار المطابقة." : "لا يوجد شيء هنا."}</p>
      ) : (
        <div className="space-y-3">
          {lines.map((l) => {
            const twin = tab === "OPEN" && edit ? proofFor(l) : undefined;
            const sug0 = tab === "OPEN" && edit ? suggest({ description: l.description, reference: l.reference, amount: Number(l.amount) }, inv, learned, gov) : [];
            const sug = twin ? [{ target: `proof:${twin.id}`, label: `مسجل من إثبات التحويل ${proofNumber(twin.number)} — ${twin.client.name}`, why: "نفس المبلغ وتاريخ قريب — يُربط دون تسجيل دفعة ثانية", score: 100 }, ...sug0.slice(0, 2)] : sug0;
            return (
              <div key={l.id} className="card space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm text-neutral-500">{formatDate(l.date)}{l.reference && <> · مرجع <span dir="ltr">{l.reference}</span></>}</div>
                    <div className="break-words font-medium" dir="auto">{l.description}</div>
                  </div>
                  <div className="text-lg font-bold text-emerald-700 whitespace-nowrap">{formatSAR(l.amount)}</div>
                </div>

                {tab === "MATCHED" && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div>
                      {l.client && <Link href={`/accounts/statements/${l.client.id}`} className="link font-semibold">{l.client.name}</Link>}{" — "}
                      {l.govFees.length > 0 && <span>استرداد {l.govFees.length} رسوم حكومية {formatSAR(l.govFees.reduce((s, f) => s + Number(f.amount), 0))}{l.payments.length > 0 && "، "}</span>}
                      {l.payments.map((p, k) => <span key={p.id}>{k > 0 && "، "}<Link href={`/accounts/invoices/${p.invoice.id}`} className="link" dir="ltr">{invoiceNumber("INVOICE", p.invoice.number)}</Link> {formatSAR(p.amount)}</span>)}
                      <div className="text-xs text-neutral-500">{l.matchedBy?.name} · {l.matchedAt && formatDateTime(l.matchedAt)}</div>
                    </div>
                    {isLocked(lock, ...l.payments.map((p) => p.paidOn), ...l.govFees.map((f) => f.reimbursedAt)) ? <LockedChip /> : manage && <ConfirmForm action={reopenBankLine} fields={{ lineId: l.id }} confirm="إلغاء المطابقة؟ ستُحذف الدفعات المسجلة منها ويُلغى استرداد الرسوم المرتبطة." label="إلغاء المطابقة" className="text-xs text-rose-700 hover:underline" />}
                  </div>
                )}

                {tab === "IGNORED" && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>السبب: {l.ignoreReason} <span className="text-xs text-neutral-500">— {l.matchedBy?.name}</span></span>
                    {edit && <ConfirmForm action={reopenBankLine} fields={{ lineId: l.id }} confirm="إعادة الإيداع إلى غير المطابقة؟" label="إعادة للمطابقة" className="text-xs text-sky-700 hover:underline" />}
                  </div>
                )}

                {tab === "OPEN" && edit && (
                  <div className="space-y-3">
                    {sug.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-neutral-500">اقتراحات</div>
                        {sug.map((s) => (
                          <ActionForm key={s.target} action={matchBankLine} submitLabel="مطابقة" resetOnSuccess={false} className="flex flex-wrap items-center gap-3 rounded-lg bg-emerald-50/60 p-2 text-sm ring-1 ring-emerald-200">
                            <input type="hidden" name="lineId" value={l.id} />
                            <input type="hidden" name="target" value={s.target} />
                            <span className="flex-1"><b>{s.label}</b><span className="block text-xs text-neutral-600">{s.why}</span></span>
                          </ActionForm>
                        ))}
                      </div>
                    )}
                    <Collapsible label={sug.length ? "مطابقة أخرى أو تجاهل" : "مطابقة يدوية أو تجاهل"}>
                      <div className="grid gap-4 lg:grid-cols-2">
                        <ActionForm action={matchBankLine} submitLabel="مطابقة" resetOnSuccess={false}>
                          <input type="hidden" name="lineId" value={l.id} />
                          <select name="target" required className="input" defaultValue="">
                            <option value="" disabled>اختر الفاتورة أو العميل…</option>
                            <optgroup label="فواتير العميل (الأقدم أولاً) ثم رسومه الحكومية">
                              {clients.map(([id, name]) => <option key={id} value={`client:${id}`}>{name}</option>)}
                            </optgroup>
                            {gov.size > 0 && <optgroup label="استرداد رسوم حكومية دفعها المكتب">
                              {[...gov].map(([id, g]) => <option key={id} value={`gov:${id}`}>{g.name} — {g.count} رسوم — {(g.cents / 100).toFixed(2)}</option>)}
                            </optgroup>}
                            <optgroup label="فاتورة محددة">
                              {inv.map((i) => <option key={i.id} value={`inv:${i.id}`}>{invoiceNumber("INVOICE", i.number)} — {i.clientName} — متبقٍ {i.balance.toFixed(2)}</option>)}
                            </optgroup>
                          </select>
                        </ActionForm>
                        <ActionForm action={ignoreBankLine} submitLabel="تجاهل" tone="danger">
                          <input type="hidden" name="lineId" value={l.id} />
                          <input name="reason" required minLength={3} className="input" placeholder="السبب: تحويل داخلي، تمويل، استرداد…" />
                        </ActionForm>
                      </div>
                    </Collapsible>
                  </div>
                )}
              </div>
            );
          })}
          {lines.length === 200 && <p className="text-center text-xs text-neutral-500">تُعرض أول 200 إيداع.</p>}
        </div>
      )}
    </div>
  );
}
