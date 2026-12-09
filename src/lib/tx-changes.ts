// سجل تعديل بيانات المعاملة: من غيّر ماذا، والقيمة قبل التعديل وبعده
import type { PrismaClient } from "@prisma/client";
import { formatDate, formatSAR, txNumber } from "./format";
import { PRIORITY_LABELS } from "./transactions";

export const CHANGE_LABELS: Record<string, string> = {
  title: "العنوان", description: "الوصف", companyId: "الشركة", serviceTypeId: "الخدمة", govEntityId: "الجهة الحكومية",
  platformRef: "رقم الطلب على المنصة", fee: "أتعاب المكتب", govFees: "الرسوم الحكومية", dueDate: "الموعد المستهدف",
  priority: "الأولوية", confidential: "السرية", assigneeId: "الموظف المسؤول", parentId: "المعاملة الأم",
};

type Val = unknown;
const norm = (v: Val) => {
  if (v === undefined || v === null || v === "") return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object" && "toString" in (v as object)) return Number(String(v)).toString();
  if (typeof v === "number") return v.toString();
  return String(v);
};

async function show(db: PrismaClient, field: string, v: Val): Promise<string | null> {
  if (v === undefined || v === null || v === "") return null;
  switch (field) {
    case "dueDate": return formatDate(v as Date);
    case "fee": case "govFees": return formatSAR(Number(String(v)));
    case "priority": return PRIORITY_LABELS[v as keyof typeof PRIORITY_LABELS] ?? String(v);
    case "confidential": return v ? "سرية" : "عادية";
    case "companyId": return (await db.company.findUnique({ where: { id: String(v) }, select: { name: true } }))?.name ?? "—";
    case "serviceTypeId": return (await db.serviceType.findUnique({ where: { id: String(v) }, select: { name: true } }))?.name ?? "—";
    case "govEntityId": return (await db.govEntity.findUnique({ where: { id: String(v) }, select: { name: true } }))?.name ?? "—";
    case "assigneeId": return (await db.user.findUnique({ where: { id: String(v) }, select: { name: true } }))?.name ?? "—";
    case "parentId": {
      const p = await db.transaction.findUnique({ where: { id: String(v) }, select: { number: true } });
      return p ? txNumber(p.number) : "—";
    }
    default: return String(v).slice(0, 500);
  }
}

// يقارن القيم قبل/بعد للحقول المعروفة ويسجّل المختلف منها فقط
export async function logTxChanges(db: PrismaClient, transactionId: string, userId: string | null, before: Record<string, Val>, after: Record<string, Val>) {
  const rows: { transactionId: string; userId: string | null; field: string; oldValue: string | null; newValue: string | null }[] = [];
  for (const field of Object.keys(after)) {
    if (!(field in CHANGE_LABELS) || norm(before[field]) === norm(after[field])) continue;
    rows.push({ transactionId, userId, field, oldValue: await show(db, field, before[field]), newValue: await show(db, field, after[field]) });
  }
  if (rows.length) await db.txChange.createMany({ data: rows });
  return rows.length;
}
