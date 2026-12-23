// حماية الدخول من التخمين: قفل الحساب مؤقتاً + حد لمحاولات الجهاز الواحد
export const LOCK_AFTER = 5; // محاولات خاطئة متتالية
export const LOCK_MINUTES = 15;

// حد إضافي لكل عنوان IP (في الذاكرة — يكفي لخادم واحد): 20 محاولة خاطئة خلال 15 دقيقة
const IP_LIMIT = 20;
const IP_WINDOW_MS = 15 * 60_000;
const hits = new Map<string, number[]>();

function recent(ip: string, now = Date.now()) {
  const list = (hits.get(ip) ?? []).filter((t) => now - t < IP_WINDOW_MS);
  if (list.length) hits.set(ip, list);
  else hits.delete(ip);
  return list;
}
export function ipBlocked(ip: string | null) {
  return !!ip && recent(ip).length >= IP_LIMIT;
}
/** يُرجع true مرة واحدة لحظة بلوغ الجهاز حد الحظر (لتنبيه مدير النظام) */
export function ipFailed(ip: string | null) {
  if (!ip) return false;
  const list = recent(ip);
  list.push(Date.now());
  hits.set(ip, list);
  if (hits.size > 5000) hits.delete(hits.keys().next().value!);
  return list.length === IP_LIMIT;
}

// «بعد 12 دقيقة» / «بعد دقيقة»
export function lockText(until: Date, now = new Date()) {
  const m = Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 60_000));
  return m === 1 ? "بعد دقيقة" : m === 2 ? "بعد دقيقتين" : m <= 10 ? `بعد ${m} دقائق` : `بعد ${m} دقيقة`;
}
