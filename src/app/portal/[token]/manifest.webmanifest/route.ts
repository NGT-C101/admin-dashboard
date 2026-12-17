// بيان تطبيق العملاء: كل عميل يثبّت بوابته الخاصة (رابطه السري) كتطبيق مستقل على جواله
import { BRAND } from "@/lib/brand";
import { portalClient } from "@/lib/client-portal";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await portalClient(token))) return new Response("Not found", { status: 404 });
  const base = `/portal/${token}`;
  const body = {
    id: base,
    name: `${BRAND.short} — بوابة العملاء`,
    short_name: `${BRAND.short} عملاء`,
    description: "متابعة معاملاتكم وفواتيركم والتواصل مع فريقنا",
    lang: "ar",
    dir: "rtl",
    start_url: base,
    scope: base, // الرمز بطول ثابت، فلا يتداخل نطاق عميل مع آخر
    display: "standalone",
    orientation: "portrait",
    background_color: "#e8ecf4",
    theme_color: "#0d1a3d",
    icons: [
      { src: "/app/client-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app/client-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app/client-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "المعاملات", url: `${base}/transactions`, icons: [{ src: "/app/client-192.png", sizes: "192x192" }] },
      { name: "الفواتير", url: `${base}/invoices`, icons: [{ src: "/app/client-192.png", sizes: "192x192" }] },
      { name: "تواصل", url: `${base}/messages`, icons: [{ src: "/app/client-192.png", sizes: "192x192" }] },
    ],
  };
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
