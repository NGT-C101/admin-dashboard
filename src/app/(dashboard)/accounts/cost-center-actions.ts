"use server";

// مراكز التكلفة: التعريف والتعديل، ونسبة المصروفات للمراكز (يدوياً أو تلقائياً من معاملاتها)
import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const refresh = () => { revalidatePath("/accounts/cost-centers", "layout"); revalidatePath("/accounts/expenses"); };

export async function saveCostCenter(_p: FormState, fd: FormData): Promise<FormState> {
  await requireSection("accounts", "MANAGE");
  const id = str(fd, "id", 40) || null;
  const code = str(fd, "code", 12).toUpperCase();
  const name = str(fd, "name", 80);
  if (!/^[A-Z0-9][A-Z0-9-]{0,11}$/.test(code)) return { error: "الرمز بالإنجليزية والأرقام (مثال: CC-10)" };
  if (name.length < 2) return { error: "يرجى كتابة اسم المركز" };
  const shared = fd.get("shared") === "on";
  const orgUnitId = shared ? null : str(fd, "orgUnitId", 40) || null;
  const rawBudget = str(fd, "monthlyBudget", 20).replace(/[,\s]/g, "");
  if (rawBudget && !/^\d+(\.\d{1,2})?$/.test(rawBudget)) return { error: "الموازنة الشهرية يجب أن تكون رقماً" };
  if (orgUnitId) {
    if (!(await db.orgUnit.findUnique({ where: { id: orgUnitId }, select: { id: true } }))) return { error: "الإدارة غير موجودة" };
    const taken = await db.costCenter.findFirst({ where: { orgUnitId, NOT: id ? { id } : undefined }, select: { code: true } });
    if (taken) return { error: `الإدارة مرتبطة بالمركز ${taken.code}` };
  }
  const dup = await db.costCenter.findFirst({ where: { code, NOT: id ? { id } : undefined }, select: { id: true } });
  if (dup) return { error: `الرمز ${code} مستخدم` };
  const data = { code, name, shared, orgUnitId, monthlyBudget: rawBudget && Number(rawBudget) > 0 ? Number(rawBudget) : null, note: str(fd, "note") || null, active: id ? fd.get("active") === "on" : true };
  if (id) await db.costCenter.update({ where: { id }, data });
  else await db.costCenter.create({ data });
  refresh();
  return { success: id ? "تم حفظ المركز" : `أُضيف المركز ${code}` };
}

/** نسبة مصروفات محددة لمركز (أو إزالة النسبة) — لا تغيّر القيود ولا الإقرار، لذا تجوز حتى في فترة مقفلة */
export async function assignExpenses(_p: FormState, fd: FormData): Promise<FormState> {
  await requireSection("accounts", "EDIT");
  const ids = fd.getAll("ids").map(String).filter(Boolean).slice(0, 500);
  if (!ids.length) return { error: "اختر مصروفاً واحداً على الأقل" };
  const ccId = str(fd, "costCenterId", 40) || null;
  if (ccId && !(await db.costCenter.findFirst({ where: { id: ccId, active: true }, select: { id: true } }))) return { error: "اختر مركز التكلفة" };
  const r = await db.expense.updateMany({ where: { id: { in: ids } }, data: { costCenterId: ccId } });
  refresh();
  return { success: ccId ? `نُسب ${r.count} مصروف للمركز` : `أُزيلت نسبة ${r.count} مصروف` };
}

/** المصروفات غير المنسوبة التي على معاملات: تُنسب لمركز الإدارة المنفّذة لخدمة المعاملة */
export async function autoAssignExpenses(_p: FormState, _fd: FormData): Promise<FormState> {
  await requireSection("accounts", "EDIT");
  const rows = await db.expense.findMany({
    where: { costCenterId: null, transactionId: { not: null } },
    select: { id: true, transaction: { select: { serviceType: { select: { orgUnit: { select: { costCenter: { select: { id: true, active: true } } } } } } } } },
  });
  const by = new Map<string, string[]>();
  for (const e of rows) {
    const cc = e.transaction?.serviceType?.orgUnit?.costCenter;
    if (cc?.active) by.set(cc.id, [...(by.get(cc.id) ?? []), e.id]);
  }
  let n = 0;
  for (const [cc, ids] of by) n += (await db.expense.updateMany({ where: { id: { in: ids }, costCenterId: null }, data: { costCenterId: cc } })).count;
  refresh();
  return n ? { success: `نُسب ${n} مصروف لمراكز إدارات معاملاتها` } : { error: "لا توجد مصروفات على معاملات خدماتها مرتبطة بإدارة لها مركز" };
}
