// تبديل لغة بوابة العميل (عربي / English) وحفظها في كوكي خاصة بمسار البوابة
import { NextResponse } from "next/server";
import { LANG_COOKIE } from "@/lib/portal-i18n";
import { validPortalToken } from "@/lib/portal";

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const url = new URL(req.url);
  const base = `/portal/${token}`;
  if (!validPortalToken(token)) return new Response("Not found", { status: 404 });
  const next = url.searchParams.get("next") ?? "";
  // الرجوع لنفس الصفحة داخل البوابة فقط
  const dest = next === base || (next.startsWith(`${base}/`) && !next.includes("//") && !next.includes("\\")) ? next : base;
  const res = NextResponse.redirect(new URL(dest, url.origin), 303);
  res.cookies.set(LANG_COOKIE, url.searchParams.get("l") === "en" ? "en" : "ar", { path: "/portal", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true, secure: url.protocol === "https:" });
  return res;
}
