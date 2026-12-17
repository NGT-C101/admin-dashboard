// إقفال الفترات المحاسبية: الإقفال الساري، قائمة ما قبل إقفال الشهر، والسجل (إقفال وفتح استثنائي)
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Lock, LockOpen } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import { MonthField } from "@/components/ui/DateField";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatSAR } from "@/lib/format";
import { syncLedger } from "@/lib/ledger";
import { lockedThrough } from "@/lib/period-lock";
import { DAY_MS, monthBounds, monthLabel, riyadhToday } from "@/lib/time";
import { lockPeriod, releaseLock } from "../period-lock-actions";

export const metadata = { title: "إقفال الفترات المحاسبية" };

const monthKey = (d: Date) => d.toISOString().slice(0, 7);
const prevMonth = (m: string) => { const [y, mo] = m.split("-").map(Number); return monthKey(new Date(Date.UTC(y, mo - 2, 1))); };
const nextMonth = (m: string) => { const [y, mo] = m.split("-").map(Number); return monthKey(new Date(Date.UTC(y, mo, 1))); };

export default async function PeriodLockPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const user = await requireSection("accounts");
  const sp = await searchParams;
  const manage = can(user, "accounts", "MANAGE");
  const today = riyadhToday();
  const lastClosable = prevMonth(monthKey(today));
  const [lock, history, sync] = await Promise.all([
    lockedThrough(),
    db.periodLock.findMany({ orderBy: { createdAt: "desc" }, take: 30, include: { lockedBy: { select: { name: true } }, releasedBy: { select: { name: true } } } }),
    syncLedger(),
  ]);
  const suggested = lock ? nextMonth(monthKey(lock)) : lastClosable;
  const month = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? sp.m! : suggested;
  const { start, end } = monthBounds(month);
  const through = new Date(end.getTime() - DAY_MS);
  const closable = through < today && (!lock || through > lock);
  const latestActive = history.find((h) => !h.releasedAt && lock && h.through.getTime() === lock.getTime());

  // قائمة ما قبل الإقفال: كل ما يخص الفترة حتى نهاية الشهر المختار ولم يُستكمل
  const [drafts, proofs, bankOpen, recurring, zatca, payroll, entries, inv, pays, exps] = await Promise.all([
    db.invoice.count({ where: { status: "DRAFT", createdAt: { lt: end } } }),
    db.paymentProof.count({ where: { status: "PENDING", paidOn: { lte: through } } }),
    db.bankLine.count({ where: { status: "OPEN", date: { lte: through } } }),
    db.recurringExpense.count({ where: { active: true, nextDue: { lte: through } } }),
    db.invoice.count({ where: { status: "ISSUED", issueDate: { lte: through }, zatcaStatus: { in: ["PENDING", "REJECTED"] } } }),
    db.payrollRun.count({ where: { status: "DRAFT", month: { lte: month } } }),
    db.journalLine.aggregate({ where: { entry: { date: { lte: through } } }, _sum: { debit: true, credit: true } }),
    db.invoice.aggregate({ where: { status: "ISSUED", issueDate: { gte: start, lte: through } }, _sum: { subtotal: true, vatAmount: true }, _count: true }),
    db.invoicePayment.aggregate({ where: { paidOn: { gte: start, lte: through } }, _sum: { amount: true }, _count: true }),
    db.expense.aggregate({ where: { date: { gte: start, lte: through } }, _sum: { amount: true, vatAmount: true }, _count: true }),
  ]);
  const balanced = Math.abs(Number(entries._sum.debit ?? 0) - Number(entries._sum.credit ?? 0)) < 0.005;
  const checks: { ok: boolean; label: string; href: string; hint?: string }[] = [
    { ok: drafts === 0, label: drafts ? `${drafts} مسودة فاتورة لم تُصدر` : "لا مسودات فواتير معلّقة", href: "/accounts/invoices?status=draft", hint: "المسودة لا تدخل الدفاتر؛ تُصدر بتاريخ يوم الإصدار" },
    { ok: proofs === 0, label: proofs ? `${proofs} إثبات تحويل بانتظار المراجعة بتاريخ داخل الفترة` : "لا إثباتات تحويل معلّقة", href: "/accounts/proofs", hint: "بعد الإقفال تُسجَّل في أول يوم مفتوح" },
    { ok: bankOpen === 0, label: bankOpen ? `${bankOpen} إيداع بنكي غير مطابق` : "كل إيداعات البنك مطابقة", href: "/accounts/bank" },
    { ok: recurring === 0, label: recurring ? `${recurring} مصروف متكرر مستحق لم يُسجَّل` : "المصروفات المتكررة مسجلة", href: "/accounts/expenses/recurring" },
    { ok: zatca === 0, label: zatca ? `${zatca} فاتورة لم تعتمدها «فاتورة» بعد` : "كل الفواتير معتمدة من «فاتورة»", href: "/accounts/invoices/zatca" },
    { ok: payroll === 0, label: payroll ? `${payroll} مسير رواتب مسودة حتى هذا الشهر` : "مسيرات الرواتب معتمدة", href: "/employees/payroll" },
    { ok: balanced, label: balanced ? "ميزان المراجعة متوازن حتى نهاية الفترة" : "ميزان المراجعة غير متوازن!", href: "/accounts/ledger" },
  ];
  const pending = checks.filter((c) => !c.ok).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="إقفال الفترات المحاسبية"
        subtitle="بعد إقفال الشهر لا تُضاف أو تُعدَّل أو تُحذف مستندات مالية بتاريخ داخله، وتُجمَّد قيوده — فتبقى التقارير والإقرارات المقدمة ثابتة"
        crumbs={[{ label: "الحسابات", href: "/accounts/invoices" }, { label: "إقفال الفترات" }]}
      />

      <section className={`card flex flex-wrap items-center gap-4 p-5 ${lock ? "ring-1 ring-navy-200" : ""}`}>
        <span className={`grid size-12 place-items-center rounded-2xl ${lock ? "bg-navy-900 text-gold-300" : "bg-neutral-100 text-neutral-500"}`} aria-hidden="true">{lock ? <Lock size={22} /> : <LockOpen size={22} />}</span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-navy-900">{lock ? <>الدفاتر مقفلة حتى <span className="nx-num">{formatDate(lock)}</span></> : "لا توجد فترة مقفلة"}</h2>
          <p className="text-sm text-neutral-600">
            {lock ? `أول يوم مفتوح: ${formatDate(new Date(lock.getTime() + DAY_MS))}. المستندات المتأخرة بتاريخ داخل الفترة (إيداع بنكي، إثبات تحويل، مسير قديم) تُقيَّد في أول يوم مفتوح، ويُصحَّح الخطأ بإشعار دائن أو قيد تسوية بتاريخ مفتوح.` : "كل الفترات مفتوحة للتعديل. يُنصح بإقفال كل شهر بعد تقديم إقرار ضريبة القيمة المضافة أو اعتماد القوائم."}
          </p>
          {sync.frozen > 0 && <p className="mt-1 flex items-center gap-1 text-sm text-amber-800"><AlertTriangle size={14} aria-hidden="true" /> {sync.frozen} مستند تغيّر بعد إقفال فترته ولم يُعدَّل قيده المجمّد (مثل تعديل اسم عميل في بيان القيد).</p>}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="card space-y-4 p-5 lg:col-span-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-bold text-navy-900">قائمة ما قبل الإقفال</h2>
              <p className="text-sm text-neutral-600">{monthLabel(month)} — حتى {formatDate(through)}</p>
            </div>
            <form method="get" className="flex items-end gap-2">
              <MonthField name="m" defaultValue={month} />
              <button className="btn-secondary">عرض</button>
            </form>
          </div>
          <ul className="space-y-2">
            {checks.map((c) => (
              <li key={c.label} className={`flex items-start gap-2 rounded-xl p-3 text-sm ring-1 ${c.ok ? "bg-emerald-50/60 ring-emerald-100" : "bg-amber-50 ring-amber-200"}`}>
                {c.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />}
                <span className="min-w-0 flex-1">
                  <span className="sr-only">{c.ok ? "مكتمل: " : "يحتاج مراجعة: "}</span>
                  {c.ok ? c.label : <Link href={c.href} prefetch={false} className="font-semibold text-amber-900 hover:underline">{c.label}</Link>}
                  {!c.ok && c.hint && <span className="block text-xs text-amber-800">{c.hint}</span>}
                </span>
              </li>
            ))}
          </ul>
          <dl className="grid grid-cols-3 gap-2 border-t border-neutral-100 pt-3 text-center text-xs">
            <div><dt className="text-neutral-500">فواتير صادرة ({inv._count})</dt><dd className="font-semibold">{formatSAR(inv._sum.subtotal ?? 0)}</dd><dd className="text-neutral-500">ضريبة {formatSAR(inv._sum.vatAmount ?? 0)}</dd></div>
            <div><dt className="text-neutral-500">تحصيلات ({pays._count})</dt><dd className="font-semibold">{formatSAR(pays._sum.amount ?? 0)}</dd></div>
            <div><dt className="text-neutral-500">مصروفات ({exps._count})</dt><dd className="font-semibold">{formatSAR(exps._sum.amount ?? 0)}</dd><dd className="text-neutral-500">ضريبة مدخلات {formatSAR(exps._sum.vatAmount ?? 0)}</dd></div>
          </dl>

          {manage && (closable ? (
            <ActionForm action={lockPeriod} submitLabel={`إقفال حتى ${formatDate(through)}`} tone="success" resetOnSuccess={false} className="space-y-3 border-t border-neutral-100 pt-4"
              confirm={`إقفال الدفاتر حتى ${formatDate(through)}؟ لن يمكن تعديل مستندات هذه الفترة إلا بفتحها من مدير النظام.`}>
              <input type="hidden" name="month" value={month} />
              {lock && nextMonth(monthKey(lock)) !== month && <p className="rounded-lg bg-sky-50 p-2 text-xs text-sky-900">سيُقفل أيضاً كل ما بين {formatDate(new Date(lock.getTime() + DAY_MS))} و{formatDate(through)}.</p>}
              <label className="block text-sm"><span className="mb-1 block text-neutral-700">ملاحظة (مثال: بعد تقديم إقرار الربع الرابع)</span><input name="note" maxLength={300} className="input" /></label>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirm" className="mt-1" required />
                <span>راجعت القائمة أعلاه{pending ? ` (${pending} بنود تحتاج مراجعة)` : ""} وأوافق على الإقفال.</span></label>
            </ActionForm>
          ) : (
            <p className="border-t border-neutral-100 pt-4 text-sm text-neutral-600">
              {through >= today ? "لا يُقفل الشهر قبل انتهائه." : `هذه الفترة مقفلة بالفعل.`} {lock && <Link href={`?m=${nextMonth(monthKey(lock))}`} prefetch={false} className="link">عرض الشهر التالي للإقفال</Link>}
            </p>
          ))}
        </section>

        <section className="card space-y-3 p-5 lg:col-span-2">
          <h2 className="font-bold text-navy-900">السجل</h2>
          {history.length === 0 ? <p className="text-sm text-neutral-500">لم تُقفل أي فترة بعد.</p> : (
            <ol className="space-y-2 text-sm">
              {history.map((h) => (
                <li key={h.id} className={`rounded-xl p-3 ring-1 ${h.releasedAt ? "bg-neutral-50 ring-neutral-200" : "ring-navy-100"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <b className="flex items-center gap-1 text-navy-900">{h.releasedAt ? <LockOpen size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />} حتى {formatDate(h.through)}</b>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] ring-1 ${h.releasedAt ? "bg-neutral-100 text-neutral-600 ring-neutral-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200"}`}>{h.releasedAt ? "فُتح" : "ساري"}</span>
                  </div>
                  <p className="text-xs text-neutral-500">أقفله {h.lockedBy.name} · {formatDateTime(h.createdAt)}</p>
                  {h.note && <p className="text-xs text-neutral-700">{h.note}</p>}
                  {h.releasedAt && <p className="mt-1 text-xs text-rose-800">فتحه {h.releasedBy?.name} · {formatDateTime(h.releasedAt)} — {h.releaseNote}</p>}
                  {user.isAdmin && latestActive?.id === h.id && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs font-semibold text-rose-700">فتح استثنائي…</summary>
                      <ActionForm action={releaseLock} submitLabel="فتح الفترة" tone="danger" className="mt-2 space-y-2" confirm="فتح الفترة يسمح بتعديل مستنداتها وقيودها. متابعة؟">
                        <input type="hidden" name="id" value={h.id} />
                        <input name="reason" required minLength={5} maxLength={300} placeholder="سبب الفتح (يُسجَّل ويُبلَّغ به مديرو الحسابات)" className="input" aria-label="سبب الفتح" />
                      </ActionForm>
                    </details>
                  )}
                </li>
              ))}
            </ol>
          )}
          <p className="text-xs text-neutral-500">الإقفال لمدير الحسابات، والفتح الاستثنائي لمدير النظام فقط ويُسجَّل بسببه.</p>
        </section>
      </div>
    </div>
  );
}
