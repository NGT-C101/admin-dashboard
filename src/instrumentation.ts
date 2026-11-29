// يعمل مرة واحدة عند تشغيل الخادم: مؤقت داخلي للتذكيرات اليومية (بدلاً من cron على السيرفر)
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startScheduler } = await import("./instrumentation-node");
    startScheduler();
  }
}
