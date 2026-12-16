import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import PrintButton from "@/components/PrintButton";
import { can, requireUser } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { formatDate, formatHijri, formatSAR } from "@/lib/format";
import { serviceText, totalWage } from "@/lib/hr";
import { LETTER_TYPES, hrNumber } from "@/lib/hr-requests";
import { letterNumber, qrSvg, verifyUrl } from "@/lib/letters";

export const metadata = { title: "خطاب الموارد البشرية" };

// خطاب تعريف / شهادة خبرة بترويسة NGT — يُطبع أو يُحفظ PDF ويُختم ويوقَّع
export default async function HrLetterPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const [r, p] = await Promise.all([
    db.hrRequest.findUnique({ where: { id }, include: { employee: true, handledBy: { select: { name: true } }, letter: { select: { direction: true, year: true, seq: true, verifyToken: true } } } }),
    getCompanyProfile(),
  ]);
  if (!r || !LETTER_TYPES.includes(r.type) || r.status !== "COMPLETED") notFound();
  if (!can(user, "employees", "EDIT") && r.employee.id !== user.employeeId) notFound();
  const e = r.employee;
  const company = p.legalName || BRAND.company;
  const issued = r.issuedAt ?? r.handledAt ?? new Date();
  const female = e.gender === "FEMALE";
  const title = r.type === "EXPERIENCE_CERT" ? "شهادة خبرة" : r.type === "SALARY_CERT" ? "تعريف بالراتب" : "شهادة تعريف";
  const to = r.addressee ? `إلى/ ${r.addressee}` : "إلى من يهمه الأمر";
  const g = (m: string, f: string) => (female ? f : m); // صيغة المذكر / المؤنث
  const saudi = !!e.nationality?.includes("سعود");
  const nat = saudi ? g("سعودي الجنسية", "سعودية الجنسية") : e.nationality ? `${e.nationality} الجنسية` : null;
  const idLine = [nat, e.nationalId && `${g("ويحمل", "وتحمل")} ${saudi ? "الهوية الوطنية" : "الإقامة"} رقم ${e.nationalId}`].filter(Boolean).join("، ");
  const who = `${g("السيد", "السيدة")}/ ${e.fullName}${idLine ? `، ${idLine}` : ""}`;
  const left = e.status === "TERMINATED";
  const allowances = totalWage(e) - Number(e.basicSalary ?? 0);
  // رقم الصادر ورمز التحقق (للخطابات المقيّدة في سجل الصادر)
  const outNo = r.letter ? letterNumber(r.letter) : null;
  const qr = r.letter?.verifyToken ? await qrSvg(await verifyUrl(r.letter.verifyToken)) : null;

  const body = r.type === "EXPERIENCE_CERT"
    ? `تشهد ${company} بأن ${who}، ${left ? g("عمل", "عملت") : g("يعمل", "تعمل")} لدينا بمسمى «${e.jobTitle}» خلال الفترة من ${formatDate(e.hireDate)} ${e.terminationDate ? `إلى ${formatDate(e.terminationDate)}` : "حتى تاريخه"}، بمدة خدمة ${serviceText(e.hireDate, e.terminationDate ?? undefined)}، وقد ${g("كان", "كانت")} خلال فترة ${g("عمله", "عملها")} مثالاً للجد والالتزام وحسن السيرة والسلوك.`
    : `تشهد ${company} بأن ${who}، ${g("يعمل", "تعمل")} لدينا بمسمى «${e.jobTitle}» اعتباراً من ${formatDate(e.hireDate)}، ولا ${g("يزال", "تزال")} على رأس العمل حتى تاريخه${r.type === "SALARY_CERT" ? `، ${g("ويتقاضى", "وتتقاضى")} راتباً شهرياً إجمالياً قدره ${formatSAR(totalWage(e))} (الراتب الأساسي ${formatSAR(e.basicSalary)}${allowances > 0 ? `، والبدلات ${formatSAR(allowances)}` : ""})` : ""}.`;

  return (
    <div className="space-y-4">
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
        <Link href={can(user, "employees", "EDIT") ? "/employees/requests" : "/me"} className="link text-sm">→ العودة</Link>
        <PrintButton />
      </div>
      <article className="relative isolate mx-auto flex min-h-[29.7cm] max-w-3xl flex-col overflow-hidden bg-white p-10 text-[15px] leading-8 text-ink shadow-sm print:min-h-0 print:overflow-visible print:p-0 print:shadow-none">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center print:fixed">
          <Image src={BRAND.logoOnLight} alt="" width={640} height={354} className="h-auto w-[70%] -rotate-12 opacity-[0.05]" />
        </div>
        <header className="flex items-start justify-between gap-6 border-b-4 border-navy-800 pb-4">
          <div className="text-sm leading-6">
            <p className="font-bold text-navy-900">{company}</p>
            {p.crNumber && <p>الرقم الموحد: <span dir="ltr">{p.crNumber}</span></p>}
            {p.address && <p>{p.address}</p>}
          </div>
          <Image src={BRAND.logoOnLight} alt={BRAND.short} width={140} height={78} className="h-auto w-28" />
        </header>
        <div className="mt-4 flex justify-between text-sm">
          <span>الرقم: <b dir="ltr">{outNo ?? hrNumber(r.number)}</b>{outNo && <span className="text-xs text-neutral-500"> (الطلب {hrNumber(r.number)})</span>}</span>
          <span>التاريخ: {formatDate(issued)} م — الموافق {formatHijri(issued)}</span>
        </div>
        <h1 className="mt-10 text-center text-2xl font-extrabold text-navy-900 underline decoration-gold-500 decoration-2 underline-offset-8">{title}</h1>
        <p className="mt-8 font-semibold">{to}</p>
        <p className="mt-2">السلام عليكم ورحمة الله وبركاته،</p>
        <p className="mt-4 text-justify">{body}</p>
        <p className="mt-4">وقد {g("أُعطي", "أُعطيت")} هذه الشهادة بناءً على {g("طلبه", "طلبها")} دون أدنى مسؤولية على الشركة تجاه الغير.</p>
        <p className="mt-6">وتفضلوا بقبول فائق الاحترام والتقدير،</p>
        <div className="mt-12 grid grid-cols-2 gap-8 text-sm">
          <div className="space-y-6"><p className="font-bold text-navy-800">الموارد البشرية</p><p>التوقيع: ..............................</p></div>
          <div className="space-y-6"><p className="font-bold text-navy-800">الختم</p></div>
        </div>
        {qr && (
          <div className="mt-8 flex items-center gap-3 text-xs text-neutral-500">
            <div className="size-20 shrink-0" dangerouslySetInnerHTML={{ __html: qr }} />
            <p>للتحقق من صحة هذا الخطاب امسح الرمز، أو راجع الشركة برقم الصادر {outNo}.</p>
          </div>
        )}
        <footer className="mt-auto flex justify-between border-t border-neutral-200 pt-3 text-xs text-neutral-500">
          <span>{company} — {BRAND.slogan}</span>
          <span>{[p.phone, p.email].filter(Boolean).join(" · ")}</span>
        </footer>
      </article>
    </div>
  );
}
