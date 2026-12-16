import "server-only";
import { outstandingFor } from "@/lib/advances";
import { OPEN_CUSTODY } from "@/lib/assets";
import { OPEN_TX } from "@/lib/client-ops";
import { db } from "@/lib/db";

// إخلاء طرف الموظف قبل إنهاء الخدمة: العُهد، المعاملات المفتوحة، العملاء، المرؤوسون، السلف
export async function offboardingStatus(employeeId: string) {
  const emp = await db.employee.findUnique({ where: { id: employeeId }, select: { userId: true, managerId: true } });
  const userId = emp?.userId ?? null;
  const [custody, openTx, clients, reports, advances] = await Promise.all([
    db.custody.count({ where: { employeeId, ...OPEN_CUSTODY } }),
    userId ? db.transaction.count({ where: { assigneeId: userId, ...OPEN_TX } }) : 0,
    userId ? db.client.count({ where: { accountManagerId: userId } }) : 0,
    db.employee.count({ where: { managerId: employeeId, status: { not: "TERMINATED" } } }),
    outstandingFor(employeeId),
  ]);
  return { userId, managerId: emp?.managerId ?? null, custody, openTx, clients, reports, advance: advances.total };
}

export type OffboardingStatus = Awaited<ReturnType<typeof offboardingStatus>>;

// ما يمنع إنهاء الخدمة (السلفة لا تمنع: تُخصم من المستحقات)
export function offboardingBlockers(s: OffboardingStatus) {
  const out: string[] = [];
  if (s.custody) out.push(`${s.custody} عهدة لم تُستلم`);
  if (s.openTx) out.push(`${s.openTx} معاملة مفتوحة مسندة إليه`);
  if (s.clients) out.push(`مسؤولية ${s.clients} عميل`);
  if (s.reports) out.push(`${s.reports} مرؤوس مباشر`);
  return out;
}

// ربط قائمة «إنهاء الخدمة» اليدوية بما تم فعلاً على المنصة: تُعلَّم الخطوة منجزة تلقائياً
export const OFFBOARD_STEP = {
  custody: "استلام جميع العُهد وإخلاء طرف الأصول",
  handover: "تسليم المعاملات الجارية لزميل (نقل المعاملات)",
  login: "إيقاف حساب الدخول على المنصة",
} as const;

export async function tickOffboardingSteps(employeeId: string, steps: (keyof typeof OFFBOARD_STEP)[], byId: string) {
  if (!steps.length) return;
  await db.employeeTask.updateMany({
    where: { employeeId, kind: "OFFBOARDING", done: false, title: { in: steps.map((k) => OFFBOARD_STEP[k]) } },
    data: { done: true, doneAt: new Date(), doneById: byId },
  });
}
