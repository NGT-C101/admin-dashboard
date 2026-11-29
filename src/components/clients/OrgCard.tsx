import Link from "next/link";
import { orgInitials, tileFor } from "@/lib/crm";

// بطاقة عميل أو شركة بنفس هوية «البطاقة الفاخرة» للموظفين: الشعار أو المربع الإبداعي على جانب، والرمز في شارة ذهبية
export default function OrgCard({ href, name, code, logo, top, lines, footer, muted }: {
  href: string; name: string; code: string; logo: string | null;
  top?: React.ReactNode; // شارات بجانب الرمز (مميز، تنبيه…)
  lines: React.ReactNode[]; // أسطر وصفية
  footer?: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <Link href={href}
      className={`group flex min-h-40 overflow-hidden rounded-2xl border border-gold-500/35 bg-gradient-to-br from-navy-900 via-navy-800 to-[#1B3268] text-white shadow-lg shadow-black/30 transition hover:-translate-y-0.5 hover:border-gold-500/70 hover:shadow-xl ${muted ? "opacity-60" : ""}`}>
      {logo ? (
        <div className="flex w-[34%] shrink-0 items-center justify-center bg-white p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} alt={name} className="max-h-28 w-full object-contain" loading="lazy" />
        </div>
      ) : (
        <div className={`relative flex w-[34%] shrink-0 items-center justify-center overflow-hidden bg-gradient-to-br ${tileFor(name)}`} aria-hidden="true">
          <span className="absolute -left-6 -top-6 size-24 rotate-45 rounded-2xl bg-white/10" />
          <span className="absolute -bottom-8 -right-8 size-28 rotate-45 rounded-3xl bg-black/15" />
          <span className="relative font-display text-4xl font-extrabold text-white/95">{orgInitials(name)}</span>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1 p-4">
        <div className="flex items-start justify-between gap-2">
          <span dir="ltr" className="rounded-lg bg-gradient-to-br from-[#F8EBC8] to-gold-500 px-2 py-0.5 font-display text-[13px] font-extrabold tracking-wide text-navy-950">{code}</span>
          <span className="flex items-center gap-1">{top}</span>
        </div>
        <div className="mt-1 truncate text-base font-bold">{name}</div>
        {lines.filter(Boolean).map((l, i) => <div key={i} className="truncate text-xs text-navy-100">{l}</div>)}
        {footer && <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-2 text-[11px]">{footer}</div>}
      </div>
    </Link>
  );
}
