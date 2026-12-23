import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import ConfirmForm from "@/components/ui/ConfirmForm";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import LockedChip from "@/components/ui/LockedChip";
import { billNumber } from "@/lib/bills";
import { isLocked, lockedThrough } from "@/lib/period-lock";
import { db } from "@/lib/db";
import { expenseNumber } from "@/lib/expenses";
import { dateInputValue, formatDateTime, txNumber } from "@/lib/format";
import { pendingDeletionIds } from "@/lib/deletion";
import { deleteExpense, deleteExpenseReceipt, updateExpense } from "../../expense-actions";
import ExpenseFields from "../ExpenseFields";
import { assetNumber } from "@/lib/assets";

export default async function ExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSection("accounts");
  const { id } = await params;
  const [e, suppliers, assets, centers] = await Promise.all([
    db.expense.findUnique({ where: { id }, include: { receipts: { orderBy: { createdAt: "asc" } }, transaction: { select: { id: true, number: true } }, createdBy: { select: { name: true } }, bill: { select: { id: true, number: true } }, pettySpend: { select: { fundId: true } } } }),
    db.supplier.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.asset.findMany({ where: { OR: [{ status: { notIn: ["RETIRED", "LOST"] } }, { expenses: { some: { id } } }] }, select: { id: true, number: true, name: true }, orderBy: { number: "asc" } }),
    db.costCenter.findMany({ where: { OR: [{ active: true }, { expenses: { some: { id } } }] }, select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
  ]);
  if (!e) notFound();
  const locked = isLocked(await lockedThrough(), e.date);
  const linked = !!(e.bill || e.pettySpend); // مصروف من فاتورة مورد أو من العهدة: يُصحَّح من مصدره
  const edit = can(user, "accounts", "EDIT") && !locked && !linked;
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title={`مصروف ${expenseNumber(e.number)}`} crumbs={[{ label: "المصروفات", href: "/accounts/expenses" }, { label: expenseNumber(e.number) }]} />
      <p className="text-xs text-neutral-500">سجّله {e.createdBy.name} {formatDateTime(e.createdAt)}{e.transaction && <> — على المعاملة <Link href={`/requests/all/${e.transaction.id}`} className="link" dir="ltr">{txNumber(e.transaction.number)}</Link></>}</p>
      {e.receipts.length > 0 && (
        <div className="card space-y-2 p-5">
          <h2 className="font-semibold">الإيصالات</h2>
          {e.receipts.map((r) => (
            <div key={r.id} className="flex items-center gap-3 text-sm">
              <a href={`/api/files/${r.id}`} target="_blank" rel="noopener" className="link flex items-center gap-1"><FileText size={14} /> {r.fileName}</a>
              {edit && <ConfirmForm action={deleteExpenseReceipt} fields={{ docId: r.id }} confirm="حذف هذا الإيصال؟" label="حذف" className="text-xs text-rose-700 hover:underline" />}
            </div>
          ))}
        </div>
      )}
      <div className="card p-5">
        {edit ? (
          <ActionForm action={updateExpense} submitLabel="حفظ التعديلات" resetOnSuccess={false}>
            <ExpenseFields suppliers={suppliers} centers={centers} assets={assets.map((a) => ({ id: a.id, label: `${assetNumber(a.number)} — ${a.name}` }))} draft={{
              id: e.id, date: dateInputValue(e.date), category: e.category, description: e.description, payee: e.payee, supplierId: e.supplierId,
              amount: String(e.amount), vatAmount: Number(e.vatAmount) ? String(e.vatAmount) : "", supplierVat: e.supplierVat, invoiceRef: e.invoiceRef,
              method: e.method, transactionNo: e.transaction ? txNumber(e.transaction.number) : "", notes: e.notes, assetId: e.assetId, costCenterId: e.costCenterId,
            }} />
          </ActionForm>
        ) : <p className="text-sm">{e.description}</p>}
      </div>
      {e.bill && <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-800">مسجّل من فاتورة المورد الآجلة <Link prefetch={false} href={`/accounts/bills/${e.bill.id}`} className="link" dir="ltr">{billNumber(e.bill.number)}</Link> — يُسدَّد ويُصحَّح من صفحة الفاتورة.</p>}
      {e.pettySpend && <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-800">مسجّل من <Link prefetch={false} href={`/accounts/petty-cash/${e.pettySpend.fundId}`} className="link">العهدة النقدية</Link> — يُصحَّح بالتراجع عن اعتماده من صفحة العهدة.</p>}
      {locked && <p className="flex items-center gap-2 text-sm text-neutral-600"><LockedChip /> المصروف مؤرخ داخل فترة محاسبية مقفلة — لا يُعدَّل ولا يُحذف. للتصحيح سجّل مصروفاً أو قيد تسوية بتاريخ مفتوح.</p>}
      {can(user, "accounts", "MANAGE") && !locked && !linked && ((await pendingDeletionIds("expense", [e.id])).has(e.id)
        ? <Link href="/approvals/deletions" prefetch={false} className="del-pending">طلب حذف هذا المصروف بانتظار موافقة شخص ثانٍ</Link>
        : <ConfirmForm action={deleteExpense} fields={{ id: e.id }} confirm="طلب حذف هذا المصروف؟ (يحتاج موافقة شخص ثانٍ)" label="حذف المصروف" />)}
    </div>
  );
}
