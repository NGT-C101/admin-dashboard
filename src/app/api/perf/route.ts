// يستقبل زمن فتح الصفحة من متصفح الموظف (المسار بلا أرقام سجلات + الزمن فقط)
import { getApiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { perfPath } from "@/lib/perf-path";

let lastPrune = 0;

export async function POST(req: Request) {
  const user = await getApiUser();
  if (!user) return new Response(null, { status: 204 });
  let body: { p?: unknown; ms?: unknown; k?: unknown };
  try { body = JSON.parse((await req.text()).slice(0, 500)); } catch { return new Response(null, { status: 400 }); }
  const ms = Math.round(Number(body.ms));
  if (typeof body.p !== "string" || !body.p.startsWith("/") || !Number.isFinite(ms) || ms <= 0 || ms > 60_000) return new Response(null, { status: 400 });
  await db.perfSample.create({ data: { path: perfPath(body.p), ms, kind: body.k === "load" ? "load" : "nav" } });
  // تنظيف ما مضى عليه 30 يوماً (مرة كل ساعة على الأكثر)
  if (Date.now() - lastPrune > 3600_000) {
    lastPrune = Date.now();
    await db.perfSample.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 30 * 86400_000) } } });
  }
  return new Response(null, { status: 204 });
}
