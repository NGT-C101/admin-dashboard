import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageCircle, Printer } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import LockedChip from "@/components/ui/LockedChip";
import { isLocked, lockedThrough } from "@/lib/period-lock";
import { whatsappLink } from "@/lib/clients";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { dateInputValue, formatDate, formatDateTime, formatSAR, txNumber } from "@/lib/format";
import { formatIban } from "@/lib/hr";
import { KIND_LABELS, METHOD_LABELS, VIEW_LABELS, VIEW_STYLES, balanceOf, invoiceNumber, invoiceView, num, type PartySnapshot } from "@/lib/invoices";
import { dateKey, riyadhToday } from "@/lib/time";
import { loadQuoteOptions } from "../../../requests/quotes/options";
import { addPayment, createCreditNote, createDebitNote, deleteInvoice, deletePayment, issueInvoice, retryZatca, updateInvoice } from "../../invoice-actions";
import EmailSend from "@/components/EmailSend";
import { emailReady, validEmail } from "@/lib/messaging";
import { emailInvoice } from "../../email-actions";
import { ZATCA_STATUS_LABELS, ZATCA_STATUS_STYLES } from "@/lib/zatca";
import InvoiceFields from "../InvoiceFields";
import { createPlan, deletePlan, moveInstallment } from "../../installment-actions";
import { EVERY_LABELS, INST_LABELS, INST_STYLES, allocate, planNet, planStatus, planSum } from "@/lib/installments";

const ONLINE_LABELS = { INITIATED: "بانتظار العميل", PAID: "مدفوعة", FAILED: "لم تكتمل", EXPIRED: "انتهت" } as const;
const ONLINE_TONE = {
  INITIATED: "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200", PAID: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200",
  FAILED: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200", EXPIRED: "bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300",
} as const;

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSection("accounts");
  const lock = await lockedThrough();
  const { id } = await params;
  const inv = await db.invoice.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, name: true, phone: true, email: true } },
      company: { select: { id: true, name: true, vatNumber: true } },
      transaction: { select: { id: true, number: true, title: true } },
      quote: { select: { id: true, number: true } },
      contract: { select: { id: true, title: true } },
      original: { select: { id: true, number: true, kind: true } },
      creditNotes: { select: { id: true, number: true, kind: true, total: true, reason: true, issueDate: true }, orderBy: { number: "asc" } },
      items: { orderBy: { order: "asc" } },
      payments: { include: { receivedBy: { select: { name: true } }, bankLine: { select: { id: true } }, online: { select: { id: true } } }, orderBy: { paidOn: "asc" } },
      onlinePayments: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, amount: true, status: true, note: true, createdAt: true, paidAt: true } },
      installments: { orderBy: { seq: "asc" } },
      createdBy: { select: { name: true } }, issuedBy: { select: { name: true } },
    },
  });
  if (!inv) notFound();
  const today = riyadhToday();
  const v = invoiceView(inv, today);
  const bal = balanceOf(inv);
  const no = invoiceNumber(inv.kind, inv.number);
  const draft = inv.status === "DRAFT";
  const edit = can(user, "accounts", "EDIT"), manage = can(user, "accounts", "MANAGE");
  const isInv = inv.kind === "INVOICE";
  const profile = await getCompanyProfile();
  const opts = draft && edit ? await loadQuoteOptions(inv.clientId) : null;
  const buyer = inv.buyer as PartySnapshot | null;
  const plan = allocate(inv.installments, inv.paid, today);
  const planInfo = planStatus(plan);
  const planOff = plan.length > 0 && Math.abs(planSum(inv.installments) - planNet(inv)) > 0.004;

  const wa = whatsappLink(inv.client.phone);
  const waText = isInv && !draft ? [
    "السلام عليكم ورحمة الله وبركاته،",
    `نرفق لكم الفاتورة الضريبية رقم ${no} بتاريخ ${formatDate(inv.issueDate)} بمبلغ ${formatSAR(inv.total)} شاملة ضريبة القيمة المضافة${bal > 0 && bal < num(inv.total) ? `، والمتبقي منها ${formatSAR(bal)}` : ""}.`,
    bal > 0 ? (planInfo.next || planInfo.overdue
      ? [planInfo.overdue ? `أقساط متأخرة: ${formatSAR(planInfo.overdue)}.` : "", planInfo.next ? `القسط القادم (${planInfo.next.seq}): ${formatSAR(planInfo.next.remaining)} بتاريخ ${formatDate(planInfo.next.dueOn)}.` : ""].filter(Boolean).join(" ")
      : `تاريخ الاستحقاق: ${formatDate(inv.dueDate)}.`) : "تم سداد الفاتورة بالكامل، شاكرين لكم.",
    bal > 0 && profile.iban ? `الحساب البنكي: ${profile.bankName ? `${profile.bankName} — ` : ""}${formatIban(profile.iban)} (يرجى ذكر رقم الفاتورة في وصف التحويل).` : "",
    `مع خالص التحية، ${profile.legalName || ""}`.trim(),
  ].filter(Boolean).join("\n") : "";

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${KIND_LABELS[inv.kind]} ${draft ? "(مسودة)" : no}`}
        crumbs={[{ label: "الفواتير", href: "/accounts/invoices" }, { label: no }]}
        actions={<div className="flex flex-wrap items-center gap-2">
          <Badge className={VIEW_STYLES[v]}>{VIEW_LABELS[v]}</Badge>
          {planInfo.overdue > 0 && bal > 0 && <Badge className={INST_STYLES.OVERDUE}>قسط متأخر {formatSAR(planInfo.overdue)}</Badge>}
          {!draft && <Link href={`/accounts/invoices/${inv.id}/print`} className="btn-secondary"><Printer size={16} /> طباعة / PDF</Link>}
          {inv.zatcaStatus && <Badge className={ZATCA_STATUS_STYLES[inv.zatcaStatus]}>{ZATCA_STATUS_LABELS[inv.zatcaStatus]}</Badge>}
          {wa && waText && inv.zatcaStatus !== "PENDING" && <a href={`${wa}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer" className="btn-secondary"><MessageCircle size={16} /> إرسال للعميل</a>}
          {!draft && edit && <EmailSend action={emailInvoice} name="id" value={inv.id} disabledReason={!emailReady() ? "الإيميل غير مفعّل — من الإعدادات ← التواصل مع العملاء" : !validEmail(inv.client.email) ? "لا يوجد إيميل للعميل" : null} />}
        </div>}
      />

      <div className="card grid gap-4 p-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div><div className="text-neutral-500">العميل</div><Link href={`/clients/directory/${inv.client.id}`} className="link font-semibold">{inv.client.name}</Link></div>
        <div><div className="text-neutral-500">الشركة (المشتري)</div><b>{buyer?.name ?? inv.company.name}</b>{(buyer?.vat ?? inv.company.vatNumber) && <div className="text-xs" dir="ltr">VAT {buyer?.vat ?? inv.company.vatNumber}</div>}</div>
        <div><div className="text-neutral-500">المعاملة</div>{inv.transaction ? <Link href={`/requests/all/${inv.transaction.id}`} className="link"><span dir="ltr">{txNumber(inv.transaction.number)}</span> — {inv.transaction.title}</Link> : "—"}</div>
        {inv.original
          ? <div><div className="text-neutral-500">على الفاتورة</div><Link href={`/accounts/invoices/${inv.original.id}`} className="link font-semibold" dir="ltr">{invoiceNumber(inv.original.kind, inv.original.number)}</Link></div>
          : <div><div className="text-neutral-500">الاستحقاق</div><b className={v === "OVERDUE" ? "text-rose-700" : ""}>{formatDate(inv.dueDate)}</b></div>}
        <div><div className="text-neutral-500">تاريخ الإصدار</div>{draft ? "—" : formatDate(inv.issueDate)}</div>
        <div><div className="text-neutral-500">الإجمالي شامل الضريبة</div><b className="text-base">{formatSAR(inv.total)}</b></div>
        {isInv && !draft && <div><div className="text-neutral-500">المدفوع</div>{formatSAR(inv.paid)}{num(inv.credited) > 0 && <div className="text-xs text-violet-700">مخصوم بإشعارات دائنة: {formatSAR(inv.credited)}</div>}{num(inv.debited) > 0 && <div className="text-xs text-orange-700">مضاف بإشعارات مدينة: {formatSAR(inv.debited)}</div>}</div>}
        {isInv && !draft && <div><div className="text-neutral-500">المتبقي</div><b className={`text-base ${bal > 0 ? "text-rose-700" : "text-emerald-700"}`}>{formatSAR(Math.max(bal, 0))}</b>{bal < 0 && <div className="text-xs text-emerald-700">رصيد دائن للعميل: {formatSAR(-bal)}</div>}</div>}
        {inv.reason && <div className="sm:col-span-2 lg:col-span-4"><div className="text-neutral-500">سبب الإشعار</div>{inv.reason}</div>}
        <div className="text-xs text-neutral-500 sm:col-span-2 lg:col-span-4">
          أنشأها {inv.createdBy.name} {formatDateTime(inv.createdAt)}{inv.issuedBy && inv.issuedAt ? ` — أصدرها ${inv.issuedBy.name} ${formatDateTime(inv.issuedAt)}` : ""}
          {inv.quote && <> — من <Link href={`/requests/quotes/${inv.quote.id}`} className="link">عرض السعر</Link></>}
          {inv.contract && <> — من العقد <Link href={`/clients/contracts/${inv.contract.id}`} className="link">{inv.contract.title}</Link>{inv.period ? ` (${inv.period})` : ""}</>}
        </div>
      </div>

      {inv.zatcaStatus && (() => {
        const msgs = (Array.isArray(inv.zatcaMessages) ? inv.zatcaMessages : []) as { type?: string; code?: string; message?: string }[];
        return (
          <div className={`card space-y-3 p-5 text-sm ${inv.zatcaStatus === "CLEARED" ? "" : "ring-1 ring-amber-200"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">منصة «فاتورة»</h2>
              <div className="flex flex-wrap items-center gap-2">
                {inv.zatcaXml && !draft && <a href={`/api/accounts/invoices/${inv.id}/xml`} className="btn-secondary">تنزيل XML</a>}
                {inv.zatcaStatus === "PENDING" && !draft && edit && (
                  <ActionForm action={retryZatca} submitLabel="إعادة الإرسال الآن" resetOnSuccess={false}><input type="hidden" name="id" value={inv.id} /></ActionForm>
                )}
              </div>
            </div>
            <p className="text-neutral-600">
              {inv.zatcaStatus === "CLEARED" && <>اعتمدت الهيئة المستند{inv.zatcaAt ? ` ${formatDateTime(inv.zatcaAt)}` : ""}، ورمز QR في النسخة المطبوعة هو رمز الهيئة.</>}
              {inv.zatcaStatus === "PENDING" && <>صدر المستند ولم يصل اعتماد الهيئة بعد — يُعاد الإرسال تلقائياً يومياً. لا يُسلَّم للعميل قبل الاعتماد.</>}
              {inv.zatcaStatus === "REJECTED" && (draft ? <>رفضت الهيئة آخر محاولة إصدار وأُعيدت الفاتورة مسودة — صحّح البيانات المذكورة أدناه ثم أصدرها من جديد.</> : <>رفضت الهيئة المستند. صحّح البيانات ثم أصدر إشعاراً دائناً وفاتورة جديدة.</>)}
              {inv.zatcaIcv ? <span className="text-xs text-neutral-500"> (العدّاد {inv.zatcaIcv})</span> : null}
            </p>
            {msgs.length > 0 && (
              <ul className="space-y-1">
                {msgs.map((m, k) => (
                  <li key={k} className={m.type === "WARNING" ? "text-amber-800" : "text-rose-700"}>
                    {m.type === "WARNING" ? "تحذير" : "خطأ"}{m.code ? <span dir="ltr"> [{m.code}]</span> : null}: {m.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })()}

      {draft && edit && opts ? (
        <>
          <div className="card space-y-4 p-5">
            <h2 className="font-semibold">إصدار الفاتورة</h2>
            <p className="text-sm text-neutral-600">بعد الإصدار تأخذ الفاتورة رقماً تسلسلياً ثابتاً ولا يمكن تعديلها أو حذفها؛ أي تصحيح يكون بإشعار دائن. احفظ تعديلاتك أولاً.</p>
            <ActionForm action={issueInvoice} submitLabel="إصدار الفاتورة" confirm="إصدار الفاتورة نهائياً برقم تسلسلي؟ لا يمكن تعديلها بعد ذلك." resetOnSuccess={false}>
              <input type="hidden" name="id" value={inv.id} />
            </ActionForm>
          </div>
          <div className="card p-5">
            <h2 className="mb-4 font-semibold">تعديل المسودة</h2>
            <ActionForm action={updateInvoice} submitLabel="حفظ التعديلات" resetOnSuccess={false}>
              <InvoiceFields clients={opts.clients} services={opts.services} special={opts.special} draft={{
                id: inv.id, clientId: inv.clientId, companyId: inv.companyId, transactionId: inv.transactionId, quoteId: inv.quoteId, notes: inv.notes,
                dueDate: dateInputValue(inv.dueDate), supplyDate: inv.supplyDate ? dateInputValue(inv.supplyDate) : null,
                items: inv.items.map((i) => ({ description: i.description, quantity: String(i.quantity), unitPrice: String(i.unitPrice), serviceTypeId: i.serviceTypeId })),
              }} />
            </ActionForm>
          </div>
          <ConfirmForm action={deleteInvoice} fields={{ id: inv.id }} confirm="حذف هذه المسودة؟" label="حذف المسودة" />
        </>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table min-w-[640px]">
            <thead><tr><th>#</th><th>الوصف</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي قبل الضريبة</th></tr></thead>
            <tbody>
              {inv.items.map((it, i) => (
                <tr key={it.id}><td>{i + 1}</td><td>{it.description}</td><td>{num(it.quantity)}</td><td className="whitespace-nowrap">{formatSAR(it.unitPrice)}</td><td className="whitespace-nowrap font-semibold">{formatSAR(it.lineTotal)}</td></tr>
              ))}
            </tbody>
            <tfoot className="text-sm">
              <tr><td colSpan={4} className="text-left">الإجمالي قبل الضريبة</td><td>{formatSAR(inv.subtotal)}</td></tr>
              <tr><td colSpan={4} className="text-left">ضريبة القيمة المضافة ({num(inv.vatRate)}%)</td><td>{formatSAR(inv.vatAmount)}</td></tr>
              <tr className="font-bold"><td colSpan={4} className="text-left">الإجمالي شامل الضريبة</td><td>{formatSAR(inv.total)}</td></tr>
            </tfoot>
          </table>
        </div>
      )}

      {isInv && !draft && (
        <div className="card space-y-4 p-5">
          <h2 className="font-semibold">الدفعات</h2>
          {inv.payments.length === 0 ? <p className="text-sm text-neutral-500">لم تُسجَّل دفعات بعد.</p> : (
            <table className="table">
              <thead><tr><th>التاريخ</th><th>المبلغ</th><th>الطريقة</th><th>المرجع</th><th>سجّلها</th><th></th></tr></thead>
              <tbody>
                {inv.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="whitespace-nowrap">{formatDate(p.paidOn)}</td>
                    <td className="whitespace-nowrap font-semibold">{formatSAR(p.amount)}</td>
                    <td>{METHOD_LABELS[p.method]}</td>
                    <td>{p.reference ?? "—"}{p.notes && <div className="text-xs text-neutral-500">{p.notes}</div>}{p.bankLine && <div className="text-xs text-emerald-700">مطابقة من كشف البنك</div>}</td>
                    <td>{p.online ? <span className="text-xs text-emerald-700">العميل إلكترونياً</span> : p.receivedBy.name}</td>
                    <td>{isLocked(lock, p.paidOn) ? <LockedChip /> : manage && <ConfirmForm action={deletePayment} fields={{ paymentId: p.id }} confirm="حذف هذه الدفعة؟ سيزيد المتبقي على الفاتورة." label="حذف" className="text-xs text-rose-700 hover:underline" />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {inv.onlinePayments.length > 0 && (
            <div className="space-y-1 text-sm">
              <h3 className="text-xs font-semibold text-neutral-500">محاولات الدفع الإلكتروني من البوابة</h3>
              {inv.onlinePayments.map((o) => (
                <div key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-neutral-50 px-3 py-1.5 dark:bg-white/5">
                  <span className="tabular-nums">{formatDateTime(o.createdAt)}</span>
                  <b className="tabular-nums">{formatSAR(o.amount)}</b>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${ONLINE_TONE[o.status]}`}>{ONLINE_LABELS[o.status]}</span>
                  {o.note && <span className="text-xs text-amber-800 dark:text-amber-300">{o.note}</span>}
                </div>
              ))}
            </div>
          )}
          {edit && bal > 0 && (
            <ActionForm action={addPayment} submitLabel="تسجيل الدفعة">
              <input type="hidden" name="id" value={inv.id} />
              <FieldGrid>
                <Field label="المبلغ المستلم (ر.س) *"><input name="amount" required inputMode="decimal" dir="ltr" defaultValue={bal.toFixed(2)} className="input" /></Field>
                <Field label="تاريخ الدفع *"><DateField name="paidOn" defaultValue={dateKey(today)} required /></Field>
                <Field label="طريقة الدفع">
                  <select name="method" className="input" defaultValue="BANK_TRANSFER">
                    {Object.entries(METHOD_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </Field>
                <Field label="رقم الحوالة / الإيصال"><input name="reference" className="input" dir="auto" /></Field>
                <Field label="ملاحظات" wide><input name="notes" className="input" /></Field>
              </FieldGrid>
            </ActionForm>
          )}
        </div>
      )}

      {isInv && !draft && (plan.length > 0 || (edit && bal > 0)) && (
        <div className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">خطة السداد بالأقساط</h2>
            {plan.length > 0 && edit && <ConfirmForm action={deletePlan} fields={{ id: inv.id }} confirm="حذف خطة السداد؟ تبقى الدفعات المسجلة كما هي." label="حذف الخطة" className="text-xs text-rose-700 hover:underline" />}
          </div>
          {planOff && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 ring-1 ring-amber-200">مجموع الأقساط ({formatSAR(planSum(inv.installments))}) لا يساوي صافي الفاتورة بعد الإشعارات ({formatSAR(planNet(inv))}) — احذف الخطة وأنشئها من جديد.</p>}
          {plan.length > 0 ? (
            <>
              <div className="flex flex-wrap gap-4 text-sm">
                {planInfo.overdue > 0 && <span className="font-semibold text-rose-700">متأخر: {formatSAR(planInfo.overdue)}</span>}
                {planInfo.next && <span>القسط القادم: <b>{formatSAR(planInfo.next.remaining)}</b> في {formatDate(planInfo.next.dueOn)}</span>}
              </div>
              <div className="overflow-x-auto">
                <table className="table min-w-[560px]">
                  <thead><tr><th>القسط</th><th>الموعد</th><th>المبلغ</th><th>المسدد منه</th><th>المتبقي</th><th>الحالة</th>{edit && <th>تغيير الموعد</th>}</tr></thead>
                  <tbody>
                    {plan.map((r) => (
                      <tr key={r.id}>
                        <td>{r.seq}</td>
                        <td className="whitespace-nowrap">{formatDate(r.dueOn)}</td>
                        <td className="whitespace-nowrap">{formatSAR(r.amount)}</td>
                        <td className="whitespace-nowrap">{formatSAR(r.paidPart)}</td>
                        <td className="whitespace-nowrap font-semibold">{formatSAR(r.remaining)}</td>
                        <td><Badge className={INST_STYLES[r.state]}>{INST_LABELS[r.state]}</Badge></td>
                        {edit && <td>{r.remaining > 0 && (
                          <ActionForm action={moveInstallment} submitLabel="نقل" resetOnSuccess={false} className="flex items-center gap-2">
                            <input type="hidden" name="installmentId" value={r.id} />
                            <DateField name="dueOn" defaultValue={dateKey(r.dueOn)} required />
                          </ActionForm>
                        )}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <Collapsible label="تقسيط المتبقي على العميل">
              <ActionForm action={createPlan} submitLabel="إنشاء خطة السداد" confirm="إنشاء خطة سداد بالأقساط لهذه الفاتورة؟ سيصبح تاريخ استحقاقها موعد آخر قسط.">
                <input type="hidden" name="id" value={inv.id} />
                <FieldGrid>
                  <Field label="عدد الأقساط *"><input name="count" type="number" min={2} max={36} defaultValue={3} required className="input" dir="ltr" /></Field>
                  <Field label="موعد القسط الأول *"><DateField name="firstDue" defaultValue={dateKey(today)} required /></Field>
                  <Field label="التكرار">
                    <select name="every" className="input" defaultValue="month">
                      {Object.entries(EVERY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                  </Field>
                  <Field label="دفعة أولى مختلفة (اختياري)"><input name="down" inputMode="decimal" dir="ltr" className="input" placeholder="0.00" /></Field>
                </FieldGrid>
                <p className="text-xs text-neutral-500">الأقساط متساوية على صافي الفاتورة ({formatSAR(planNet(inv))})، والمدفوع حتى الآن ({formatSAR(inv.paid)}) يُحسب من القسط الأول. يصلك تنبيه قبل كل قسط بثلاثة أيام وعند تأخره.</p>
              </ActionForm>
            </Collapsible>
          )}
        </div>
      )}

      {isInv && !draft && (inv.creditNotes.length > 0 || manage) && (
        <div className="card space-y-3 p-5">
          <h2 className="font-semibold">الإشعارات الدائنة والمدينة</h2>
          {inv.creditNotes.map((c) => (
            <p key={c.id} className="text-sm">
              <Badge className={VIEW_STYLES[c.kind === "DEBIT_NOTE" ? "DEBIT_NOTE" : "CREDIT_NOTE"]}>{KIND_LABELS[c.kind]}</Badge>{" "}
              <Link href={`/accounts/invoices/${c.id}`} className="link font-semibold" dir="ltr">{invoiceNumber(c.kind, c.number)}</Link> — {formatDate(c.issueDate)} — {c.kind === "DEBIT_NOTE" ? "+" : "−"}{formatSAR(c.total)} — {c.reason}
            </p>
          ))}
          {manage && (!inv.zatcaStatus || inv.zatcaStatus === "CLEARED") && (
            <Collapsible label="إصدار إشعار مدين (مبلغ إضافي على الفاتورة)">
              <ActionForm action={createDebitNote} submitLabel="إصدار الإشعار المدين" confirm="إصدار إشعار مدين نهائي يُضاف إلى المتبقي على هذه الفاتورة؟">
                <input type="hidden" name="id" value={inv.id} />
                <FieldGrid>
                  <Field label="البند الإضافي *" wide><input name="description" required className="input" placeholder="مثال: رسوم خدمة إضافية — تعديل مهنة" /></Field>
                  <Field label="المبلغ قبل الضريبة *"><input name="amount" required inputMode="decimal" dir="ltr" className="input" placeholder="0.00" /></Field>
                  <Field label="السبب *"><input name="reason" required minLength={5} className="input" placeholder="مثال: خدمة إضافية بطلب العميل" /></Field>
                </FieldGrid>
              </ActionForm>
            </Collapsible>
          )}
          {manage && num(inv.total) + num(inv.debited) - num(inv.credited) > 0 && (!inv.zatcaStatus || inv.zatcaStatus === "CLEARED") && (
            <Collapsible label="إصدار إشعار دائن (إلغاء أو تخفيض)">
              <ActionForm action={createCreditNote} submitLabel="إصدار الإشعار الدائن" confirm="إصدار إشعار دائن نهائي على هذه الفاتورة؟">
                <input type="hidden" name="id" value={inv.id} />
                <FieldGrid>
                  <Field label="النوع">
                    <select name="mode" className="input" defaultValue="full">
                      <option value="full">إلغاء كامل المتبقي من الفاتورة</option>
                      <option value="amount">تخفيض بمبلغ محدد</option>
                    </select>
                  </Field>
                  <Field label="مبلغ التخفيض قبل الضريبة (للتخفيض فقط)"><input name="amount" inputMode="decimal" dir="ltr" className="input" placeholder="0.00" /></Field>
                  <Field label="السبب *" wide><input name="reason" required minLength={5} className="input" placeholder="مثال: إلغاء الخدمة بطلب العميل / خطأ في السعر" /></Field>
                </FieldGrid>
              </ActionForm>
            </Collapsible>
          )}
        </div>
      )}
    </div>
  );
}
