// مفتاح داخلي يتحقق به مسار المهام المجدولة من أن الطلب صادر من الخادم نفسه (مشتق من SESSION_SECRET)
import { createHash, timingSafeEqual } from "crypto";

export function cronKey() {
  return createHash("sha256").update(`ngt-cron:${process.env.SESSION_SECRET ?? ""}`).digest("hex");
}

export function validCronKey(given: string | null) {
  if (!given || !process.env.SESSION_SECRET) return false;
  const a = Buffer.from(given), b = Buffer.from(cronKey());
  return a.length === b.length && timingSafeEqual(a, b);
}
