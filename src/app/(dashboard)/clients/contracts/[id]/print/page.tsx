import Image from "next/image";
import { notFound } from "next/navigation";
import PrintButton from "@/components/PrintButton";
import ContractDocument, { contractValues } from "@/components/contracts/ContractDocument";
import { requireSection } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { contractHash, shortHash } from "@/lib/portal-sign";

// العقد المطبوع (A4): ترويسة المنشأة، العلامة المائية، النص، والتوقيعات (توقيع الطرف الأول وختمه بعد الاعتماد)
export default async function ContractPrintPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSection("clients", "EDIT");
  const { id } = await params;
  const c = await db.contract.findUnique({ where: { id }, include: { client: true, company: true, signatures: { where: { decision: "SIGNED" }, orderBy: { createdAt: "desc" }, take: 1 } } });
  if (!c?.content) notFound();
  const p = await getCompanyProfile();
  const v = contractValues(c, p);
  const approved = !!c.approvedAt;
  // توقيع العميل من البوابة يظهر فقط إن لم يُعدَّل النص بعده
  const clientSig = c.clientSignedAt && c.signatures[0]?.docHash === contractHash(c) ? c.signatures[0] : null;
  const missing = [!p.contractName && "اسم المنشأة في العقود", !p.crNumber && "السجل التجاري", !p.repName && "اسم ممثل المنشأة", !p.phone && "الجوال"].filter(Boolean);

  return (
    <div className="space-y-4">
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-navy-100">{approved ? "عقد معتمد — يظهر توقيع الطرف الأول وختمه." : "مسودة — يظهر التوقيع والختم بعد اعتماد العقد."}</span>
        <PrintButton />
      </div>
      {missing.length > 0 && (
        <p className="print:hidden rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">أكمل في «الإعدادات ← بيانات المنشأة»: {missing.join("، ")}.</p>
      )}
      <article className="relative isolate mx-auto max-w-3xl overflow-hidden bg-white px-10 py-8 text-ink shadow-sm print:overflow-visible print:p-0 print:shadow-none">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center print:fixed">
          <Image src={BRAND.logoOnLight} alt="" width={640} height={354} className="h-auto w-[78%] opacity-[0.07]" />
        </div>
        {!approved && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center print:fixed">
            <span className="-rotate-30 text-[110px] font-extrabold text-neutral-300/40">مسودة</span>
          </div>
        )}

        {/* الترويسة داخل thead حتى تتكرر أعلى كل صفحة مطبوعة */}
        <table className="w-full border-collapse">
          <thead><tr><td className="p-0">
        <header className="mb-6 flex items-center justify-between gap-4 border-b-2 border-ink pb-3">
          <div className="text-right font-bold leading-7">
            <div className="text-lg">{p.legalName || BRAND.company}</div>
            {p.crNumber && <div>سجل تجاري: <span dir="ltr">{p.crNumber}</span></div>}
            {p.phone && <div>رقم التواصل: <span dir="ltr">{p.phone}</span></div>}
          </div>
          <Image src={BRAND.logoOnLight} alt={BRAND.short} width={160} height={88} className="h-auto w-32" />
          <div dir="ltr" className="text-left font-bold leading-7">
            <div className="text-lg">{(p.contractName || BRAND.short).split("").join(" ")} Company</div>
            {p.crNumber && <div>C.R : {p.crNumber}</div>}
            {p.phone && <div>Phone : {p.phone}</div>}
          </div>
        </header>
          </td></tr></thead>
          <tbody><tr><td className="p-0">
        <ContractDocument c={c} profile={p} values={v} />

        <section className="mt-12 grid grid-cols-2 gap-10 break-inside-avoid-page">
          <div className="space-y-3">
            <p className="font-bold">الطرف الأول</p>
            <p className="font-bold">شركة {v["الطرف_الأول"]}</p>
            <div className="flex items-end gap-3">
              <span>التوقيع/</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {approved && p.signatureKey ? <img src="/api/company-image/signature" alt="توقيع ممثل الطرف الأول" className="h-14 w-auto" /> : <span className="inline-block w-40 border-b border-dotted border-ink" />}
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {approved && p.stampKey && <img src="/api/company-image/stamp" alt="ختم الطرف الأول" className="mr-16 h-24 w-auto" />}
          </div>
          <div className="space-y-3">
            <p className="font-bold">الطرف الثاني</p>
            <p className="font-bold">{v["الطرف_الثاني"]}</p>
            <div className="flex items-end gap-3">
              <span>التوقيع/</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {clientSig?.image ? <img src={clientSig.image} alt="توقيع الطرف الثاني" className="h-14 w-auto" /> : <span className="inline-block w-40 border-b border-dotted border-ink" />}
            </div>
            {clientSig && (
              <p className="text-xs leading-6 text-neutral-600">
                وُقّع إلكترونياً عبر بوابة العميل بواسطة {clientSig.signerName}{clientSig.signerTitle && ` (${clientSig.signerTitle})`} في {formatDateTime(clientSig.createdAt)}
                <br />بصمة النص: <span dir="ltr" className="font-mono">{shortHash(clientSig.docHash)}</span>
              </p>
            )}
          </div>
        </section>
          </td></tr></tbody>
        </table>
      </article>
    </div>
  );
}
