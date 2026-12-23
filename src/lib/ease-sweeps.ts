import "server-only";
// مهام دورية للتسهيلات: تذكيرات «فكّرني»، إشعار التقرير الشهري يوم 1، وفحص الملفات اليومي
import { baseDb, db } from "./db";
import { findMissingFiles } from "./file-check";
import { notify } from "./notifications";

// «فكّرني»: كل نبضة (10 دقائق) — إشعار لصاحب التذكير فقط
export async function runUserReminders(now = new Date()) {
  const due = await db.userReminder.findMany({ where: { sentAt: null, remindAt: { lte: now } }, orderBy: { remindAt: "asc" }, take: 200 });
  let sent = 0;
  for (const r of due) {
    // نحجز التذكير أولاً حتى لا يُرسل مرتين لو تزامنت نبضتان
    const claimed = await db.userReminder.updateMany({ where: { id: r.id, sentAt: null }, data: { sentAt: now } });
    if (!claimed.count) continue;
    await notify({ to: [r.userId], actorId: null, kind: "TASK", href: r.href, title: `⏰ تذكير: ${r.title}`, body: r.note ?? "طلبت تذكيرك بهذا الآن" });
    sent++;
  }
  // تنظيف التذكيرات المُرسلة الأقدم من 60 يوماً
  if (due.length) await db.userReminder.deleteMany({ where: { sentAt: { lt: new Date(now.getTime() - 60 * 86400_000) } } });
  return sent;
}

const riyadh = (d: Date) => new Date(d.getTime() + 3 * 3600_000);

// يوم 1 من كل شهر بعد التاسعة صباحاً: تنبيه المدراء بأن تقرير الشهر الماضي جاهز (نص عام بلا أرقام)
export async function runMonthlyReportNotice(now = new Date()) {
  const r = riyadh(now);
  if (r.getUTCDate() !== 1 || r.getUTCHours() < 9) return 0;
  const prev = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() - 1, 1));
  const ym = `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}`;
  const key = `monthly-report-notice:${ym}`;
  const done = await baseDb.appMeta.findUnique({ where: { key } });
  if (done) return 0;
  await baseDb.appMeta.create({ data: { key, value: now.toISOString() } }).catch(() => null);
  const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
  await notify({ to: admins.map((a) => a.id), actorId: null, kind: "MANAGEMENT", href: `/executive/monthly?m=${ym}`, title: "تقرير الشهر الماضي جاهز", body: "افتحه للمقارنة بالشهر الذي قبله، ويمكنك حفظه PDF." });
  return admins.length;
}

// فحص الملفات مرة يومياً (بعد الثالثة فجراً): تنبيه المدراء فقط لو زاد عدد الملفات المفقودة
export async function runFileCheck(now = new Date()) {
  const r = riyadh(now);
  if (r.getUTCHours() < 3) return null;
  const day = r.toISOString().slice(0, 10);
  const meta = await baseDb.appMeta.findUnique({ where: { key: "file-check" } });
  const last = meta ? (JSON.parse(meta.value) as { day: string; missing: number; checked: number }) : null;
  if (last?.day === day) return null;
  const res = await findMissingFiles();
  const value = JSON.stringify({ day, missing: res.missing.length, checked: res.checked, at: now.toISOString() });
  await baseDb.appMeta.upsert({ where: { key: "file-check" }, update: { value }, create: { key: "file-check", value } });
  if (res.missing.length > (last?.missing ?? 0)) {
    const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
    await notify({ to: admins.map((a) => a.id), actorId: null, kind: "SECURITY", href: "/settings/health#files", title: "ملفات مفقودة على السيرفر", body: "بعض المستندات المسجلة لم يُعثر على ملفها — راجع «حالة المنصة»." });
  }
  return res.missing.length;
}

export async function lastFileCheck() {
  const meta = await baseDb.appMeta.findUnique({ where: { key: "file-check" } });
  return meta ? (JSON.parse(meta.value) as { day: string; missing: number; checked: number; at: string }) : null;
}
