// رابط تقويم الموظف (iCal) — عام بالرمز السري فقط، تقرؤه تطبيقات التقويم كل ساعة تقريباً
import { db } from "@/lib/db";
import { staffEvents, toIcs, validCalendarToken } from "@/lib/staff-calendar";
import { BRAND } from "@/lib/brand";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/, "");
  if (!validCalendarToken(token)) return new Response("Not found", { status: 404 });
  const user = await db.user.findUnique({ where: { calendarToken: token }, select: { id: true, active: true, employee: { select: { id: true } } } });
  if (!user || !user.active) return new Response("Not found", { status: 404 });
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const ics = toIcs(await staffEvents({ id: user.id, employeeId: user.employee?.id ?? null }), `${proto}://${host}`, `مواعيدي — ${BRAND.short}`);
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="ngt-calendar.ics"',
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
