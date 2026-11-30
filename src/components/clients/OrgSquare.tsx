import Link from "next/link";
import { orgInitials, tileFor } from "@/lib/crm";

// مربع كبير (4 في الصف): الشعار أو المربع الإبداعي في الأعلى، والاسم والرمز والحالة أسفله
export default function OrgSquare({ href, name, code, logo, badge, sub, footer, muted, cover, initials, tile, vip }: {
  href: string; name: string; code: string; logo: string | null;
  cover?: boolean; // صورة شخص تملأ المربع (بدل الشعار على خلفية بيضاء)
  initials?: string; // الأحرف بدل أحرف المنشأة
  tile?: string; // تدرج بديل للمربع
  badge?: React.ReactNode; // ركن علوي (مميز، متأخرة، حالة السجل)
  sub?: React.ReactNode; // سطر وصفي واحد
  footer?: React.ReactNode;
  muted?: boolean;
  vip?: boolean; // عميل مميز: إطار ذهبي + تاج
}) {
  return (
    <Link href={href} title={name}
      className={`group relative flex aspect-square flex-col overflow-hidden rounded-3xl bg-gradient-to-br from-navy-900 via-navy-800 to-[#1B3268] text-white shadow-lg shadow-black/30 transition hover:-translate-y-1 hover:shadow-2xl ${vip ? "border-[3px] border-gold-400 ring-4 ring-gold-500/25 hover:border-gold-300" : "border border-gold-500/35 hover:border-gold-500/80"} ${muted ? "opacity-60" : ""}`}>
      {vip && <span className="absolute left-1/2 top-1.5 z-10 -translate-x-1/2 text-2xl drop-shadow" role="img" aria-label="عميل مميز">👑</span>}
      <div className="relative h-[60%] shrink-0 overflow-hidden">
        {logo && cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt={name} className="absolute inset-0 h-full w-full object-cover object-top transition group-hover:scale-105" loading="lazy" />
        ) : logo ? (
          <div className="absolute inset-0 flex items-center justify-center bg-white p-[12%]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} alt={name} className="h-full w-full object-contain transition group-hover:scale-105" loading="lazy" />
          </div>
        ) : (
          <div className={`absolute inset-0 flex items-center justify-center bg-gradient-to-br ${tile ?? tileFor(name)}`} aria-hidden="true">
            <span className="absolute -left-8 -top-8 size-32 rotate-45 rounded-3xl bg-white/10" />
            <span className="absolute -bottom-10 -right-10 size-36 rotate-45 rounded-[2rem] bg-black/15" />
            <span className="relative font-display text-4xl font-extrabold text-white/95 transition group-hover:scale-110 sm:text-5xl">{initials ?? orgInitials(name)}</span>
          </div>
        )}
        <span dir="ltr" className="absolute right-2 top-2 rounded-lg sm:right-3 sm:top-3 bg-gradient-to-br from-[#F8EBC8] to-gold-500 px-2 py-0.5 font-display text-xs font-extrabold tracking-wide text-navy-950 shadow">{code}</span>
        {badge && <span className="absolute bottom-2 left-2 flex flex-wrap items-center gap-1 sm:bottom-auto sm:left-3 sm:top-3">{badge}</span>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col justify-center gap-0.5 px-3 py-2 sm:px-4 sm:py-3">
        <div className="truncate text-sm font-bold sm:text-base">{name}</div>
        {sub && <div className="truncate text-xs text-navy-100">{sub}</div>}
        {footer && <div className="mt-1 flex items-center gap-x-2 overflow-hidden whitespace-nowrap text-[11px]">{footer}</div>}
      </div>
    </Link>
  );
}
