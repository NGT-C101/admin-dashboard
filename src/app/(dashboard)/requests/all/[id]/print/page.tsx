import Image from "next/image";
import SignatureStamp from "@/components/signature/SignatureStamp";
import { latestSignature } from "@/lib/signature";
import Link from "next/link";
import { notFound } from "next/navigation";
import PrintButton from "@/components/PrintButton";
import { requireSection } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatSAR, txNumber } from "@/lib/format";
import { PRIORITY_LABELS, canSeeTx } from "@/lib/transactions";

export const metadata = { title: "طباعة المعاملة" };

// تقرير المعاملة بصيغة A4 للطباعة أو الحفظ PDF
// النسخة الداخلية: كل السجل. نسخة العميل: التعليقات الخارجية فقط ودون الأتعاب الداخلية.
export default async function TxPrintPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  const user = await requireSection("requests");
  const { id } = await params;
  const client = (await searchParams).v === "client";
  const [tx, p] = await Promise.all([
    db.transaction.findUnique({
      where: { id },
      include: {
        company: { include: { client: { select: { name: true, phone: true } } } },
        stage: true, serviceType: true, govEntity: true,
        assignee: { select: { name: true } },
        participants: { select: { userId: true } },
        acceptances: { orderBy: { createdAt: "desc" }, take: 1, include: { user: { select: { name: true } } } },
        events: {
          where: client ? { external: true } : {},
          orderBy: { createdAt: "asc" },
          include: { stage: true, user: { select: { name: true } }, attachments: { select: { fileName: true } } },
        },
      },
    }),
    getCompanyProfile(),
  ]);
  if (!tx || !canSeeTx(user, tx)) notFound();
  const seller = p.legalName || BRAND.company;
  const acceptance = tx.acceptedAt ? tx.acceptances[0] : undefined;
  const accSig = acceptance ? await latestSignature("TX_ACCEPT", tx.id, acceptance.userId) : null;
  const rows: [string, React.ReactNode][] = [
    ["الشركة", tx.company.name],
    ["العميل", tx.company.client.name],
    ["السجل التجاري", tx.company.crNumber ? <span dir="ltr">{tx.company.crNumber}</span> : null],
    ["الجهة الحكومية", tx.govEntity?.name],
    ["نوع الخدمة", tx.serviceType?.name],
    ["رقم الطلب على المنصة", tx.platformRef ? <span dir="ltr">{tx.platformRef}</span> : null],
    ["المرحلة الحالية", tx.stage.name],
    ["الموظف المسؤول", tx.assignee?.name],
    ["الموعد المستهدف", tx.dueDate ? formatDate(tx.dueDate) : null],
    ["تاريخ الإنشاء", formatDate(tx.createdAt)],
    ...(!client ? [
      ["الأولوية", PRIORITY_LABELS[tx.priority]] as [string, React.ReactNode],
      ["أتعاب المكتب", tx.fee ? formatSAR(tx.fee) : null] as [string, React.ReactNode],
      ["الرسوم الحكومية", tx.govFees ? formatSAR(tx.govFees) : null] as [string, React.ReactNode],
    ] : []),
  ];

  return (
    <div className="space-y-4">
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
        <Link href={`/requests/all/${tx.id}`} className="link text-sm">→ العودة إلى المعاملة</Link>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/requests/all/${tx.id}/print`} className={`rounded-full px-3 py-1.5 text-sm border ${!client ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100"}`}>النسخة الداخلية</Link>
          <Link href={`/requests/all/${tx.id}/print?v=client`} className={`rounded-full px-3 py-1.5 text-sm border ${client ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100"}`}>نسخة العميل</Link>
          <PrintButton />
        </div>
      </div>
      <p className="print:hidden text-xs text-navy-200">
        {client ? "نسخة العميل: التعليقات الخارجية فقط، دون الأتعاب والأولوية والتعليقات الداخلية." : "النسخة الداخلية: كل سجل المتابعة بما فيه التعليقات الداخلية. لا تُرسل للعميل."}
        {" "}لحفظ ملف PDF اختر «حفظ بصيغة PDF» من نافذة الطباعة.
      </p>

      <article className="relative isolate mx-auto max-w-3xl overflow-hidden bg-white p-8 text-[14px] text-ink shadow-sm print:overflow-visible print:p-0 print:shadow-none">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center print:fixed">
          <Image src={BRAND.logoOnLight} alt="" width={640} height={354} className="h-auto w-[70%] -rotate-12 opacity-[0.06]" />
        </div>
        <header className="flex items-start justify-between gap-6 border-b-4 border-navy-800 pb-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-extrabold text-navy-900">{client ? "تقرير متابعة معاملة" : "ملف المعاملة"}</h1>
            <p className="text-lg font-semibold">{tx.title}</p>
            <p className="text-sm"><span className="text-neutral-500">رقم المعاملة: </span><b dir="ltr">{txNumber(tx.number)}</b></p>
            <p className="text-sm"><span className="text-neutral-500">تاريخ الطباعة: </span>{formatDateTime(new Date())}</p>
          </div>
          <div className="text-left">
            <Image src={BRAND.logoOnLight} alt={BRAND.short} width={140} height={78} className="mr-auto h-auto w-28" />
            <p className="mt-1 text-xs text-neutral-600">{BRAND.slogan}</p>
          </div>
        </header>

        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2 rounded-xl bg-neutral-50 p-4 text-sm">
          {rows.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="flex gap-2"><dt className="shrink-0 text-neutral-500">{k}:</dt><dd className="font-medium">{v}</dd></div>
          ))}
        </dl>
        {tx.description && <p className="mt-4 whitespace-pre-line text-sm"><b>الوصف: </b>{tx.description}</p>}

        {acceptance && !client && (
          <section className="mt-5 rounded-xl border border-emerald-200 p-4 text-sm leading-relaxed">
            <p className="mb-1 font-bold text-navy-800">إقرار الاستلام والتعهد — {formatDateTime(acceptance.createdAt)}</p>
            <p className="whitespace-pre-line">{acceptance.pledgeText}</p>
            {accSig && <div className="mt-3"><SignatureStamp sig={accSig} label="توقيع المستلم" /></div>}
          </section>
        )}

        <h2 className="mt-6 mb-2 text-lg font-bold text-navy-900">{client ? "مستجدات المعاملة" : "سجل المتابعة"}</h2>
        {tx.events.length === 0 ? <p className="text-sm text-neutral-500">لا توجد مستجدات مسجّلة.</p> : (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-navy-800 text-white">
                <th className="p-2 text-right font-semibold w-36">التاريخ</th>
                <th className="p-2 text-right font-semibold">التفاصيل</th>
                {!client && <th className="p-2 text-right font-semibold w-32">بواسطة</th>}
              </tr>
            </thead>
            <tbody>
              {tx.events.map((e) => (
                <tr key={e.id} className="border-b border-neutral-200 align-top break-inside-avoid">
                  <td className="p-2 whitespace-nowrap">{formatDateTime(e.createdAt)}</td>
                  <td className="p-2">
                    {e.stage && <span className="font-semibold">المرحلة: {e.stage.name}. </span>}
                    {e.note && <span className="whitespace-pre-line">{e.note}</span>}
                    {!client && e.external && <span className="text-emerald-700"> (تعليق للعميل)</span>}
                    {e.attachments.length > 0 && <span className="block text-xs text-neutral-500">مرفقات: {e.attachments.map((a) => a.fileName).join("، ")}</span>}
                  </td>
                  {!client && <td className="p-2">{e.user.name}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <footer className="mt-10 flex justify-between border-t border-neutral-200 pt-3 text-xs text-neutral-500">
          <span>{seller} — {BRAND.slogan}</span>
          <span dir="ltr">{txNumber(tx.number)}{client || !tx.confidential ? "" : " · CONFIDENTIAL"}</span>
        </footer>
      </article>
    </div>
  );
}
