// عدّاد استهلاك الباقة الشهرية
import Link from "next/link";
import type { PackageUsage } from "@/lib/client-service";

export default function PackageMeter({ u, link }: { u: PackageUsage; link?: boolean }) {
  const over = u.used > u.quota, warn = !over && u.pct >= 80;
  const bar = over ? "bg-rose-500" : warn ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {link ? <Link href={`/clients/contracts/${u.contractId}`} className="link font-medium">{u.title}</Link> : <span className="font-medium">استهلاك الباقة هذا الشهر</span>}
        <span className="ms-auto tabular-nums text-neutral-600">{u.used} من {u.quota} معاملة</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-neutral-100" role="progressbar" aria-valuenow={u.used} aria-valuemax={u.quota}>
        <div className={`h-full ${bar}`} style={{ width: `${Math.min(100, u.pct)}%` }} />
      </div>
      {over && <p className="text-xs text-rose-600">تجاوز العميل الباقة بـ {u.used - u.quota} معاملة — تُحتسب خارج الباقة.</p>}
      {warn && <p className="text-xs text-amber-700">استُهلك {u.pct}% من الباقة.</p>}
    </div>
  );
}
