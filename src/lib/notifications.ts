// الإشعارات داخل المنصة: إنشاء الإشعار للأشخاص المعنيين بكل حدث
import "server-only";
import type { Department, NotificationKind, PermLevel, Prisma } from "@prisma/client";
import { db } from "./db";
import { findSection } from "./nav";
import { sendPush } from "./push";

export const KIND_LABELS: Record<NotificationKind, string> = {
  TRANSACTION: "المعاملات",
  LETTER: "الصادر والوارد",
  PURCHASE: "المشتريات",
  CUSTODY: "الأصول والعُهد",
  LEAVE: "الإجازات والأذونات",
  ATTENDANCE: "الحضور والانصراف",
  HR: "الموارد البشرية",
  CLIENT: "العملاء",
  ANNOUNCEMENT: "الإعلانات",
  PR: "العلاقات العامة",
  ACCOUNTS: "الحسابات",
  SECURITY: "أمان الحساب",
  OFFICE: "القاعات والمستلزمات",
  MANAGEMENT: "الإدارة التنفيذية",
  TASK: "المهام",
  KNOWLEDGE: "قاعدة المعرفة",
  CHAT: "المحادثة الداخلية",
};

type Input = {
  to: (string | null | undefined)[];
  actorId?: string | null;
  kind: NotificationKind;
  title: string;
  body?: string | null;
  href: string;
};

const clip = (s: string | null | undefined, n: number) => {
  // تُحفظ فواصل الأسطر (قوائم التذكيرات) وتُختصر المسافات الأخرى
  const t = (s ?? "").replace(/[^\S\n]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
  return t ? (t.length > n ? `${t.slice(0, n - 1)}…` : t) : null;
};

// يُنشئ إشعاراً لكل مستلم (عدا من قام بالإجراء). فشل الإشعار لا يُفشل العملية الأصلية.
// «تابِع المعاملة»: متابعو المعاملة يصلهم كل إشعار عنها (المعاملة السرية: لمن يحق له رؤيتها فقط)
async function txFollowersFor(n: Input) {
  if (n.kind !== "TRANSACTION") return [];
  const id = /^\/requests\/all\/(c[a-z0-9]{20,30})(?:[/?#]|$)/.exec(n.href)?.[1];
  if (!id) return [];
  const [followers, tx] = await Promise.all([
    db.txFollower.findMany({ where: { transactionId: id }, select: { userId: true } }),
    db.transaction.findUnique({ where: { id }, select: { confidential: true, assigneeId: true, participants: { select: { userId: true } } } }),
  ]);
  if (!tx || !followers.length) return [];
  const active = await db.user.findMany({ where: { id: { in: followers.map((f) => f.userId) }, active: true }, select: { id: true, role: true } });
  return active.filter((u) => !tx.confidential || u.role === "ADMIN" || u.id === tx.assigneeId || tx.participants.some((p) => p.userId === u.id)).map((u) => u.id);
}

export async function notify(n: Input) {
  const followers = await txFollowersFor(n).catch(() => [] as string[]);
  const ids = [...new Set([...n.to, ...followers].filter((id): id is string => !!id))].filter((id) => id !== n.actorId);
  if (ids.length === 0) return;
  try {
    await db.notification.createMany({
      data: ids.map((userId) => ({
        userId, actorId: n.actorId ?? null, kind: n.kind,
        title: clip(n.title, 200)!, body: clip(n.body, 300), href: n.href,
      })),
    });
    // إشعار الجوال في الخلفية: نص عام فقط، وفشله لا يؤثر على العملية
    void sendPush(ids, n.kind, n.href).catch((e) => console.error("push failed", e));
  } catch (e) {
    console.error("notify failed", e);
  }
}

const LEVELS: Record<PermLevel, PermLevel[]> = { VIEW: ["VIEW", "EDIT", "MANAGE"], EDIT: ["EDIT", "MANAGE"], MANAGE: ["MANAGE"] };

// المستخدمون النشطون الذين لديهم المستوى المطلوب على القسم (ومديرو النظام)
export async function sectionUsers(slug: string, level: PermLevel, opts: { adminsOnly?: boolean } = {}) {
  const dept = findSection(slug)?.department as Department;
  const or: Prisma.UserWhereInput[] = [{ role: "ADMIN" }];
  if (!opts.adminsOnly) or.push({ permissions: { some: { section: dept, level: { in: LEVELS[level] } } } });
  const users = await db.user.findMany({ where: { active: true, OR: or }, select: { id: true } });
  return users.map((u) => u.id);
}

// حساب الدخول للمدير المباشر لصاحب هذا الحساب (إن وُجد)
export async function managerUserOf(userId: string) {
  const emp = await db.employee.findUnique({ where: { userId }, select: { manager: { select: { userId: true } } } });
  const m = emp?.manager?.userId ?? null;
  return m && m !== userId ? m : null;
}

// من يبت في طلب الموظف: المدير المباشر إن كان له حساب، وإلا أصحاب الإدارة الكاملة على القسم
export async function approversOf(userId: string, slug: string, opts: { adminsOnly?: boolean } = {}) {
  const m = await managerUserOf(userId);
  if (m && !opts.adminsOnly) return [m];
  const all = await sectionUsers(slug, "MANAGE", opts);
  return all.filter((id) => id !== userId);
}

// قراءة الإشعارات للجرس والصفحة
export async function unreadCount(userId: string) {
  return db.notification.count({ where: { userId, readAt: null } });
}
export function listNotifications(userId: string, opts: { take: number; skip?: number; unread?: boolean }) {
  return db.notification.findMany({
    where: { userId, ...(opts.unread ? { readAt: null } : {}) },
    orderBy: { createdAt: "desc" },
    take: opts.take,
    skip: opts.skip,
    include: { actor: { select: { name: true } } },
  });
}
