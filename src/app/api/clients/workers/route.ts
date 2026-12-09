// قالب استيراد العمالة — ومعه عمالة الشركة الحالية (يصلح للتصدير أيضاً)
import { can, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ExcelJS, addSheet, xlsxResponse } from "@/lib/excel";
import { WORKER_STATUS_LABELS } from "@/lib/workers";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !can(user, "clients")) return new Response("غير مسموح", { status: 403 });
  const companyId = new URL(req.url).searchParams.get("companyId");
  const company = companyId ? await db.company.findUnique({ where: { id: companyId }, select: { name: true } }) : null;
  const workers = companyId ? await db.companyWorker.findMany({ where: { companyId }, orderBy: { name: "asc" } }) : [];
  const wb = new ExcelJS.Workbook();
  addSheet(wb, "العمالة", [
    { header: "الاسم", key: "name", width: 28 }, { header: "رقم الإقامة", key: "iqamaNumber", width: 16 },
    { header: "الجنسية", key: "nationality" }, { header: "المهنة", key: "occupation" }, { header: "الجوال", key: "phone" },
    { header: "رقم الجواز", key: "passportNumber" },
    { header: "انتهاء الإقامة", key: "iqamaExpiry", date: true }, { header: "انتهاء رخصة العمل", key: "workPermitExpiry", date: true },
    { header: "انتهاء التأمين الطبي", key: "insuranceExpiry", date: true }, { header: "انتهاء الجواز", key: "passportExpiry", date: true },
    { header: "الحالة (للعرض فقط)", key: "status", width: 16 },
  ], workers.map((w) => ({ ...w, status: WORKER_STATUS_LABELS[w.status] })));
  return xlsxResponse(wb, `عمالة ${company?.name ?? "الشركة"}.xlsx`);
}
