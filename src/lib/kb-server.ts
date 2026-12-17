// قاعدة المعرفة: الصلاحيات وشروط الظهور
import "server-only";
import type { Prisma } from "@prisma/client";
import { userDepartment } from "./announcements";
import type { CurrentUser } from "./auth";
import { db } from "./db";

// المحرر: مدير النظام، أو من له إدارة كاملة على أي قسم — يراجع وينشر ويعدّل كل المقالات
export const isKbEditor = (user: CurrentUser) => user.isAdmin || Object.values(user.perms).some((l) => l === "MANAGE");

// ما يراه المستخدم: المنشور الموجّه له، ومسوداته هو. المحرر يرى كل شيء.
export async function kbVisibleWhere(user: CurrentUser): Promise<Prisma.KbArticleWhereInput> {
  if (isKbEditor(user)) return {};
  const dept = await userDepartment(user);
  return {
    OR: [
      { status: "PUBLISHED", OR: [{ departments: { isEmpty: true } }, ...(dept ? [{ departments: { has: dept } }] : [])] },
      { authorId: user.id, status: { in: ["DRAFT", "IN_REVIEW"] } },
    ],
  };
}

// المنشور فقط (للقائمة الرئيسية والبحث العام)
export async function kbPublishedWhere(user: CurrentUser): Promise<Prisma.KbArticleWhereInput> {
  const base: Prisma.KbArticleWhereInput = { status: "PUBLISHED" };
  if (isKbEditor(user)) return base;
  const dept = await userDepartment(user);
  return { ...base, OR: [{ departments: { isEmpty: true } }, ...(dept ? [{ departments: { has: dept } }] : [])] };
}

// التعديل: المحرر دائماً، والكاتب على مسودته أو ما ينتظر المراجعة
export const canEditKb = (user: CurrentUser, a: { authorId: string; status: string }) =>
  isKbEditor(user) || (a.authorId === user.id && (a.status === "DRAFT" || a.status === "IN_REVIEW"));

export async function kbEditors() {
  const users = await db.user.findMany({
    where: { active: true, OR: [{ role: "ADMIN" }, { permissions: { some: { level: "MANAGE" } } }] },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

export async function kbDepartments() {
  const d = await db.employee.findMany({
    where: { status: { not: "TERMINATED" }, orgDepartment: { not: null } }, distinct: ["orgDepartment"],
    select: { orgDepartment: true }, orderBy: { orgDepartment: "asc" },
  });
  return d.map((x) => x.orgDepartment!);
}
