// أي صفحة غير صفحة الدخول تحتاج تسجيل دخول
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, decryptSession } from "@/lib/session";

export async function middleware(req: NextRequest) {
  const session = await decryptSession(req.cookies.get(SESSION_COOKIE)?.value);
  const isLogin = req.nextUrl.pathname === "/login";

  if (!session && !isLogin) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  if (session && isLogin) {
    // جلسة أُبطلت (تغيير كلمة المرور، إيقاف الحساب…): نحذف الكوكي ونعرض صفحة الدخول
    if (req.nextUrl.searchParams.has("expired")) {
      const res = NextResponse.next();
      res.cookies.delete(SESSION_COOKIE);
      return res;
    }
    return NextResponse.redirect(new URL("/", req.url));
  }
  // مسار الصفحة للتخطيط (لإلزام التحقق بخطوتين مع إبقاء «حسابي» متاحة)
  const h = new Headers(req.headers);
  h.set("x-pathname", req.nextUrl.pathname);
  return NextResponse.next({ request: { headers: h } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|brand/|app/|manifest.webmanifest|sw.js|offline.html|robots.txt|api/health|api/cron/|verify/|survey/|track/|request/|account/|portal/|board/|cal/|api/pay/|payi/|jobs).*)"],
};
