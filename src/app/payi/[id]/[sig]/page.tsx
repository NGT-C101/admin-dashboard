// صفحة سداد فاتورة واحدة من رمز QR المطبوع عليها: رقم الفاتورة والمبلغ المتبقي وزر الدفع فقط
import Image from "next/image";
import { notFound } from "next/navigation";
import { CheckCircle2, Clock, CreditCard, XCircle } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { db } from "@/lib/db";
import { formatSAR } from "@/lib/format";
import { validPaySig } from "@/lib/invoice-paylink";
import { balanceOf, invoiceNumber } from "@/lib/invoices";
import { onlinePayEnabled, syncOnlinePayment } from "@/lib/online-pay";
import { payInvoiceLink } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "سداد فاتورة", robots: { index: false, follow: false } };

export default async function PayInvoicePage({ params, searchParams }: { params: Promise<{ id: string; sig: string }>; searchParams: Promise<{ op?: string; err?: string }> }) {
  const { id, sig } = await params;
  if (!validPaySig(id, sig)) notFound();
  const sp = await searchParams;
  // العودة من بوابة الدفع: نتحقق من الحالة لدى المزوّد
  let opState: string | null = null;
  if (sp.op && /^c[a-z0-9]{20,30}$/.test(sp.op)) {
    const op0 = await db.onlinePayment.findFirst({ where: { id: sp.op, invoiceId: id }, select: { id: true } });
    if (op0) {
      await syncOnlinePayment(op0.id).catch(() => null);
      opState = (await db.onlinePayment.findUnique({ where: { id: op0.id }, select: { status: true } }))?.status ?? null;
    }
  }
  const inv = await db.invoice.findUnique({ where: { id }, select: { kind: true, number: true, status: true, total: true, paid: true, credited: true, debited: true, zatcaStatus: true } });
  if (!inv || inv.status !== "ISSUED" || inv.kind !== "INVOICE" || (inv.zatcaStatus !== null && inv.zatcaStatus !== "CLEARED")) notFound();
  const bal = Math.max(0, Math.round(balanceOf(inv) * 100) / 100);
  const no = invoiceNumber(inv.kind, inv.number);
  const can = onlinePayEnabled() && bal > 0;

  return (
    <main className="min-h-dvh bg-[#f5f3ee] px-4 py-10" dir="rtl">
      <div className="mx-auto max-w-md space-y-5 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-black/5">
        <Image src={BRAND.logoOnLight} alt={BRAND.company} width={160} height={88} className="h-12 w-auto" />
        <div>
          <h1 className="text-xl font-bold text-[#0d1a3d]">سداد الفاتورة <bdi dir="ltr">{no}</bdi></h1>
          <p className="text-sm text-neutral-500">Invoice payment</p>
        </div>
        {opState === "PAID" && <p className="flex items-center gap-2 rounded-2xl bg-emerald-50 p-4 text-emerald-800" role="status"><CheckCircle2 aria-hidden /> تم السداد بنجاح، شكراً لكم.</p>}
        {opState === "INITIATED" && <p className="flex items-center gap-2 rounded-2xl bg-amber-50 p-4 text-amber-900" role="status"><Clock aria-hidden /> عملية الدفع قيد المعالجة.</p>}
        {(opState === "FAILED" || opState === "EXPIRED" || sp.err) && <p className="flex items-center gap-2 rounded-2xl bg-rose-50 p-4 text-rose-800" role="status"><XCircle aria-hidden /> لم تكتمل عملية الدفع. يمكنكم المحاولة مرة أخرى.</p>}
        <div className="rounded-2xl bg-neutral-50 p-4">
          <p className="text-sm text-neutral-500">المبلغ المتبقي <span className="text-xs">Amount due</span></p>
          <p className="text-3xl font-extrabold tabular-nums text-[#0d1a3d]">{formatSAR(bal)}</p>
        </div>
        {bal <= 0 ? <p className="rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">هذه الفاتورة مسددة بالكامل.</p>
          : can ? (
            <form action={payInvoiceLink}>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="sig" value={sig} />
              <button className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0d1a3d] px-4 py-3 font-bold text-white hover:bg-[#16275a]"><CreditCard size={18} aria-hidden /> ادفع الآن — مدى / بطاقة</button>
            </form>
          ) : <p className="text-sm text-neutral-600">الدفع الإلكتروني غير متاح حالياً — يمكنكم التحويل للحساب البنكي الموضح في الفاتورة.</p>}
        <p className="text-xs text-neutral-500">الدفع يتم عبر بوابة دفع آمنة ولا نحتفظ ببيانات بطاقتكم.</p>
      </div>
    </main>
  );
}
