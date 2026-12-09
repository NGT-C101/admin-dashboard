// تصدير قائمة المعاملات إلى Excel بالفلاتر الحالية نفسها
import type { NextRequest } from "next/server";
import { can, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ExcelJS, addSheet, xlsxResponse } from "@/lib/excel";
import { txNumber } from "@/lib/format";
import { arLookup } from "@/lib/ar-search";
import { TX_AR_TABLES, type TxListParams, txListWhere } from "@/lib/tx-list";
import { PRIORITY_LABELS } from "@/lib/transactions";

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user, "requests")) return new Response("غير مسموح", { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams) as TxListParams;
  const rows = await db.transaction.findMany({
    where: txListWhere(user, sp, await arLookup(sp.q, TX_AR_TABLES), await db.stage.findMany({ select: { id: true, maxDays: true } })), orderBy: { createdAt: "desc" }, take: 5000,
    include: {
      company: { select: { name: true, crNumber: true, client: { select: { name: true, phone: true } } } },
      stage: { select: { name: true, kind: true } }, serviceType: { select: { name: true } }, govEntity: { select: { name: true } },
      assignee: { select: { name: true } }, createdBy: { select: { name: true } },
    },
  });
  const wb = new ExcelJS.Workbook();
  wb.creator = "NGT";
  const money = can(user, "requests", "EDIT");
  addSheet(wb, "المعاملات", [
    { header: "رقم المعاملة", key: "number", width: 12 }, { header: "العنوان", key: "title", width: 34 },
    { header: "الشركة", key: "company", width: 28 }, { header: "السجل التجاري", key: "cr" }, { header: "العميل", key: "client", width: 24 },
    { header: "جوال العميل", key: "phone" }, { header: "الجهة الحكومية", key: "entity", width: 22 }, { header: "الخدمة", key: "service", width: 28 },
    { header: "المرحلة", key: "stage" }, { header: "المسؤول", key: "assignee" }, { header: "مستلَمة بتعهد", key: "accepted", width: 12 },
    { header: "الأولوية", key: "priority", width: 10 }, { header: "سرية", key: "confidential", width: 8 },
    { header: "الموعد المستهدف", key: "due", date: true }, { header: "متأخرة", key: "overdue", width: 8 },
    { header: "رقم الطلب على المنصة", key: "ref" },
    ...(money ? [{ header: "أتعاب المكتب", key: "fee", money: true }, { header: "الرسوم الحكومية", key: "govFees", money: true }] : []),
    { header: "أنشأها", key: "creator" }, { header: "تاريخ الإنشاء", key: "createdAt", date: true },
  ], rows.map((t) => ({
    number: txNumber(t.number), title: t.title, company: t.company.name, cr: t.company.crNumber, client: t.company.client.name,
    phone: t.company.client.phone, entity: t.govEntity?.name, service: t.serviceType?.name, stage: t.stage.name, assignee: t.assignee?.name,
    accepted: t.assigneeId ? (t.acceptedAt ? "نعم" : "لا") : "", priority: PRIORITY_LABELS[t.priority], confidential: t.confidential ? "نعم" : "",
    due: t.dueDate, overdue: t.dueDate && t.stage.kind === "OPEN" && !t.waitingSince && t.dueDate < new Date() ? "نعم" : t.waitingSince && t.stage.kind === "OPEN" ? "بانتظار العميل" : "", ref: t.platformRef,
    fee: num(t.fee), govFees: num(t.govFees), creator: t.createdBy.name, createdAt: t.createdAt,
  })));
  return xlsxResponse(wb, `transactions-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
