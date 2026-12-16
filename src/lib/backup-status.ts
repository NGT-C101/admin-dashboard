// حالة النسخ الاحتياطي كما يكتبها scripts/backup.sh و scripts/restore-check.sh على السيرفر (uploads/.ops)
import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "./db";
import { notify } from "./notifications";

export type BackupStatus = { at: string; db: number; files: number; stamp: string; offsite: "ok" | "off" | "failed"; offsiteError?: string };
export type RestoreCheck = { at: string; ok: boolean; file: string; tables: number; detail: string };

const OPS = path.join(process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads"), ".ops");
async function readJson<T>(name: string): Promise<T | null> {
  try { return JSON.parse(await readFile(path.join(OPS, name), "utf8")) as T; } catch { return null; }
}
export const backupStatus = () => readJson<BackupStatus>("backup-status.json");
export const restoreCheck = () => readJson<RestoreCheck>("restore-check.json");

const HOUR = 3600_000;
// المشكلات الحالية (فارغة = كل شيء سليم)
export function backupProblems(b: BackupStatus | null, r: RestoreCheck | null, now = new Date()) {
  const out: string[] = [];
  if (!b) out.push("لم تُسجَّل أي نسخة احتياطية بعد على السيرفر");
  else {
    const age = now.getTime() - new Date(b.at).getTime();
    if (age > 36 * HOUR) out.push(`آخر نسخة احتياطية قبل ${Math.floor(age / (24 * HOUR))} يوم — النسخ اليومي متوقف`);
    if (b.offsite === "failed") out.push("فشل رفع النسخة المشفّرة خارج السيرفر");
    if (b.offsite === "off") out.push("النسخ خارج السيرفر غير مفعّل — لو تعطل السيرفر تضيع النسخ معه");
  }
  if (!r) out.push("لم يُجرَ اختبار استرجاع بعد");
  else if (!r.ok) out.push("فشل آخر اختبار استرجاع");
  else if (now.getTime() - new Date(r.at).getTime() > 9 * 24 * HOUR) out.push("آخر اختبار استرجاع أقدم من أسبوع");
  return out;
}

// تنبيه يومي لمديري النظام بالمشكلات الجسيمة فقط (توقف النسخ، فشل الرفع، فشل الاسترجاع) — على السيرفر فقط
export async function backupAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  if (process.env.NODE_ENV !== "production") return 0;
  const [b, r] = await Promise.all([backupStatus(), restoreCheck()]);
  const serious = backupProblems(b, r).filter((p) => !/غير مفعّل|لم يُجرَ|لم تُسجَّل|أقدم من أسبوع/.test(p));
  if (!serious.length || !(await once(`backup-alert:${today.toISOString().slice(0, 10)}`))) return 0;
  const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
  await notify({ to: admins.map((a) => a.id), actorId: null, kind: "SECURITY", href: "/settings/backups", title: "تنبيه: النسخ الاحتياطي يحتاج تدخلاً", body: serious.join("\n") });
  return 1;
}
