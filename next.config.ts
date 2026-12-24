import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // قراءة المستندات (OCR) تعمل بعمّال Node منفصل وملفات WASM — لا تُحزم داخل الكود
  serverExternalPackages: ["tesseract.js", "tesseract.js-core"],
  output: process.env.STANDALONE === "0" ? undefined : "standalone", // نسخة خفيفة للتشغيل داخل Docker
  experimental: {
    serverActions: { bodySizeLimit: "11mb" }, // رفع مستندات لحد 10 ميجا
    webpackMemoryOptimizations: true, // بناء أقل استهلاكاً للذاكرة (السيرفر ذاكرته محدودة)
    cpus: 1, // عامل بناء واحد بدل عدة عمّال متوازية: أبطأ قليلاً لكن لا تنفد الذاكرة
  },
  // الفحص (lint) يُشغَّل أثناء التطوير وقبل الدمج؛ تشغيله داخل بناء السيرفر يستهلك ذاكرة إضافية
  eslint: { ignoreDuringBuilds: true },
  // عامل الخدمة لتطبيق الجوال: يُجلب دائماً من الخادم حتى تصل تحديثاته فوراً
  async headers() {
    // ترويسات أمان عامة: منع تضمين المنصة داخل إطار (clickjacking)، منع تخمين نوع الملف، وإجبار HTTPS
    const security = [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Strict-Transport-Security", value: "max-age=31536000" },
      { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), payment=()" },
    ];
    // روابط فيها رمز سري في المسار (البوابة، كشف الحساب، التقويم، التتبع، الشاشة): لا نرسل الرابط لأي موقع خارجي
    const tokenPaths = ["/portal/:path*", "/account/:path*", "/cal/:path*", "/track/:path*", "/board/:path*", "/verify/:path*"];
    return [
      { source: "/:path*", headers: security },
      ...tokenPaths.map((source) => ({ source, headers: [{ key: "Referrer-Policy", value: "no-referrer" }] })),
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] },
    ];
  },
};

export default nextConfig;
