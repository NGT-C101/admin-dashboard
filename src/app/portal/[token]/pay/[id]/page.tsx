// صفحة العودة من بوابة الدفع: نتأكد من الحالة لدى المزوّد ثم نعرض النتيجة
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { portalClient } from "@/lib/client-portal";
import { db } from "@/lib/db";
import { invoiceNumber } from "@/lib/invoices";
import { syncOnlinePayment } from "@/lib/online-pay";
import { portalT } from "@/lib/portal-i18n";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await portalT()).t.inv.payTitle }; }

const LOOK = {
  PAID: { cls: "bg-emerald-50 text-emerald-800", Icon: CheckCircle2 },
  INITIATED: { cls: "bg-amber-50 text-amber-900", Icon: Clock },
  FAILED: { cls: "bg-rose-50 text-rose-800", Icon: XCircle },
  EXPIRED: { cls: "bg-neutral-100 text-neutral-700", Icon: XCircle },
  REVIEW: { cls: "bg-amber-50 text-amber-900", Icon: Clock },
} as const;

export default async function PayResult({ params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const client = await portalClient(token);
  if (!client) return null;
  const op0 = await db.onlinePayment.findFirst({ where: { id, clientId: client.id }, select: { id: true } });
  if (!op0) notFound();
  await syncOnlinePayment(op0.id);
  const op = await db.onlinePayment.findUniqueOrThrow({ where: { id: op0.id }, select: { status: true, note: true, amount: true, invoice: { select: { kind: true, number: true } } } });
  const { t, f } = await portalT();
  // عدم المطابقة لدى المزوّد: لا نقول للعميل «لم يُخصم» بل «قيد المراجعة»
  const key = op.status === "FAILED" && op.note?.includes("مراجعة") ? "REVIEW" : op.status;
  const look = LOOK[key];
  return (
    <div className="space-y-5 p-5 sm:p-6">
      <h1 className="text-xl font-bold">{t.inv.payTitle}</h1>
      <div className={`flex items-start gap-3 rounded-2xl p-4 ${look.cls}`} role="status">
        <look.Icon className="mt-0.5 size-6 shrink-0" aria-hidden />
        <div className="space-y-1">
          <p className="font-semibold">{t.inv.payState[key]}</p>
          <p className="text-sm"><bdi dir="ltr">{invoiceNumber(op.invoice.kind, op.invoice.number)}</bdi> — {f.sar(Number(op.amount))}</p>
        </div>
      </div>
      <Link href={`/portal/${token}/invoices`} className="inline-block rounded-xl bg-[#0d1a3d] px-4 py-2 text-sm font-semibold text-white">{t.inv.payBack}</Link>
    </div>
  );
}
