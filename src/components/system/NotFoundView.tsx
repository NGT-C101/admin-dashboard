// صفحة «غير موجودة» بهوية المنصة (داخل الإطار وخارجه)
import Link from "next/link";
import { Home, Search, SearchX } from "lucide-react";
import { BRAND } from "@/lib/brand";
import BackButton from "./BackButton";

export default function NotFoundView({ standalone = false }: { standalone?: boolean }) {
  return (
    <div className={`flex items-center justify-center ${standalone ? "min-h-screen p-6" : "min-h-[60vh]"}`}>
      <section className="shell-dark relative w-full max-w-lg overflow-hidden rounded-3xl border border-white/10 p-8 text-center shadow-2xl shadow-black/40">
        <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(420px_220px_at_50%_0%,rgba(212,165,72,0.22),transparent_70%),linear-gradient(to_bottom,var(--color-navy-800),var(--color-navy-950))]" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BRAND.skyline} alt="" aria-hidden="true" className="err-sky pointer-events-none absolute inset-x-0 bottom-0 h-2/5 w-full object-cover object-bottom opacity-25" />
        <div className="relative space-y-4">
          <span className="err-float mx-auto flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-gold-300 to-gold-600 text-navy-950" aria-hidden="true"><SearchX size={30} /></span>
          <p className="font-display text-6xl font-extrabold tabular-nums text-gold-300">404</p>
          <h1 className="text-2xl font-bold text-white">الصفحة غير موجودة</h1>
          <p className="text-navy-100">ربما نُقلت الصفحة أو حُذفت، أو أن الرابط غير صحيح، أو لا تملك صلاحية الوصول إليها.</p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Link href="/" className="btn-primary"><Home size={16} aria-hidden="true" /> الصفحة الرئيسية</Link>
            <BackButton className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20" />
            {!standalone && <Link href="/search" className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20"><Search size={16} aria-hidden="true" /> البحث في المنصة</Link>}
          </div>
        </div>
      </section>
    </div>
  );
}
