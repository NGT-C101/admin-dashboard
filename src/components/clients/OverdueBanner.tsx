// شريط تنبيه بمتأخرات العميل عند فتح عمل جديد له (المعاملة، عرض السعر)
// المبالغ تظهر لمن له صلاحية الحسابات فقط
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { clientOverdue } from "@/lib/client-overdue";
import { formatDate, formatSAR } from "@/lib/format";

const invoiceCount = (n: number) => (n === 1 ? "في فاتورة واحدة" : n === 2 ? "في فاتورتين" : n <= 10 ? `في ${n} فواتير` : `في ${n} فاتورة`);

export default async function OverdueBanner({ clientId, showAmounts }: { clientId: string; showAmounts: boolean }) {
  const o = await clientOverdue(clientId);
  if (!o) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
      <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="space-y-0.5">
        <div className="font-semibold">على العميل مستحقات متأخرة منذ {o.oldestDays} يوماً</div>
        <div className="text-xs">
          {showAmounts ? <>المتأخر {formatSAR(o.overdue)} {invoiceCount(o.invoices)}. </> : "يُستحسن التنسيق مع الحسابات قبل المضي في العمل. "}
          {o.promiseOn && <>وعد بالسداد في {formatDate(o.promiseOn)}. </>}
          {o.disputed && "العميل معترض على المطالبة. "}
          {showAmounts && <Link href={`/accounts/statements/${clientId}`} className="underline">كشف الحساب</Link>}
        </div>
      </div>
    </div>
  );
}
