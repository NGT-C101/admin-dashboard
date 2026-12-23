import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import { invoicePayUrl } from "@/lib/invoice-paylink";
import { onlinePayEnabled } from "@/lib/online-pay";
import PrintButton from "@/components/PrintButton";
import { BRAND } from "@/lib/brand";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatSAR, formatHijri } from "@/lib/format";
import { formatIban } from "@/lib/hr";
import { balanceOf, invoiceNumber, num, type PartySnapshot, zatcaQr } from "@/lib/invoices";

// الفاتورة الضريبية / الإشعار الدائن بصيغة A4 (عربي مع العناوين بالإنجليزية) ورمز QR
// يُستخدم في صفحة الطباعة الداخلية وفي رابط «حساب العميل» (backHref = رابط العودة)
export default async function InvoiceDocument({ id, backHref, clientId }: { id: string; backHref: string; clientId?: string }) {
  const inv = await db.invoice.findUnique({
    where: { id },
    include: { items: { orderBy: { order: "asc" } }, installments: { orderBy: { seq: "asc" } }, original: { select: { number: true, kind: true, issueDate: true } } },
  });
  // من رابط العميل: فاتورته الصادرة فقط، وبعد اعتماد الهيئة إن كان الربط مفعّلاً
  if (!inv || inv.status !== "ISSUED" || (clientId && (inv.clientId !== clientId || (inv.zatcaStatus !== null && inv.zatcaStatus !== "CLEARED")))) return null;
  const profile = await getCompanyProfile();
  const s = inv.seller as PartySnapshot, b = inv.buyer as PartySnapshot;
  const isCN = inv.kind === "CREDIT_NOTE";
  const isNote = inv.kind !== "INVOICE"; // إشعار دائن أو مدين
  const no = invoiceNumber(inv.kind, inv.number);
  // المرحلة الثانية: رمز الهيئة من المستند المعتمد؛ المعلّق/المرفوض بلا رمز حتى الاعتماد. وما قبل الربط: رمز المرحلة الأولى
  const phase2 = inv.zatcaStatus !== null;
  const qrText = phase2 ? (inv.zatcaStatus === "CLEARED" ? inv.zatcaQr : null)
    : zatcaQr({ seller: s.name, vat: s.vat, time: inv.issuedAt ?? inv.createdAt, total: inv.total, vatAmount: inv.vatAmount });
  const qr = qrText ? await QRCode.toDataURL(qrText, { margin: 1, width: 260 }) : null;
  // رمز «ادفع الآن»: لفاتورة عليها مبلغ متبقٍ والدفع الإلكتروني مفعّل — يفتح صفحة سداد هذه الفاتورة وحدها
  const payUrl = inv.kind === "INVOICE" && onlinePayEnabled() && balanceOf(inv) > 0.009 && (inv.zatcaStatus === null || inv.zatcaStatus === "CLEARED") ? await invoicePayUrl(inv.id) : null;
  const payQr = payUrl ? await QRCode.toDataURL(payUrl, { margin: 1, width: 220 }) : null;

  const party = (title: string, en: string, p: PartySnapshot) => (
    <div className="rounded-xl bg-neutral-50 p-4 text-sm leading-relaxed">
      <p className="mb-1 font-bold text-navy-800">{title} <span className="text-xs font-normal text-neutral-500">{en}</span></p>
      <p className="font-semibold">{p.name}</p>
      {p.vat && <p><span className="text-neutral-500">الرقم الضريبي VAT: </span><span dir="ltr">{p.vat}</span></p>}
      {p.cr && <p><span className="text-neutral-500">السجل / الرقم الموحد: </span><span dir="ltr">{p.cr}</span></p>}
      {p.address && <p>{p.address}</p>}
      {(p.phone || p.email) && <p dir="ltr" className="text-right">{[p.phone, p.email].filter(Boolean).join(" · ")}</p>}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
        <Link href={backHref} className="link text-sm">→ العودة</Link>
        <PrintButton />
      </div>
      <article className="inv-paper relative isolate mx-auto max-w-3xl overflow-hidden bg-white p-8 text-[14px] text-ink shadow-sm print:overflow-visible print:p-0 print:shadow-none">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center print:fixed">
          <Image src={BRAND.logoOnLight} alt="" width={640} height={354} className="h-auto w-[70%] -rotate-12 opacity-[0.05]" />
        </div>
        <header className="flex items-start justify-between gap-6 border-b-4 border-navy-800 pb-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-extrabold text-navy-900">{isCN ? "إشعار دائن" : isNote ? "إشعار مدين" : "فاتورة ضريبية"}</h1>
            <p className="text-sm text-neutral-600">{isCN ? "Credit Note" : isNote ? "Debit Note" : "Tax Invoice"}</p>
            <p className="pt-2 text-sm"><span className="text-neutral-500">الرقم No.: </span><b dir="ltr">{no}</b></p>
            <p className="text-sm"><span className="text-neutral-500">تاريخ الإصدار Issue date: </span>{formatDate(inv.issueDate)}{inv.issueDate && <span className="text-neutral-500"> · الموافق {formatHijri(inv.issueDate)}</span>}</p>
            {inv.supplyDate && <p className="text-sm"><span className="text-neutral-500">تاريخ التوريد Supply date: </span>{formatDate(inv.supplyDate)}</p>}
            {!isNote && inv.dueDate && <p className="text-sm"><span className="text-neutral-500">تاريخ الاستحقاق Due date: </span><b>{formatDate(inv.dueDate)}</b></p>}
            {phase2 && <p className="text-[10px] text-neutral-500" dir="ltr">UUID {inv.uuid}</p>}
            {isNote && inv.original && <p className="text-sm"><span className="text-neutral-500">على الفاتورة Original invoice: </span><b dir="ltr">{invoiceNumber(inv.original.kind, inv.original.number)}</b> ({formatDate(inv.original.issueDate)})</p>}
          </div>
          <div className="flex flex-col items-end gap-2 text-left">
            <Image src={BRAND.logoOnLight} alt={BRAND.short} width={140} height={78} className="h-auto w-28" />
            {qr
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={qr} alt="رمز QR للفاتورة" width={phase2 ? 130 : 110} height={phase2 ? 130 : 110} />
              : <div className="w-36 rounded-lg border-2 border-dashed border-amber-400 p-2 text-center text-xs font-bold text-amber-800">لم تعتمدها «فاتورة» بعد — ليست للتسليم</div>}
          </div>
        </header>

        <section className="mt-5 grid gap-4 sm:grid-cols-2">
          {party("البائع", "Seller", s)}
          {party("المشتري", "Buyer", b)}
        </section>
        {isNote && inv.reason && <p className="mt-4 text-sm"><b>سبب الإشعار Reason: </b>{inv.reason}</p>}

        <div className="overflow-x-auto mt-5">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-navy-800 text-white">
                <th className="p-2 text-right font-semibold">#</th>
                <th className="p-2 text-right font-semibold">الوصف<div className="text-[10px] font-normal opacity-80">Description</div></th>
                <th className="p-2 text-right font-semibold">الكمية<div className="text-[10px] font-normal opacity-80">Qty</div></th>
                <th className="p-2 text-right font-semibold">سعر الوحدة<div className="text-[10px] font-normal opacity-80">Unit price</div></th>
                <th className="p-2 text-right font-semibold">الضريبة<div className="text-[10px] font-normal opacity-80">VAT {num(inv.vatRate)}%</div></th>
                <th className="p-2 text-right font-semibold">الإجمالي شامل الضريبة<div className="text-[10px] font-normal opacity-80">Total incl. VAT</div></th>
              </tr>
            </thead>
            <tbody>
              {inv.items.map((it, i) => {
                const line = num(it.lineTotal), vat = Math.round(line * num(inv.vatRate)) / 100;
                return (
                  <tr key={it.id} className="border-b border-neutral-200">
                    <td className="p-2">{i + 1}</td>
                    <td className="p-2">{it.description}</td>
                    <td className="p-2 tabular-nums">{num(it.quantity)}</td>
                    <td className="p-2 whitespace-nowrap">{formatSAR(it.unitPrice)}</td>
                    <td className="p-2 whitespace-nowrap">{formatSAR(vat)}</td>
                    <td className="p-2 whitespace-nowrap font-semibold">{formatSAR(line + vat)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex justify-end">
          <dl className="w-full max-w-sm space-y-1 text-sm">
            <div className="flex justify-between"><dt>الإجمالي قبل الضريبة <span className="text-xs text-neutral-500">Subtotal</span></dt><dd>{formatSAR(inv.subtotal)}</dd></div>
            <div className="flex justify-between"><dt>ضريبة القيمة المضافة ({num(inv.vatRate)}%) <span className="text-xs text-neutral-500">VAT</span></dt><dd>{formatSAR(inv.vatAmount)}</dd></div>
            <div className="flex justify-between rounded-lg bg-navy-800 px-3 py-2 text-base font-bold text-white"><dt>الإجمالي شامل الضريبة <span className="text-xs font-normal opacity-80">Total</span></dt><dd>{formatSAR(inv.total)}</dd></div>
          </dl>
        </div>

        <section className="mt-5 space-y-2 text-sm leading-relaxed">
          {!isCN && <p className="text-xs text-neutral-600">الرسوم الحكومية (إن وُجدت) تُسدَّد للجهات المختصة ولا تدخل في هذه الفاتورة.</p>}
          {inv.notes && <p className="whitespace-pre-line"><b>ملاحظات: </b>{inv.notes}</p>}
          {inv.installments.length > 0 && (
            <div>
              <b>جدول السداد <span className="text-xs font-normal text-neutral-500">Payment schedule</span></b>
              <table className="mt-1 w-full max-w-md border-collapse text-xs">
                <thead><tr className="bg-neutral-100"><th className="p-1.5 text-right">القسط</th><th className="p-1.5 text-right">تاريخ الاستحقاق</th><th className="p-1.5 text-right">المبلغ</th></tr></thead>
                <tbody>{inv.installments.map((i) => <tr key={i.id} className="border-b border-neutral-200"><td className="p-1.5">{i.seq}</td><td className="p-1.5">{formatDate(i.dueOn)}</td><td className="p-1.5">{formatSAR(i.amount)}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          {!isCN && profile.iban && <p><b>الحساب البنكي: </b>{profile.bankName ? `${profile.bankName} — ` : ""}<span dir="ltr" className="font-mono">{formatIban(profile.iban)}</span></p>}
          {payQr && (
            <div className="inv-payqr">
              <img src={payQr} alt="رمز الدفع الإلكتروني" width={92} height={92} />
              <div><b>ادفع إلكترونياً بمسح الرمز</b><p className="text-xs text-neutral-600">Scan to pay online — مدى / بطاقة ائتمانية</p></div>
            </div>
          )}
        </section>

        <footer className="mt-10 flex justify-between border-t border-neutral-200 pt-3 text-xs text-neutral-500">
          <span>{s.name} — الرقم الضريبي {s.vat}</span>
          <span dir="ltr">{no} · {inv.issuedAt ? formatDateTime(inv.issuedAt) : ""}</span>
        </footer>
      </article>
    </div>
  );
}
