import Link from "next/link";
import type { EmployeeStatus } from "@prisma/client";
import { BellRing, KeyRound } from "lucide-react";
import { photoUrl } from "@/components/EmployeeAvatar";
import { initials } from "@/lib/hr";
import { EMPLOYEE_STATUS_LABELS, serviceText } from "@/lib/hr";

export const empNo = (n: number) => `EMP-${String(n).padStart(4, "0")}`;

const STATUS_DOT: Record<EmployeeStatus, string> = {
  ACTIVE: "text-emerald-300", ON_LEAVE: "text-sky-300", SUSPENDED: "text-amber-300", TERMINATED: "text-rose-300",
};

// «البطاقة الفاخرة» (اختيار المالك): كحلية بإطار ذهبي، الصورة كبيرة على جانب، والرقم الوظيفي في شارة ذهبية
export default function EmployeeCard({ e, href, alerts = 0, extra }: {
  e: {
    id: string; number: number; fullName: string; jobTitle: string; orgDepartment: string | null; status: EmployeeStatus;
    hireDate: Date; terminationDate: Date | null; photoKey: string | null; photoUpdatedAt: Date | null;
    manager?: { fullName: string } | null; position?: { title: string } | null; hasLogin?: boolean;
  };
  href: string; alerts?: number; extra?: React.ReactNode;
}) {
  const photo = photoUrl(e);
  return (
    <Link href={href}
      className={`group flex min-h-44 overflow-hidden rounded-2xl border border-gold-500/35 bg-gradient-to-br from-navy-900 via-navy-800 to-[#1B3268] text-white shadow-lg shadow-black/30 transition hover:-translate-y-0.5 hover:border-gold-500/70 hover:shadow-xl ${e.status === "TERMINATED" ? "opacity-60" : ""}`}>
      <div className="relative w-[38%] shrink-0 bg-gradient-to-br from-[#c9b38a] to-[#8a6d3b]">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt={e.fullName} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center font-display text-4xl font-extrabold text-white/90" aria-hidden="true">{initials(e.fullName)}</div>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1 p-4">
        <div className="flex items-start justify-between gap-2">
          <span dir="ltr" className="rounded-lg bg-gradient-to-br from-[#F8EBC8] to-gold-500 px-2 py-0.5 font-display text-[13px] font-extrabold tracking-wide text-navy-950">{empNo(e.number)}</span>
          {alerts > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-[11px] text-amber-200" title="تنبيهات"><BellRing size={11} /> {alerts}</span>}
        </div>
        <div className="mt-1 truncate text-base font-bold">{e.fullName}</div>
        <div className="truncate text-xs text-navy-100">{e.jobTitle}{e.orgDepartment ? ` · ${e.orgDepartment}` : ""}</div>
        {e.manager && <div className="truncate text-xs text-navy-200">المدير: {e.manager.fullName}</div>}
        {e.position && <span className="mt-1 self-start rounded-full bg-brand-600 px-2 py-0.5 text-[11px]">{e.position.title}</span>}
        <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-2 text-[11px]">
          <span className={STATUS_DOT[e.status]}>● {EMPLOYEE_STATUS_LABELS[e.status]}</span>
          <span className="text-navy-200">· {serviceText(e.hireDate, e.terminationDate ?? undefined)}</span>
          {e.hasLogin === false && <span className="inline-flex items-center gap-0.5 text-navy-300"><KeyRound size={10} /> بدون حساب</span>}
        </div>
        {extra}
      </div>
    </Link>
  );
}
