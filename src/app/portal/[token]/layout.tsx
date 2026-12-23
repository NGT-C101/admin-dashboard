// بوابة العميل: رابط سري واحد يجمع المعاملات والفواتير والتراخيص وطلب الخدمة والتواصل (بلا تسجيل دخول)
import type { Metadata } from "next";
import Image from "next/image";
import { XCircle } from "lucide-react";
import PortalNav from "@/components/portal/PortalNav";
import { BRAND } from "@/lib/brand";
import { portalClient, portalPendingSign } from "@/lib/client-portal";
import { riyadhToday } from "@/lib/time";
import { db } from "@/lib/db";
import { validPortalToken } from "@/lib/portal";
import PortalApp from "@/components/portal/PortalApp";
import PortalLang from "@/components/portal/PortalLang";
import { portalT } from "@/lib/portal-i18n";
import { getReferralPolicy } from "@/lib/referrals";

// بيان تطبيق خاص بكل عميل (بدل بيان منصة الموظفين)، حتى يُثبَّت رابط بوابته كتطبيق مستقل
import { shareCard } from "@/lib/share-card";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const ok = validPortalToken(token);
  const { t } = await portalT();
  return {
    ...(await shareCard(t.portal)),
    title: { default: t.portal, template: `%s — ${t.portal}` },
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
  const { lang, t } = await portalT();
  const unread = client ? await db.clientMessage.count({ where: { clientId: client.id, byClient: false, readAt: null } }) : 0;
  const pending = client ? (await portalPendingSign(client.id, riyadhToday())).count : 0;
  // تبويب «رشّح لنا» يظهر ما دام البرنامج مفعّلاً، أو للعميل الذي لديه مكافآت سابقة
  const referrals = client ? (await getReferralPolicy(db)).enabled || (await db.referralReward.count({ where: { referrerId: client.id } })) > 0 : false;

  return (
    <main lang={lang} dir={t.dir} className="min-h-screen bg-[#e8ecf4] px-3 py-6 text-ink sm:py-10 print:bg-white print:p-0">
      <div className="mx-auto w-full max-w-4xl overflow-hidden rounded-3xl bg-white shadow-xl print:max-w-none print:rounded-none print:shadow-none">
        <header className="space-y-4 bg-[#0d1a3d] px-5 pb-3 pt-4 text-[#e7cf95]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <b className="font-display text-lg">{t.portal}</b>
              <p className="text-xs text-white/80">{client ? client.name : lang === "en" ? BRAND.short : BRAND.company}</p>
            </div>
            <div className="flex items-center gap-3">
              {client && <span className="print:hidden"><PortalLang token={token} label={t.switchTo} to={lang === "en" ? "ar" : "en"} /></span>}
              <Image src={BRAND.logoOnDark} alt={BRAND.short} width={80} height={44} className="h-9 w-auto" />
            </div>
          </div>
          {client && <div className="space-y-4 print:hidden"><PortalNav token={token} unread={unread} pending={pending} referrals={referrals} labels={t.nav} /><PortalApp token={token} t={t.app} /></div>}
        </header>
        {client ? children : (
          <p className="flex items-center gap-2 p-6 font-bold text-red-700"><XCircle size={22} aria-hidden="true" /> {t.badLink}</p>
        )}
        <p className="border-t border-neutral-100 px-5 py-3 text-center text-[11px] text-neutral-500">{lang === "en" ? BRAND.short : <>{BRAND.company} · {BRAND.slogan}</>} · {t.footer}</p>
      </div>
    </main>
  );
}
