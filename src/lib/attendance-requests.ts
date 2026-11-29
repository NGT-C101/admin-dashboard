// طلبات الحضور (التصحيح، المأموريات، العمل الإضافي): من يبت فيها وما ينتظر قرار المستخدم
import "server-only";
import type { AttRequestStatus, Prisma } from "@prisma/client";
import { type CurrentUser, can } from "./auth";
import { db } from "./db";
import { sectionUsers } from "./notifications";

export const SECTION = "attendance";

export const ATT_STATUS_LABELS: Record<AttRequestStatus, string> = {
  PENDING: "بانتظار القرار", APPROVED: "معتمد", REJECTED: "مرفوض", CANCELLED: "ملغى",
};
export const ATT_STATUS_STYLES: Record<AttRequestStatus, string> = {
  PENDING: "bg-amber-50 text-amber-800 ring-amber-200",
  APPROVED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 ring-rose-200",
  CANCELLED: "bg-neutral-100 text-neutral-600 ring-neutral-200",
};

type Emp = { id: string; manager: { userId: string | null } | null };

// البت: المدير المباشر للموظف، أو صاحب صلاحية التعديل على الحضور — ولا أحد يبت في طلبه
export function canDecideAtt(user: CurrentUser, e: Emp) {
  if (user.employeeId === e.id) return false;
  return e.manager?.userId === user.id || can(user, SECTION, "EDIT");
}

// شرط «ينتظر قراري» لأي نوع طلب (كل الأنواع مرتبطة بالموظف)
export function pendingAttWhere(user: CurrentUser) {
  const base = { status: "PENDING" as const, ...(user.employeeId ? { employeeId: { not: user.employeeId } } : {}) };
  return can(user, SECTION, "EDIT") ? base : { ...base, employee: { manager: { userId: user.id } } };
}

export async function pendingAttCount(user: CurrentUser) {
  const w = pendingAttWhere(user);
  const [a, b, c] = await Promise.all([
    db.attendanceCorrection.count({ where: w as Prisma.AttendanceCorrectionWhereInput }),
    db.attendanceMission.count({ where: w as Prisma.AttendanceMissionWhereInput }),
    db.overtimeRequest.count({ where: w as Prisma.OvertimeRequestWhereInput }),
  ]);
  return a + b + c;
}

// من يُشعَر بطلب جديد: المدير المباشر إن كان له حساب، وإلا أصحاب صلاحية التعديل على الحضور
export async function attApprovers(employeeId: string) {
  const e = await db.employee.findUnique({ where: { id: employeeId }, select: { userId: true, manager: { select: { userId: true } } } });
  const m = e?.manager?.userId;
  if (m && m !== e?.userId) return [m];
  return (await sectionUsers(SECTION, "EDIT")).filter((id) => id !== e?.userId);
}
