// إقفال الفترات المحاسبية: تاريخ الإقفال الساري، وفحص تواريخ المستندات قبل أي إضافة أو تعديل أو حذف
import { baseDb } from "./db";
import { formatDate } from "./format";
import { DAY_MS } from "./time";

const OFFSET = 3 * 3600_000;
/** مفتاح اليوم YYYY-MM-DD: حقول @db.Date كما هي، والأوقات الكاملة بتوقيت السعودية */
export function dayKeyOf(d: Date) {
  const isDateOnly = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
  return new Date(isDateOnly ? d.getTime() : d.getTime() + OFFSET).toISOString().slice(0, 10);
}

/** هل يقع أي من التواريخ داخل الفترة المقفلة (حتى lock شاملاً)؟ */
export function isLocked(lock: Date | null, ...dates: (Date | null | undefined)[]) {
  if (!lock) return false;
  const k = lock.toISOString().slice(0, 10);
  return dates.some((d) => d instanceof Date && !Number.isNaN(d.getTime()) && dayKeyOf(d) <= k);
}

/** أول يوم مفتوح بعد الإقفال */
export const firstOpenDay = (lock: Date) => new Date(lock.getTime() + DAY_MS);

/** تاريخ الإقفال الساري (أبعد إقفال غير مفتوح) أو null */
export async function lockedThrough(): Promise<Date | null> {
  const l = await baseDb.periodLock.findFirst({ where: { releasedAt: null }, orderBy: { through: "desc" }, select: { through: true } });
  return l?.through ?? null;
}

export const lockMessage = (lock: Date) =>
  `الفترة المحاسبية مقفلة حتى ${formatDate(lock)} — لا يمكن إضافة أو تعديل أو حذف مستند مالي بتاريخ داخلها. استخدم تاريخاً بعده، أو اطلب فتح الفترة من مدير النظام.`;

/** رسالة الخطأ إن كان أي تاريخ داخل فترة مقفلة، وإلا null */
export async function lockError(...dates: (Date | null | undefined)[]): Promise<string | null> {
  const lock = await lockedThrough();
  return isLocked(lock, ...dates) ? lockMessage(lock!) : null;
}

/** نفس الفحص لكن برمي خطأ (للإجراءات التي لا تعيد FormState) */
export async function assertOpen(...dates: (Date | null | undefined)[]) {
  const e = await lockError(...dates);
  if (e) throw new Error(e);
}

/** تاريخ تسجيل مستند وصل متأخراً: إن وقع تاريخه داخل فترة مقفلة يُسجَّل في أول يوم مفتوح بعدها */
export async function openDate(d: Date): Promise<{ date: Date; shiftedFrom: Date | null }> {
  const lock = await lockedThrough();
  return lock && isLocked(lock, d) ? { date: firstOpenDay(lock), shiftedFrom: d } : { date: d, shiftedFrom: null };
}
export const shiftNote = (from: Date | null) => (from ? ` (تاريخه الأصلي ${formatDate(from)} ضمن فترة مقفلة)` : "");
