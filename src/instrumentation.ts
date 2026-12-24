// يعمل مرة واحدة عند تشغيل الخادم: مؤقت داخلي للتذكيرات اليومية (بدلاً من cron على السيرفر)
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startScheduler } = await import("./instrumentation-node");
    startScheduler();
  }
}

// أي خطأ في السيرفر (صفحة أو إجراء أو API) يُسجَّل في «سجل الأخطاء» — المسار كنمط بدون أرقام سجلات
export async function onRequestError(
  err: unknown,
  request: { path: string; method: string },
  context: { routerKind: string; routePath: string; routeType: string },
) {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { reportRequestError } = await import("./instrumentation-node");
    await reportRequestError(err, request.path, context.routePath);
  }
}
