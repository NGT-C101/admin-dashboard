// إطار صفحات الوظائف العامة
import Image from "next/image";
import Link from "next/link";
import { BRAND } from "@/lib/brand";

export const inputCls = "w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-[#0d1a3d] focus:outline-none focus:ring-2 focus:ring-[#0d1a3d]/15";

export default function JobsShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[#e8ecf4] px-3 py-6 text-ink sm:py-10">
      <div className="mx-auto w-full max-w-2xl overflow-hidden rounded-3xl bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 bg-[#0d1a3d] px-5 py-4 text-[#e7cf95]">
          <Link href="/jobs" prefetch={false}><b className="font-display text-lg">الوظائف المتاحة</b><p className="text-xs text-white/80">{BRAND.company}</p></Link>
          <Image src={BRAND.logoOnDark} alt={BRAND.short} width={80} height={44} className="h-9 w-auto" />
        </div>
        {children}
        <p className="border-t border-neutral-100 px-5 py-3 text-center text-[11px] text-neutral-500">{BRAND.slogan}</p>
      </div>
    </main>
  );
}
