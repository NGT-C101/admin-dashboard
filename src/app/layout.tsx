import type { Metadata, Viewport } from "next";
// الخطوط محفوظة داخل المنصة (حزم @fontsource) بدل تنزيلها من Google أثناء البناء،
// حتى لا يتعطل تحديث السيرفر إذا تعذّر الوصول إلى Google Fonts
// خط موحّد للمنصة كلها (العناوين والبيانات والأرقام): IBM Plex Sans Arabic
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-500.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-600.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-700.css";
import "@fontsource/ibm-plex-sans-arabic/latin-400.css";
import "@fontsource/ibm-plex-sans-arabic/latin-500.css";
import "@fontsource/ibm-plex-sans-arabic/latin-600.css";
import "@fontsource/ibm-plex-sans-arabic/latin-700.css";
import "./tokens.css";
import "./globals.css";
import "./ngtc.css";
import "./visual.css";
import "./pro.css";
import "./identity.css";
import "./v3.css";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: BRAND.name,
  description: `${BRAND.company} — ${BRAND.slogan}`,
  robots: { index: false, follow: false },
  applicationName: BRAND.short,
  // تطبيق الجوال على آيفون: فتح بشاشة كاملة بعد «إضافة إلى الشاشة الرئيسية»
  appleWebApp: { capable: true, title: BRAND.short, statusBarStyle: "black" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0b1530",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" data-rail="1" suppressHydrationWarning>
      <head>
        {/* القائمة الجانبية أيقونات افتراضياً (قرار المالك)، وتُوسَّع بزر ☰ ويُحفظ الاختيار. الوضع الفاتح/الداكن وحالة القائمة و«تقليل الحركة» محفوظة على الجهاز — يُطبَّقان قبل الرسم حتى لا تومض الصفحة */}
        <script dangerouslySetInnerHTML={{ __html: `try{var D=document.documentElement,t=localStorage.getItem("ngt-theme");if(t==="auto"){D.dataset.themeMode="auto";t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}if(t==="light"||t==="dark")D.dataset.theme=t;var P=localStorage.getItem("ngt-palette");if(P==="sand"||P==="contrast")D.dataset.palette=P;var F=localStorage.getItem("ngt-fs");if(F==="lg"||F==="xl")D.dataset.fs=F;if(localStorage.getItem("ngt-density")==="compact")D.dataset.density="compact";if(localStorage.getItem("ngt-rail")==="0")delete document.documentElement.dataset.rail;if(localStorage.getItem("ngt-motion")==="reduce")document.documentElement.dataset.motion="reduce";if(sessionStorage.getItem("ngt-boot"))document.documentElement.dataset.boot="seen"}catch(e){}` }} />
      </head>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
