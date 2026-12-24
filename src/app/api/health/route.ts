// للمراقبة الخارجية (مثل UptimeRobot): 200 لو المنصة وقاعدة البيانات تعمل، 503 لو لا — بلا أي تفاصيل
import { baseDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await Promise.race([baseDb.$queryRaw`select 1`, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 5000))]);
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
