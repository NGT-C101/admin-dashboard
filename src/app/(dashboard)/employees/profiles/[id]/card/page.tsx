import { randomBytes } from "node:crypto";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { photoUrl } from "@/components/EmployeeAvatar";
import PrintButton from "@/components/PrintButton";
import { requireSection } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { initials } from "@/lib/hr";
import { qrSvg, verifyUrl } from "@/lib/letters";
import { reissueCard } from "../../../hr-actions";

export const metadata = { title: "بطاقة الموظف" };

// بطاقة موظف بمقاس البطاقة البنكية (85.6 × 54 مم): وجه بالصورة والاسم والرقم، وظهر برمز QR للتحقق
export default async function EmployeeCardPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSection("employees", "EDIT");
  const { id } = await params;
  let e = await db.employee.findUnique({ where: { id } });
  if (!e) notFound();
  if (!e.cardToken) e = await db.employee.update({ where: { id }, data: { cardToken: randomBytes(12).toString("hex") } });
  const [p, link] = await Promise.all([getCompanyProfile(), verifyUrl(`emp/${e.cardToken}`)]);
  const qr = await qrSvg(link);
  const photo = photoUrl(e);
  const company = p.legalName || BRAND.company;
  const card = "relative h-[54mm] w-[85.6mm] overflow-hidden rounded-[3.2mm] shadow-xl print:shadow-none print:break-inside-avoid";

  return (
    <div className="space-y-6">
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
        <Link href={`/employees/profiles/${id}`} className="link text-sm">→ العودة إلى ملف الموظف</Link>
        <div className="flex gap-2">
          <form action={reissueCard}><input type="hidden" name="id" value={id} />
            <button className="btn-secondary" title="يُبطل رمز البطاقات المطبوعة سابقاً">إعادة إصدار الرمز</button></form>
          <PrintButton />
        </div>
      </div>
      <p className="print:hidden text-sm text-navy-100">اطبع بمقاس 100% (بدون تكبير) ثم قص البطاقة والصق الوجهين، أو أرسل الملف لمطبعة بطاقات PVC. رمز QR يفتح صفحة تحقق عامة تبيّن إن كان الموظف على رأس العمل.</p>

      <div className="flex flex-wrap justify-center gap-8 print:block print:space-y-6" dir="rtl">
        {/* الوجه */}
        <div className={`${card} bg-gradient-to-br from-navy-950 via-navy-800 to-[#1B3268] text-white`}>
          <div className="absolute inset-y-0 left-0 w-[2.2mm] bg-gradient-to-b from-gold-300 to-gold-600" />
          <div className="flex h-full gap-[3mm] p-[3.5mm]">
            <div className="flex w-[24mm] shrink-0 flex-col items-center gap-[2mm]">
              {photo
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={photo} alt={e.fullName} className="h-[30mm] w-[24mm] rounded-[2mm] object-cover ring-[0.6mm] ring-gold-500" />
                : <div className="flex h-[30mm] w-[24mm] items-center justify-center rounded-[2mm] bg-gradient-to-br from-[#c9b38a] to-[#8a6d3b] text-2xl font-bold ring-[0.6mm] ring-gold-500">{initials(e.fullName)}</div>}
              <span dir="ltr" className="rounded-[1mm] bg-gradient-to-br from-[#F8EBC8] to-gold-500 px-[1.5mm] text-[8pt] font-extrabold text-navy-950">EMP-{String(e.number).padStart(4, "0")}</span>
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              <Image src={BRAND.logoOnDark} alt={BRAND.short} width={120} height={66} className="h-auto w-[20mm] self-end" />
              <div className="mt-auto space-y-[0.6mm]">
                <p className="text-[11pt] font-bold leading-tight">{e.fullName}</p>
                {e.fullNameEn && <p className="text-[7pt] text-navy-200" dir="ltr">{e.fullNameEn}</p>}
                <p className="text-[8pt] text-gold-300">{e.jobTitle}</p>
                {e.orgDepartment && <p className="text-[7pt] text-navy-200">{e.orgDepartment}</p>}
              </div>
            </div>
          </div>
        </div>

        {/* الظهر */}
        <div className={`${card} bg-white text-navy-900 ring-1 ring-neutral-200`}>
          <div className="flex h-full gap-[3mm] p-[3.5mm]">
            <div className="flex flex-1 flex-col justify-between text-[7pt] leading-snug">
              <div>
                <p className="text-[8.5pt] font-bold">{company}</p>
                <p className="text-neutral-600">{BRAND.slogan}</p>
              </div>
              <div className="space-y-[0.6mm] text-neutral-700">
                <p>تاريخ الالتحاق: {formatDate(e.hireDate)}</p>
                <p>هذه البطاقة ملك للشركة، وتُعاد عند انتهاء الخدمة. في حال العثور عليها يرجى إعادتها.</p>
                {p.phone && <p dir="ltr" className="text-right">{p.phone}</p>}
              </div>
            </div>
            <div className="flex w-[26mm] shrink-0 flex-col items-center justify-center gap-[1mm]">
              <div className="w-[24mm]" dangerouslySetInnerHTML={{ __html: qr }} />
              <p className="text-[6pt] text-neutral-500">امسح للتحقق</p>
            </div>
          </div>
          <div className="absolute inset-x-0 bottom-0 h-[1.6mm] bg-gradient-to-l from-navy-900 via-gold-500 to-navy-900" />
        </div>
      </div>
    </div>
  );
}
