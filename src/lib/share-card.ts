import "server-only";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { BRAND } from "@/lib/brand";

// كارت معاينة الرابط (واتساب وغيره): صورة NGT عامة فقط — لا اسم عميل ولا أي بيانات
export async function shareCard(title: string, description = `${BRAND.company} — ${BRAND.slogan}`): Promise<Metadata> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const image = { url: "/brand/og-card.png", width: 1200, height: 630, alt: BRAND.short };
  return {
    metadataBase: new URL(`${proto}://${host}`),
    openGraph: { type: "website", siteName: BRAND.short, title, description, images: [image], locale: "ar_SA" },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}
