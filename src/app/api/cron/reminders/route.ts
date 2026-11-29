// يستدعيه المؤقت الداخلي (src/instrumentation.ts) كل 10 دقائق — التذكيرات نفسها تعمل مرة واحدة يومياً
import { validCronKey } from "@/lib/cron-key";
import { runDailyReminders } from "@/lib/reminders";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!validCronKey(req.headers.get("x-cron-key"))) return new Response("غير مسموح", { status: 403 });
  const force = new URL(req.url).searchParams.get("force") === "1";
  return Response.json(await runDailyReminders({ force }));
}
