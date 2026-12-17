// فاتورة مورد: التفاصيل، السداد على دفعات، المرفقات، الاستحقاق، والإلغاء
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import FilePicker from "@/components/ui/FilePicker";
import LockedChip from "@/components/ui/LockedChip";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { BILL_STATE_LABELS, BILL_STATE_STYLES, billBalance, billNumber, billState } from "@/lib/bills";
import { db } from "@/lib/db";
import { expenseNumber } from "@/lib/expenses";
import { formatDate, formatDateTime, formatSAR } from "@/lib/format";
import { METHOD_LABELS } from "@/lib/invoices";
import { isLocked, lockedThrough } from "@/lib/period-lock";
import { purchaseNumber } from "@/lib/purchases";
import { dateKey, riyadhToday } from "@/lib/time";
import { addBillPayment, attachBillFile, cancelBill, deleteBillPayment, updateBillTerms } from "../../bill-actions";

export const metadata = { title: "فاتورة مورد" };

export default async function BillPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSection("accounts");
  const { id } = await params;
  const b = await db.supplierBill.findUnique({
    where: { id },
    include: {
      supplier: { select: { id: true, name: true, iban: true, vatNumber: true } },
      payments: { orderBy: { paidOn: "asc" }, include: { createdBy: { select: { name: true } } } },
      documents: { select: { id: true, fileName: true } },
      expense: { select: { id: true, number: true } },
      purchase: { select: { id: true, number: true, title: true } },
      createdBy: { select: { name: true } },
    },
  });
  if (!b) notFound();
  const edit = can(user, "accounts", "EDIT"), manage = can(user, "accounts", "MANAGE");
  const today = riyadhToday();
  const lock = await lockedThrough();
  const st = billState(b, today);
  const bal = billBalance(b);
  const open = b.status === "OPEN";

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${billNumber(b.number)} — ${b.supplier.name}`}
        subtitle={b.description}
        crumbs={[{ label: "الحسابات", href: "/accounts/invoices" }, { label: "فواتير الموردين", href: "/accounts/bills" }, { label: billNumber(b.number) }]}
        actions={<Badge className={BILL_STATE_STYLES[st]}>{BILL_STATE_LABELS[st]}</Badge>}
      />

      <div className="grid gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <div className="space-y-6 lg:col-span-2">
          <section className="card p-5">
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {([
                ["المورد", <Link key="s" prefetch={false} href={`/admin-affairs/procurement/suppliers/${b.supplier.id}`} className="link">{b.supplier.name}</Link>],
                ["رقم فاتورة المورد", <span key="r" dir="ltr">{b.supplierRef}</span>],
                ["الفئة", b.category],
                ["تاريخ الفاتورة", formatDate(b.billDate)],
                ["الاستحقاق", <span key="d" className={st === "overdue" ? "font-semibold text-rose-700" : ""}>{formatDate(b.dueDate)}</span>],
                ["المبلغ شامل الضريبة", <span key="a" className="tabular-nums">{formatSAR(Number(b.amount))}</span>],
                ["ضريبة المدخلات", <span key="v" className="tabular-nums">{formatSAR(Number(b.vatAmount))}</span>],
                ["الرقم الضريبي للمورد", b.supplierVat && <span key="sv" dir="ltr">{b.supplierVat}</span>],
                ["آيبان المورد", b.supplier.iban && <span key="i" dir="ltr" className="font-mono text-sm">{b.supplier.iban}</span>],
                ["المصروف المسجّل", b.expense && <Link key="e" prefetch={false} href={`/accounts/expenses/${b.expense.id}`} className="link">{expenseNumber(b.expense.number)}</Link>],
                ["طلب الشراء", b.purchase && <Link key="p" prefetch={false} href={`/admin-affairs/procurement/${b.purchase.id}`} className="link">{purchaseNumber(b.purchase.number)} — {b.purchase.title}</Link>],
                ["سجّلها", `${b.createdBy.name} — ${formatDateTime(b.createdAt)}`],
              ] as [string, React.ReactNode][]).map(([k, v]) => (
                <div key={k}><dt className="text-xs text-neutral-500">{k}</dt><dd className="break-words font-medium">{v || "—"}</dd></div>
              ))}
            </dl>
            {b.notes && <p className="mt-4 border-t border-neutral-100 pt-4 text-sm text-neutral-600">{b.notes}</p>}
            {b.status === "CANCELLED" && <p className="mt-4 rounded-lg bg-neutral-100 p-3 text-sm text-neutral-700">ملغاة: {b.cancelReason}</p>}
            {b.documents.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-3 border-t border-neutral-100 pt-4 text-sm">
                {b.documents.map((d) => <a key={d.id} href={`/api/files/${d.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-navy-700 hover:underline"><FileText size={14} aria-hidden="true" /> {d.fileName}</a>)}
              </div>
            )}
          </section>

          <section className="card overflow-x-auto">
            <h2 className="border-b border-neutral-100 p-4 font-bold text-navy-900">الدفعات</h2>
            <table className="table min-w-[560px]">
              <thead><tr><th>التاريخ</th><th>المبلغ</th><th>الطريقة</th><th>المرجع</th><th>سجّلها</th><th></th></tr></thead>
              <tbody>
                {b.payments.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-neutral-500">لم يُسدَّد شيء بعد</td></tr>}
                {b.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="tabular-nums">{formatDate(p.paidOn)}</td>
                    <td className="tabular-nums font-semibold">{formatSAR(Number(p.amount))}</td>
                    <td>{METHOD_LABELS[p.method]}</td>
                    <td dir="ltr" className="text-right">{p.reference ?? "—"}</td>
                    <td className="text-xs text-neutral-500">{p.createdBy.name}</td>
                    <td>{manage && (isLocked(lock, p.paidOn) ? <LockedChip /> : <ConfirmForm action={deleteBillPayment} fields={{ id: p.id }} confirm="حذف هذه الدفعة؟" label="حذف" />)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        <div className="space-y-4">
          <section className="card space-y-2 p-5">
            <div className="flex justify-between text-sm"><span className="text-neutral-600">المبلغ</span><span className="tabular-nums">{formatSAR(Number(b.amount))}</span></div>
            <div className="flex justify-between text-sm"><span className="text-neutral-600">المسدد</span><span className="tabular-nums text-emerald-700">{formatSAR(Number(b.paid))}</span></div>
            <div className="flex justify-between border-t border-neutral-100 pt-2 font-bold"><span>المتبقي</span><span className="tabular-nums">{open ? formatSAR(bal) : "—"}</span></div>
          </section>
          {open && edit && bal > 0 && (
            <section className="card p-5">
              <h2 className="mb-3 font-bold text-navy-900">تسجيل سداد</h2>
              <ActionForm action={addBillPayment} submitLabel="تسجيل الدفعة">
                <input type="hidden" name="billId" value={b.id} />
                <div className="space-y-3">
                  <Field label="المبلغ (ر.س) *"><input name="amount" required inputMode="decimal" dir="ltr" className="input" defaultValue={bal.toFixed(2)} /></Field>
                  <Field label="تاريخ السداد *"><DateField name="paidOn" defaultValue={dateKey(today)} required /></Field>
                  <Field label="الطريقة">
                    <select name="method" className="input" defaultValue="BANK_TRANSFER">
                      {Object.entries(METHOD_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                  </Field>
                  <Field label="المرجع (رقم الحوالة أو الشيك)"><input name="reference" dir="auto" className="input" /></Field>
                </div>
              </ActionForm>
            </section>
          )}
          {open && edit && (
            <Collapsible label="الاستحقاق والملاحظات">
              <ActionForm action={updateBillTerms} submitLabel="حفظ" resetOnSuccess={false}>
                <input type="hidden" name="id" value={b.id} />
                <div className="space-y-3">
                  <Field label="تاريخ الاستحقاق"><DateField name="dueDate" defaultValue={dateKey(b.dueDate)} required /></Field>
                  <Field label="ملاحظات"><input name="notes" className="input" defaultValue={b.notes ?? ""} /></Field>
                </div>
              </ActionForm>
            </Collapsible>
          )}
          {edit && (
            <Collapsible label="إرفاق ملف">
              <ActionForm action={attachBillFile} submitLabel="إرفاق">
                <input type="hidden" name="id" value={b.id} />
                <FieldGrid><Field label="الملف (PDF أو صورة)" wide><FilePicker name="file" accept="application/pdf,image/*" label="اختيار الملف" /></Field></FieldGrid>
              </ActionForm>
            </Collapsible>
          )}
          {open && manage && b.payments.length === 0 && (
            isLocked(lock, b.billDate) ? <p className="text-xs text-neutral-500"><LockedChip /> لا تُلغى — صحّحها بإشعار دائن من المورد.</p> : (
              <Collapsible label="إلغاء الفاتورة">
                <ActionForm action={cancelBill} submitLabel="إلغاء الفاتورة" confirm="إلغاء الفاتورة وحذف مصروفها المسجّل؟">
                  <input type="hidden" name="id" value={b.id} />
                  <Field label="السبب *"><input name="reason" required className="input" placeholder="مثال: سُجّلت مرتين" /></Field>
                </ActionForm>
              </Collapsible>
            )
          )}
        </div>
      </div>
    </div>
  );
}
