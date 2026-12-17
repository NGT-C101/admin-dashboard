// بوابة العميل: رابط سري واحد يجمع المعاملات والفواتير والتراخيص وطلب الخدمة والتواصل (بلا تسجيل دخول)
import type { Metadata } from "next";
import Image from "next/image";
import { XCircle } from "lucide-react";
import PortalNav from "@/components/portal/PortalNav";
import { BRAND } from "@/lib/brand";
import { portalClient } from "@/lib/client-portal";
import { db } from "@/lib/db";
import { validPortalToken } from "@/lib/portal";
import PortalApp from "@/components/portal/PortalApp";

// بيان تطبيق خاص بكل عميل (بدل بيان منصة الموظفين)، حتى يُثبَّت رابط بوابته كتطبيق مستقل
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const ok = validPortalToken(token);
  return {
    title: { default: "بوابة العميل", template: "%s — بوابة العميل" },
    robots: { index: false, follow: false },
    manifest: ok ? `/portal/${token}/manifest.webmanifest` : null,
    applicationName: `${BRAND.short} عملاء`,
    appleWebApp: { capable: true, title: `${BRAND.short} عملاء`, statusBarStyle: "black" },
    icons: { apple: "/app/client-192.png" },
  };
}
export const dynamic = "force-dynamic";

export default async function PortalLayout({ children, params }: { children: React.ReactNode; params: Promise<{ token: string }> }) {
  const { token } = await params;
  const client = await portalClient(token);
  const unread = client ? await db.clientMessage.count({ where: { clientId: client.id, byClient: false, readAt: null } }) : 0;

  return (
    <main className="min-h-screen bg-[#e8ecf4] px-3 py-6 text-ink sm:py-10">
      <div className="mx-auto w-full max-w-4xl overflow-hidden rounded-3xl bg-white shadow-xl">
        <header className="space-y-4 bg-[#0d1a3d] px-5 pb-3 pt-4 text-[#e7cf95]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <b className="font-display text-lg">بوابة العميل</b>
              <p className="text-xs text-white/80">{client ? client.name : BRAND.company}</p>
            </div>
            <Image src={BRAND.logoOnDark} alt={BRAND.short} width={80} height={44} className="h-9 w-auto" />
          </div>
          {client && <PortalNav token={token} unread={unread} />}
          {client && <PortalApp token={token} />}
        </header>
        {client ? children : (
          <p className="flex items-center gap-2 p-6 font-bold text-red-700"><XCircle size={22} aria-hidden="true" /> الرابط غير صالح أو أُوقف. يسعدنا تواصلكم معنا مباشرة.</p>
        )}
        <p className="border-t border-neutral-100 px-5 py-3 text-center text-[11px] text-neutral-500">{BRAND.company} · {BRAND.slogan} · هذه البوابة خاصة بمنشأتكم، يرجى عدم مشاركة رابطها مع غير المختصين</p>
      </div>
    </main>
  );
}
