import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { BRAND } from "@/lib/brand";
import PageIcon from "./PageIcon";

type Crumb = { label: string; href?: string };

// رأس الصفحة الموحّد في المنصة كلها: لوح كحلي بأيقونة ذهبية وأفق الرياض يذوب على اليسار، والإجراءات بجانبه
export default function PageHeader({
  title, crumbs, actions, subtitle,
}: { title: string; crumbs?: Crumb[]; actions?: React.ReactNode; subtitle?: React.ReactNode }) {
  return (
    <div className="ng-head flex flex-wrap items-center justify-between gap-4 print:!bg-none print:!border-0 print:!shadow-none print:!p-0">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={BRAND.skyline} alt="" aria-hidden="true" className="ng-head-sky print:hidden" />
      <div className="flex min-w-0 items-center gap-3.5">
        <span className="ng-head-ic print:hidden"><PageIcon /></span>
        <div className="min-w-0">
          {crumbs && (
            <nav aria-label="مسار الصفحة" className="ng-crumbs flex flex-wrap items-center gap-1 mb-0.5">
              {crumbs.map((c, i) => (
                <span key={i} className="flex items-center gap-1">
                  {c.href ? <Link href={c.href}>{c.label}</Link> : c.label}
                  {i < crumbs.length - 1 && <ChevronLeft size={14} aria-hidden="true" />}
                </span>
              ))}
            </nav>
          )}
          <h1 className="print:!text-black">{title}</h1>
          {subtitle && <p className="ng-sub-text">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="relative flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
