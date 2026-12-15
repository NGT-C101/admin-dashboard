// بطاقة «الفوترة» في صفحة المعاملة (لمن يرى الحسابات): فواتير المعاملة وحالتها وزر الإنشاء
import Link from "next/link";
import { Receipt } from "lucide-react";
import Badge from "@/components/ui/Badge";
import { db } from "@/lib/db";
import { formatSAR } from "@/lib/format";
import { VIEW_LABELS, VIEW_STYLES, balanceOf, invoiceNumber, invoiceView } from "@/lib/invoices";
import { riyadhToday } from "@/lib/time";
import { txInvoiceDraft } from "@/lib/tx-invoice";
import TxInvoiceQuick from "./TxInvoiceQuick";

export default async function TxInvoicesCard({ txId, done, fee, canCreate }: { txId: string; done: boolean; fee: number; canCreate: boolean }) {
  const list = await db.invoice.findMany({
    where: { transactionId: txId },
    orderBy: [{ kind: "asc" }, { createdAt: "asc" }],
    select: { id: true, kind: true, status: true, number: true, total: true, paid: true, credited: true, debited: true, dueDate: true },
  });
  const today = riyadhToday();
  const hasInvoice = list.some((i) => i.kind === "INVOICE");
  const issued = list.some((i) => i.kind === "INVOICE" && i.status !== "DRAFT");
  const draft = list.find((i) => i.kind === "INVOICE" && i.status === "DRAFT");
  // معاينة الفاتورة قبل الإصدار (عند عدم وجود فاتورة صادرة)
  const preview = canCreate && !issued && !draft ? await txInvoiceDraft(txId) : null;
  return (
    <div id="billing" className="card scroll-mt-24 space-y-3 p-5">
      <h2 className="flex items-center gap-2 font-semibold"><Receipt size={16} /> الفوترة</h2>
      {list.length === 0 && (
        <p className={`text-sm ${done && fee > 0 ? "font-semibold text-amber-700" : "text-neutral-500"}`}>
          {done && fee > 0 ? `منجزة ولم تُفوتر بعد (الأتعاب ${formatSAR(fee)} قبل الضريبة).` : "لا توجد فواتير لهذه المعاملة."}
        </p>
      )}
      {list.map((i) => {
        const v = invoiceView(i, today);
        const bal = balanceOf(i);
        return (
          <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <Link href={`/accounts/invoices/${i.id}`} className="link font-semibold" dir="ltr">{invoiceNumber(i.kind, i.number)}</Link>
            <span>{formatSAR(i.total)}{i.kind === "INVOICE" && i.status === "ISSUED" && bal > 0 && <span className="text-xs text-neutral-500"> — متبقٍ {formatSAR(bal)}</span>}</span>
            <Badge className={VIEW_STYLES[v]}>{VIEW_LABELS[v]}</Badge>
          </div>
        );
      })}
      {preview && (
        <div className="space-y-2 rounded-xl border border-neutral-200 p-3 text-sm">
          <p className="text-xs text-neutral-500">معاينة الفاتورة — المشتري: <b className="text-neutral-700">{preview.companyName}</b>{!done && " · المعاملة لم تُنجز بعد"}</p>
          <ul className="space-y-1">
            {preview.items.map((it, i) => (
              <li key={i} className="flex items-start justify-between gap-3">
                <span className="min-w-0">{it.description}{it.quantity !== 1 && <span className="text-xs text-neutral-500"> × {it.quantity}</span>}</span>
                <span className="shrink-0 font-semibold">{it.unitPrice ? formatSAR(it.unitPrice * it.quantity) : "—"}</span>
              </li>
            ))}
          </ul>
          <div className="space-y-0.5 border-t border-neutral-200 pt-2 text-xs">
            <div className="flex justify-between"><span className="text-neutral-500">قبل الضريبة</span><span>{formatSAR(preview.totals.subtotal)}</span></div>
            <div className="flex justify-between"><span className="text-neutral-500">ضريبة القيمة المضافة 15%</span><span>{formatSAR(preview.totals.vatAmount)}</span></div>
            <div className="flex justify-between text-sm font-bold"><span>الإجمالي</span><span>{formatSAR(preview.totals.total)}</span></div>
          </div>
        </div>
      )}
      {canCreate && !issued && (preview ? preview.totals.total > 0 : !!draft) && (
        <TxInvoiceQuick txId={txId} total={formatSAR(preview ? preview.totals.total : Number(draft!.total))} hasDraft={!!draft} />
      )}
      {preview && preview.totals.total <= 0 && <p className="text-xs font-semibold text-amber-700">أتعاب المعاملة غير محددة — أدخلها في المعاملة أو اكتب البنود يدوياً.</p>}
      {canCreate && !hasInvoice && <Link href={`/accounts/invoices/new?transactionId=${txId}`} className="link block text-center text-xs">تعديل البنود قبل الإصدار</Link>}
      {canCreate && draft && <Link href={`/accounts/invoices/${draft.id}`} className="link block text-center text-xs">مراجعة المسودة وتعديلها</Link>}
    </div>
  );
}
