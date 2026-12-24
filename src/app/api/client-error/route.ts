// أخطاء متصفح الموظف (JavaScript) — للموظفين المسجّلين فقط، بحد أقصى للحجم والعدد
import { getApiUser } from "@/lib/auth";
import { recordError } from "@/lib/error-log";

const perUser = new Map<string, { t: number; n: number }>();

export async function POST(req: Request) {
  const user = await getApiUser();
  if (!user) return new Response(null, { status: 204 });
  const now = Date.now(), r = perUser.get(user.id);
  if (r && now - r.t < 600_000 && r.n >= 20) return new Response(null, { status: 204 });
  perUser.set(user.id, r && now - r.t < 600_000 ? { t: r.t, n: r.n + 1 } : { t: now, n: 1 });
  let b: { m?: unknown; p?: unknown; s?: unknown; d?: unknown };
  try { b = JSON.parse((await req.text()).slice(0, 4000)); } catch { return new Response(null, { status: 400 }); }
  if (typeof b.m !== "string" || typeof b.p !== "string" || !b.p.startsWith("/")) return new Response(null, { status: 400 });
  await recordError({ source: "client", message: b.m, path: b.p, stack: typeof b.s === "string" ? b.s : null, digest: typeof b.d === "string" ? b.d.slice(0, 40) : null, userId: user.id });
  return new Response(null, { status: 204 });
}
