import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: process.env.STANDALONE === "0" ? undefined : "standalone", // نسخة خفيفة للتشغيل داخل Docker
  experimental: {
    serverActions: { bodySizeLimit: "11mb" }, // رفع مستندات لحد 10 ميجا
  },
  // عامل الخدمة لتطبيق الجوال: يُجلب دائماً من الخادم حتى تصل تحديثاته فوراً
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] }];
  },
};

export default nextConfig;
