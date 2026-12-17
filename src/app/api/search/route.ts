import { NextResponse, type NextRequest } from "next/server";
import { getApiUser } from "@/lib/auth";
import { globalSearch } from "@/lib/search";

// نتائج البحث الفوري في الشريط العلوي
export async function GET(req: NextRequest) {
  const user = await getApiUser();
  if (!user || user.mustChangePassword) return NextResponse.json({ groups: [] }, { status: 401 });
  const groups = await globalSearch(user, req.nextUrl.searchParams.get("q") ?? "", 4);
  return NextResponse.json({ groups }, { headers: { "Cache-Control": "no-store" } });
}
