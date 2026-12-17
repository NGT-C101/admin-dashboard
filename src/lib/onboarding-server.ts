import "server-only";
import type { LifecycleKind, Prisma, TaskOwner } from "@prisma/client";
import { can, type CurrentUser } from "./auth";
import { db } from "./db";
import { sectionUsers } from "./notifications";
import { DEFAULT_TEMPLATE, dueFrom } from "./onboarding";

// قالب القائمة من قاعدة البيانات؛ يُنشأ من الافتراضي أول مرة
export async function templatesFor(kind: LifecycleKind) {
  const list = await db.lifecycleTemplate.findMany({ where: { kind }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] });
  if (list.length) return list;
  await db.lifecycleTemplate.createMany({ data: DEFAULT_TEMPLATE[kind].map((t, order) => ({ kind, ...t, order })) });
  return db.lifecycleTemplate.findMany({ where: { kind }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] });
}

type Tx = Prisma.TransactionClient | typeof db;
// إنشاء مهام القائمة للموظف بمواعيدها (من تاريخ المباشرة للتهيئة، ومن اليوم لإنهاء الخدمة)
export async function startLifecycle(tx: Tx, employeeId: string, kind: LifecycleKind, base: Date, tpl?: Awaited<ReturnType<typeof templatesFor>>) {
  if (await tx.employeeTask.count({ where: { employeeId, kind } })) return 0;
  const items = (tpl ?? (await templatesFor(kind))).filter((t) => t.active);
  await tx.employeeTask.createMany({ data: items.map((t, order) => ({ employeeId, kind, title: t.title, owner: t.owner, dueDate: dueFrom(base, t.dueOffset), order })) });
  return items.length;
}

type Emp = { userId: string | null; manager: { userId: string | null } | null };

// من ينجز الخطوة: المسؤول عنها، أو من يعدّل على الموظفين
export function canTick(user: CurrentUser, owner: TaskOwner, e: Emp) {
  if (can(user, "employees", "EDIT")) return true;
  switch (owner) {
    case "MANAGER": return !!e.manager?.userId && e.manager.userId === user.id;
    case "EMPLOYEE": return !!e.userId && e.userId === user.id;
    case "IT": return user.isAdmin;
    case "ADMIN": return can(user, "admin-affairs", "EDIT");
    case "ACCOUNTS": return can(user, "accounts", "EDIT");
    default: return false;
  }
}

// مستلمو التذكير لكل جهة
export async function ownerRecipients() {
  const [hr, admin, acc, it] = await Promise.all([
    sectionUsers("employees", "EDIT"), sectionUsers("admin-affairs", "EDIT"), sectionUsers("accounts", "EDIT"), sectionUsers("employees", "MANAGE", { adminsOnly: true }),
  ]);
  return (owner: TaskOwner, e: Emp): string[] => {
    switch (owner) {
      case "MANAGER": return e.manager?.userId ? [e.manager.userId] : hr;
      case "EMPLOYEE": return e.userId ? [e.userId] : hr;
      case "IT": return it;
      case "ADMIN": return admin;
      case "ACCOUNTS": return acc;
      default: return hr;
    }
  };
}

// شرط «مهامي»: الخطوات غير المنجزة التي يملك المستخدم إنجازها
export function myTasksWhere(user: CurrentUser): Prisma.EmployeeTaskWhereInput {
  const or: Prisma.EmployeeTaskWhereInput[] = [
    { owner: "MANAGER", employee: { manager: { userId: user.id } } },
    { owner: "EMPLOYEE", employee: { userId: user.id } },
  ];
  if (can(user, "employees", "EDIT")) or.push({ owner: "HR" });
  if (user.isAdmin) or.push({ owner: "IT" });
  if (can(user, "admin-affairs", "EDIT")) or.push({ owner: "ADMIN" });
  if (can(user, "accounts", "EDIT")) or.push({ owner: "ACCOUNTS" });
  return { done: false, OR: or };
}
