"use client";

// أزرار الفوترة السريعة في صفحة المعاملة: إصدار مباشر (بعد تأكيد) أو حفظ مسودة
import { useActionState } from "react";
import { FileCheck2, FilePlus2 } from "lucide-react";
import { invoiceFromTransaction } from "@/app/(dashboard)/accounts/invoice-actions";

export default function TxInvoiceQuick({ txId, total, hasDraft }: { txId: string; total: string; hasDraft: boolean }) {
  const [state, action, pending] = useActionState(invoiceFromTransaction, undefined);
  const confirmIssue = (e: React.FormEvent<HTMLFormElement>) => {
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (submitter?.value !== "issue") return;
    if (!window.confirm(`إصدار الفاتورة بإجمالي ${total}؟\nتأخذ رقماً نهائياً وتُرسل لمنصة «فاتورة»، ولا تُعدَّل بعد الإصدار (التصحيح بإشعار دائن).`)) e.preventDefault();
  };
  return (
    <form action={action} onSubmit={confirmIssue} className="space-y-2">
      <input type="hidden" name="transactionId" value={txId} />
      <div className="flex flex-wrap gap-2">
        <button name="mode" value="issue" disabled={pending} className="btn-primary flex-1 justify-center !py-1.5 !text-sm">
          <FileCheck2 size={15} aria-hidden="true" /> {pending ? "جارٍ التنفيذ…" : hasDraft ? "إصدار المسودة" : "إصدار الفاتورة"}
        </button>
        {!hasDraft && (
          <button name="mode" value="draft" disabled={pending} className="btn-secondary justify-center !py-1.5 !text-sm">
            <FilePlus2 size={15} aria-hidden="true" /> حفظ مسودة
          </button>
        )}
      </div>
      {state?.error && <p role="alert" className="rounded-lg bg-rose-50 p-2 text-xs text-rose-800">{state.error}</p>}
      {state?.success && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-xs font-semibold text-emerald-800">{state.success}</p>}
    </form>
  );
}
