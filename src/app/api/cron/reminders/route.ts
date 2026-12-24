// يستدعيه المؤقت الداخلي (src/instrumentation.ts) كل 10 دقائق — التذكيرات نفسها تعمل مرة واحدة يومياً
import { validCronKey } from "@/lib/cron-key";
import { publishDue } from "@/lib/announcements";
import { runAbsenceAlerts, runDailyReminders } from "@/lib/reminders";
import { runClientPushSweep, runClientReportPush } from "@/lib/client-push";
import { runOnlinePaySweep } from "@/lib/online-pay";
import { runErrorAlerts, runHealthWatch } from "@/lib/error-log";
import { runClientMessaging, runMonthlyEmail } from "@/lib/messaging-run";
import { runFileCheck, runMonthlyReportNotice, runUserReminders } from "@/lib/ease-sweeps";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!validCronKey(req.headers.get("x-cron-key"))) return new Response("غير مسموح", { status: 403 });
  const force = new URL(req.url).searchParams.get("force") === "1";
  // الإعلانات المجدولة تُنشر في كل نبضة (كل 10 دقائق)، والتذكيرات مرة يومياً
  const published = await publishDue().catch((e) => { console.error("publishDue failed", e); return 0; });
  const absent = await runAbsenceAlerts().catch((e) => { console.error("absence alerts failed", e); return 0; });
  // إشعارات تطبيق العملاء (مجمّعة كل نبضة)
  const clientPush = await runClientPushSweep().catch((e) => { console.error("client push failed", e); return null; });
  const clientReport = await runClientReportPush().catch((e) => { console.error("client report push failed", e); return null; });
  // الدفع الإلكتروني: التحقق من الروابط المعلّقة لو فات إشعار المزوّد
  const onlinePay = await runOnlinePaySweep().catch((e) => { console.error("online pay sweep failed", e); return null; });
  // تسهيلات: «فكّرني» كل نبضة، وإشعار التقرير الشهري يوم 1، وفحص الملفات مرة يومياً
  const myReminders = await runUserReminders().catch((e) => { console.error("user reminders failed", e); return 0; });
  const monthly = await runMonthlyReportNotice().catch((e) => { console.error("monthly notice failed", e); return 0; });
  const files = await runFileCheck().catch((e) => { console.error("file check failed", e); return null; });
  // راحة البال: صحة السيرفر (مرة يومياً لكل مشكلة) والأخطاء الجديدة (مرة كل ساعة على الأكثر)
  const health = await runHealthWatch().catch((e) => { console.error("health watch failed", e); return null; });
  const errors = await runErrorAlerts().catch((e) => { console.error("error alerts failed", e); return null; });
  // التواصل الأوتوماتيكي مع العملاء (واتساب/SMS) والتقرير الشهري بالإيميل — كلها مقفولة حتى التفعيل
  const messaging = await runClientMessaging().catch((e) => { console.error("client messaging failed", e); return null; });
  const monthlyEmail = await runMonthlyEmail().catch((e) => { console.error("monthly email failed", e); return 0; });
  return Response.json({ health, errors, messaging, monthlyEmail, ...(await runDailyReminders({ force })), published, absent, clientPush, clientReport, onlinePay, myReminders, monthly, files });
}
