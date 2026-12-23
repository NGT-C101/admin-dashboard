// صفحة عامة: «تابع معاملتك» — تعرض للعميل المرحلة والتعليقات الخارجية والتسليمات فقط (بدون تسجيل دخول)
import { shareCard } from "@/lib/share-card";
import Image from "next/image";
import { XCircle } from "lucide-react";
import ClientTxView, { loadClientTx } from "@/components/portal/ClientTxView";
import { BRAND } from "@/lib/brand";
import { validTrackToken } from "@/lib/track";

export async function generateMetadata() {
  return { ...(await shareCard("تابع معاملتك", "تابع مراحل معاملتك لحظة بلحظة")), title: "تابع معاملتك", robots: { index: false } };
}
export const dynamic = "force-dynamic";

export default async function TrackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const tx = validTrackToken(token) ? await loadClientTx({ trackToken: token }) : null;

  return (
    <main className="min-h-screen bg-[#e8ecf4] px-3 py-6 text-ink sm:py-10">
      <div className="mx-auto w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-xl">
        <div className="flex items-center justify-between gap-3 bg-[#0d1a3d] px-5 py-4 text-[#e7cf95]">
          <div><b className="font-display text-lg">تابع معاملتك</b><p className="text-xs text-white/80">{BRAND.company}</p></div>
          <Image src={BRAND.logoOnDark} alt={BRAND.short} width={80} height={44} className="h-9 w-auto" />
        </div>
        {!tx ? (
          <p className="flex items-center gap-2 p-6 font-bold text-red-700"><XCircle size={22} /> الرابط غير صالح أو أُوقف. يسعدنا تواصلكم معنا مباشرة.</p>
        ) : (
          <ClientTxView tx={tx} keys={{ token }} />
        )}
        <p className="border-t border-neutral-100 px-5 py-3 text-center text-[11px] text-neutral-500">{BRAND.slogan} · هذه الصفحة خاصة بكم، يرجى عدم مشاركة رابطها</p>
      </div>
    </main>
  );
}
