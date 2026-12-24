// المؤقت الداخلي (بيئة Node فقط): يطلب مسار التذكيرات كل 10 دقائق، والتذكيرات نفسها تعمل مرة يومياً بعد 8 صباحاً
import { cronKey } from "./lib/cron-key";

export function startScheduler() {
  if (process.env.NEXT_PHASE === "phase-production-build" || process.env.DISABLE_CRON === "1") return;
  const url = `http://127.0.0.1:${process.env.PORT ?? 3000}/api/cron/reminders`;
  const tick = () =>
    fetch(url, { method: "POST", headers: { "x-cron-key": cronKey() } })
      .then(async (r) => {
        if (!r.ok) console.error("reminders tick:", r.status);
        else if (process.env.CRON_DEBUG === "1") console.log("reminders tick:", await r.text());
      })
      .catch(() => { /* الخادم لم يجهز بعد */ });
  setTimeout(tick, 90_000);
  setInterval(tick, 10 * 60_000);
}

// أي خطأ في السيرفر (صفحة أو إجراء أو API) يُسجَّل في «سجل الأخطاء» — المسار كنمط بدون أرقام سجلات
export async function reportRequestError(err: unknown, path: string, routePath?: string) {
  try {
    const e = err as Error & { digest?: string };
    // إعادة التوجيه و«غير موجود» ليست أخطاء
    if (typeof e?.digest === "string" && /^NEXT_(REDIRECT|NOT_FOUND|HTTP_ERROR_FALLBACK)/.test(e.digest)) return;
    const { recordError } = await import("./lib/error-log");
    await recordError({ source: "server", message: `${e?.name ?? "Error"}: ${e?.message ?? String(err)}`, path: routePath || path, stack: e?.stack, digest: e?.digest });
  } catch { /* تسجيل الخطأ لا يُسقط شيئاً */ }
}
