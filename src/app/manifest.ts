// بيان تطبيق الويب (PWA): يتيح تثبيت المنصة على الجوال كتطبيق بأيقونة وشاشة كاملة
import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: BRAND.name,
    short_name: BRAND.short,
    description: `${BRAND.company} — ${BRAND.slogan}`,
    lang: "ar",
    dir: "rtl",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#09101f",
    theme_color: "#0b1530",
    categories: ["business", "productivity"],
    icons: [
      { src: "/app/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "يومي", url: "/requests/today", icons: [{ src: "/app/icon-192.png", sizes: "192x192" }] },
      { name: "المعاملات", url: "/requests/all", icons: [{ src: "/app/icon-192.png", sizes: "192x192" }] },
      { name: "العملاء", url: "/clients/directory", icons: [{ src: "/app/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
