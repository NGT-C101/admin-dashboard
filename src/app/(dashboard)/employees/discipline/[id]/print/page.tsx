import Image from "next/image";
import SignatureStamp from "@/components/signature/SignatureStamp";
import { latestSignature } from "@/lib/signature";
import { notFound, redirect } from "next/navigation";
import PrintButton from "@/components/PrintButton";
import { can, requireUser } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { CATEGORY_LABELS, VIOLATION_INCLUDE, violationNumber } from "@/lib/discipline";
import { formatDate, formatSAR } from "@/lib/format";
import { monthLabel } from "@/lib/time";

const ORDINAL = ["الأولى", "الثانية", "الثالثة", "الرابعة"];

// قرار جزاء مطبوع (A4) يُسلَّم للموظف ويوقّع بالاستلام
export default async function PenaltyDecisionPrint({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const v = await db.violation.findUnique({ where: { id }, include: VIOLATION_INCLUDE });
  const replySig = v?.reply && !v.replyPaper ? await latestSignature("VIOLATION_REPLY", v.id) : null;
  if (!v || v.status !== "DECIDED") notFound();
  if (!can(user, "employees", "EDIT") && v.employeeId !== user.employeeId) redirect("/");
  const company = await getCompanyProfile();
  const empNo = `EMP-${String(v.employee.number).padStart(4, "0")}`;

  const rows: [string, React.ReactNode][] = [
    ["اسم الموظف", v.employee.fullName], ["الرقم الوظيفي", <span key="n" dir="ltr">{empNo}</span>],
    ["المسمى الوظيفي", v.employee.jobTitle ?? "—"], ["الإدارة", v.employee.orgDepartment ?? "—"],
  ];

  return (
    <div className="space-y-4">
      <div className="print:hidden flex justify-end"><PrintButton /></div>
      <article className="mx-auto max-w-3xl bg-white p-10 text-[15px] leading-8 text-ink shadow-sm print:p-0 print:shadow-none">
        <header className="flex items-center justify-between border-b-4 border-brand-800 pb-4">
          <div>
            <p className="text-sm text-neutral-500">{company.legalName || BRAND.company}</p>
            <h1 className="text-2xl font-bold text-navy-900">قرار جزاء</h1>
            <p className="text-sm text-neutral-600">رقم: <span dir="ltr">{violationNumber(v.number)}</span> — التاريخ: {formatDate(v.decidedAt)}</p>
          </div>
          <Image src={BRAND.logoOnLight} alt={BRAND.short} width={120} height={66} className="h-auto w-24" />
        </header>

        <table className="mt-6 w-full text-sm">
          <tbody>
            {rows.map(([k, val]) => (
              <tr key={k} className="border-b border-neutral-200"><td className="w-40 py-2 text-neutral-500">{k}</td><td className="py-2 font-medium">{val}</td></tr>
            ))}
          </tbody>
        </table>

        <section className="mt-6 space-y-3">
          <p>
            بناءً على لائحة تنظيم العمل المعتمدة للمنشأة، وبعد إبلاغ الموظف كتابياً بالمخالفة المنسوبة إليه
            {v.reply ? " والاطلاع على إفادته" : " ومنحه مهلة لتقديم إفادته"}، فقد تقرر ما يلي:
          </p>
          <div className="rounded-xl border border-neutral-300 p-4 space-y-1">
            <p><b>المخالفة:</b> {v.type.name} <span className="text-sm text-neutral-500">({CATEGORY_LABELS[v.type.category]})</span></p>
            <p><b>تاريخ وقوعها:</b> {formatDate(v.occurredAt)} — <b>للمرة:</b> {ORDINAL[(v.occurrence ?? 1) - 1]} خلال 180 يوماً</p>
            <p><b>الجزاء:</b> <span className="font-bold text-brand-800">{v.penaltyText}</span></p>
            {v.deductionAmount && <p><b>مبلغ الحسم:</b> {formatSAR(v.deductionAmount)} — يُحسم من الراتب ابتداءً من شهر {v.deductFrom ? monthLabel(v.deductFrom) : "—"} بما لا يتجاوز أجر خمسة أيام في الشهر.</p>}
            {v.decisionNote && <p><b>ملاحظات:</b> {v.decisionNote}</p>}
          </div>
          <p className="text-sm text-neutral-600">يحق للموظف التظلم من هذا القرار وفق ما تنص عليه لائحة تنظيم العمل ونظام العمل.</p>
        </section>

        {replySig && <section className="mt-6 text-sm"><SignatureStamp sig={replySig} label="إفادة الموظف موقّعة إلكترونياً" /></section>}

        <section className="mt-12 grid grid-cols-2 gap-10 text-sm">
          <div className="space-y-8">
            <p className="font-semibold">الموارد البشرية</p>
            <p>الاسم: {v.decidedBy?.name ?? "................................"}</p>
            <p>التوقيع: ................................</p>
          </div>
          <div className="space-y-8">
            <p className="font-semibold">إقرار الموظف بالاستلام</p>
            <p>الاسم: {v.employee.fullName}</p>
            <p>التوقيع: ................................ التاريخ: ..../..../........</p>
          </div>
        </section>
        <footer className="mt-12 border-t border-neutral-200 pt-3 text-center text-xs text-neutral-500">
          {[company.legalName || BRAND.company, company.crNumber && `الرقم الموحد ${company.crNumber}`, company.address].filter(Boolean).join(" · ")}
        </footer>
      </article>
    </div>
  );
}
