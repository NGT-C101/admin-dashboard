import type { Metadata } from "next";
// الخطوط محفوظة داخل المنصة (حزم @fontsource) بدل تنزيلها من Google أثناء البناء،
// حتى لا يتعطل تحديث السيرفر إذا تعذّر الوصول إلى Google Fonts
// خط الواجهة: IBM Plex Sans Arabic — واضح في الجداول والأحجام الصغيرة
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-500.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-600.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-700.css";
import "@fontsource/ibm-plex-sans-arabic/latin-400.css";
import "@fontsource/ibm-plex-sans-arabic/latin-500.css";
import "@fontsource/ibm-plex-sans-arabic/latin-600.css";
import "@fontsource/ibm-plex-sans-arabic/latin-700.css";
// خط العناوين: Noto Kufi Arabic — كوفي هندسي حديث
import "@fontsource/noto-kufi-arabic/arabic-500.css";
import "@fontsource/noto-kufi-arabic/arabic-700.css";
import "@fontsource/noto-kufi-arabic/arabic-800.css";
import "@fontsource/noto-kufi-arabic/latin-500.css";
import "@fontsource/noto-kufi-arabic/latin-700.css";
import "@fontsource/noto-kufi-arabic/latin-800.css";
// أرقام وعناوين التصميم الجديد: Alexandria
import "@fontsource/alexandria/arabic-500.css";
import "@fontsource/alexandria/arabic-600.css";
import "@fontsource/alexandria/arabic-700.css";
import "@fontsource/alexandria/latin-500.css";
import "@fontsource/alexandria/latin-600.css";
import "@fontsource/alexandria/latin-700.css";
import "./globals.css";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: BRAND.name,
  description: `${BRAND.company} — ${BRAND.slogan}`,
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        {/* الوضع الفاتح/الداكن المحفوظ على الجهاز — يُطبَّق قبل الرسم حتى لا تومض الصفحة */}
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("ngt-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}` }} />
      </head>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
