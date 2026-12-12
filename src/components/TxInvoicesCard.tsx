// بطاقة «الفوترة» في صفحة المعاملة (لمن يرى الحسابات): فواتير المعاملة وحالتها وزر الإنشاء
import Link from "next/link";
import { Receipt } from "lucide-react";
import Badge from "@/components/ui/Badge";
import { db } from "@/lib/db";
import { formatSAR } from "@/lib/format";
import { VIEW_LABELS, VIEW_STYLES, balanceOf, invoiceNumber, invoiceView } from "@/lib/invoices";
import { riyadhToday } from "@/lib/time";

export default async function TxInvoicesCard({ txId, done, fee, canCreate }: { txId: string; done: boolean; fee: number; canCreate: boolean }) {
  const list = await db.invoice.findMany({
    where: { transactionId: txId },
    orderBy: [{ kind: "asc" }, { createdAt: "asc" }],
    select: { id: true, kind: true, status: true, number: true, total: true, paid: true, credited: true, debited: true, dueDate: true },
  });
  const today = riyadhToday();
  const hasInvoice = list.some((i) => i.kind === "INVOICE");
  return (
    <div className="card space-y-3 p-5">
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
      {canCreate && !hasInvoice && <Link href={`/accounts/invoices/new?transactionId=${txId}`} className="btn-primary w-full justify-center !py-1.5 !text-sm">إنشاء فاتورة</Link>}
    </div>
  );
}
