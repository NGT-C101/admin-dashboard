// الإعلانات الداخلية: من يرى الإعلان، النشر المجدول، والتهاني التلقائية
import "server-only";
import type { AnnouncementCategory, Prisma } from "@prisma/client";
import { type CurrentUser, can } from "./auth";
import { baseDb, db } from "./db";
import { notify } from "./notifications";
import { DAY_MS, riyadhToday } from "./time";

export const CATEGORY_LABELS: Record<AnnouncementCategory, string> = {
  GENERAL: "إعلان عام",
  CIRCULAR: "تعميم إداري",
  POLICY: "سياسة أو لائحة",
  HOLIDAY: "إجازة ودوام",
  EVENT: "فعالية ومناسبة",
  CONGRATS: "تهنئة",
};
export const CATEGORY_STYLES: Record<AnnouncementCategory, string> = {
  GENERAL: "bg-sky-50 text-sky-700 ring-sky-200",
  CIRCULAR: "bg-violet-50 text-violet-700 ring-violet-200",
  POLICY: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  HOLIDAY: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  EVENT: "bg-amber-50 text-amber-800 ring-amber-200",
  CONGRATS: "bg-rose-50 text-rose-700 ring-rose-200",
};
export const MAX_FILES = 3;

// النشر والتعديل: الإدارة الكاملة على الموظفين (ومدير النظام)
export const canPublish = (user: CurrentUser) => can(user, "employees", "MANAGE");

export async function userDepartment(user: CurrentUser) {
  if (!user.employeeId) return null;
  const e = await db.employee.findUnique({ where: { id: user.employeeId }, select: { orgDepartment: true } });
  return e?.orgDepartment ?? null;
}

// الإعلانات المنشورة التي يراها المستخدم (الناشرون يرون كل شيء بما فيه المجدول)
export function visibleWhere(user: CurrentUser, dept: string | null, opts: { includeScheduled?: boolean } = {}): Prisma.AnnouncementWhereInput {
  const publisher = canPublish(user);
  const and: Prisma.AnnouncementWhereInput[] = [{ archivedAt: null }];
  if (!(publisher && opts.includeScheduled)) and.push({ publishAt: { lte: new Date() } });
  if (!publisher) and.push({ OR: [{ departments: { isEmpty: true } }, ...(dept ? [{ departments: { has: dept } }] : [])] });
  return { AND: and };
}

// إعلانات تحتاج انتباه المستخدم: غير مقروءة أو تنتظر إقراره
export function unreadWhere(user: CurrentUser, dept: string | null): Prisma.AnnouncementWhereInput {
  return { AND: [visibleWhere(user, dept), { reads: { none: { userId: user.id } } }] };
}
export function pendingAckWhere(user: CurrentUser, dept: string | null): Prisma.AnnouncementWhereInput {
  return { AND: [visibleWhere(user, dept), { requireAck: true }, { reads: { none: { userId: user.id, ackAt: { not: null } } } }] };
}

// الجمهور المستهدف (حسابات الدخول النشطة)
export async function audienceUserIds(departments: string[]) {
  const users = await db.user.findMany({
    where: { active: true, ...(departments.length ? { employee: { orgDepartment: { in: departments } } } : {}) },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

// إرسال إشعارات الإعلانات التي حان وقت نشرها (يُستدعى بعد الإنشاء ومن المؤقت كل 10 دقائق)
export async function publishDue() {
  const due = await baseDb.announcement.findMany({
    where: { archivedAt: null, notifiedAt: null, publishAt: { lte: new Date() } },
    select: { id: true, title: true, body: true, departments: true, createdById: true, urgent: true, requireAck: true, autoKey: true },
  });
  for (const a of due) {
    // نحجز الإعلان أولاً حتى لا يُرسل مرتين
    const claimed = await baseDb.announcement.updateMany({ where: { id: a.id, notifiedAt: null }, data: { notifiedAt: new Date() } });
    if (!claimed.count || a.autoKey?.startsWith("bday:") || a.autoKey?.startsWith("anniv:")) continue;
    await notify({
      to: await audienceUserIds(a.departments), actorId: a.createdById, kind: "ANNOUNCEMENT", href: `/announcements/${a.id}`,
      title: `${a.urgent ? "عاجل: " : ""}${a.title}${a.requireAck ? " — يرجى الاطلاع والإقرار" : ""}`, body: a.body,
    });
  }
  return due.length;
}

// —————— التهاني التلقائية ——————
export type AnnouncementSettings = { welcome: boolean; anniversary: boolean; birthday: boolean };
export const DEFAULT_SETTINGS: AnnouncementSettings = { welcome: true, anniversary: true, birthday: false };
const KEY = "announcements-settings";
export async function getAnnouncementSettings(): Promise<AnnouncementSettings> {
  const row = await db.appMeta.findUnique({ where: { key: KEY } });
  try { return row ? { ...DEFAULT_SETTINGS, ...JSON.parse(row.value) } : DEFAULT_SETTINGS; } catch { return DEFAULT_SETTINGS; }
}
export async function saveAnnouncementSettings(s: AnnouncementSettings) {
  await db.appMeta.upsert({ where: { key: KEY }, update: { value: JSON.stringify(s) }, create: { key: KEY, value: JSON.stringify(s) } });
}

// بعد حرف جر أو مضاف: «بإتمام عام واحد / عامين / 3 أعوام / 11 عاماً»
const yearsText = (n: number) => (n === 1 ? "عام واحد" : n === 2 ? "عامين" : n <= 10 ? `${n} أعوام` : `${n} عاماً`);
const sameDay = (d: Date, today: Date) => d.getUTCMonth() === today.getUTCMonth() && d.getUTCDate() === today.getUTCDate();

// تُستدعى من التذكيرات اليومية: ترحيب بالموظف الجديد، ذكرى الخدمة، عيد الميلاد (حسب الإعدادات)
export async function autoCongrats(now = new Date()) {
  const s = await getAnnouncementSettings();
  if (!s.welcome && !s.anniversary && !s.birthday) return 0;
  const today = riyadhToday(now);
  const emps = await baseDb.employee.findMany({
    where: { status: { not: "TERMINATED" } },
    select: { id: true, fullName: true, jobTitle: true, orgDepartment: true, hireDate: true, birthDate: true },
  });
  const expiresAt = new Date(today.getTime() + 3 * DAY_MS);
  let made = 0;
  const create = async (autoKey: string, title: string, body: string) => {
    try {
      await baseDb.announcement.create({ data: { autoKey, title, body, category: "CONGRATS", pinned: true, expiresAt } });
      made++;
    } catch { /* أُنشئت من قبل */ }
  };
  for (const e of emps) {
    const hire = e.hireDate;
    const where = [e.jobTitle, e.orgDepartment && `في ${e.orgDepartment}`].filter(Boolean).join(" ");
    if (s.welcome && hire.getTime() === today.getTime()) {
      // صياغة لا تفترض جنس الموظف
      await create(`welcome:${e.id}`, `مرحباً بـ${e.fullName} في أسرة الشركة`, `يسعدنا انضمام ${e.fullName} إلى فريق العمل اليوم${where ? ` — ${where}` : ""}. مع أطيب التمنيات بالتوفيق والنجاح.`);
    }
    const years = today.getUTCFullYear() - hire.getUTCFullYear();
    if (s.anniversary && years >= 1 && sameDay(hire, today)) {
      await create(`anniv:${e.id}:${today.getUTCFullYear()}`, `ذكرى ${yearsText(years)} من العطاء — ${e.fullName}`, `نهنئ ${e.fullName} بإتمام ${yearsText(years)} في الشركة، مع الشكر والتقدير على العطاء والإخلاص.`);
    }
    if (s.birthday && e.birthDate && sameDay(e.birthDate, today)) {
      await create(`bday:${e.id}:${today.getUTCFullYear()}`, `عيد ميلاد سعيد ${e.fullName} 🎉`, `أطيب التمنيات لـ${e.fullName} بعام مليء بالخير والنجاح.`);
    }
  }
  return made;
}

export const ANNOUNCEMENT_LIST_INCLUDE = {
  createdBy: { select: { name: true } },
  files: { select: { id: true, fileName: true, mimeType: true, size: true } },
  _count: { select: { reads: true } },
} satisfies Prisma.AnnouncementInclude;
