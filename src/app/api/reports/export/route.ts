// تصدير نتيجة منشئ التقارير إلى Excel — بنفس صلاحيات من يطلبه
import { getCurrentUser } from "@/lib/auth";
import { ExcelJS, addSheet, xlsxResponse } from "@/lib/excel";
import { canUseSource, parseConfig, runReport, sourceOf } from "@/lib/report-builder";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("غير مسموح", { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams.entries());
  const source = sourceOf(sp.src ?? "");
  if (!source || !canUseSource(user, source)) return new Response("غير مسموح", { status: 403 });
  const cfg = parseConfig(sp, source);
  const { rows, cols, sums, groups } = await runReport(user, source, cfg);
  const wb = new ExcelJS.Workbook();
  wb.creator = "NGT";
  const money = cols.filter((c) => c.type === "money" || c.type === "number");
  if (groups) {
    const g = source.cols.find((c) => c.key === cfg.g)!;
    addSheet(wb, "الملخص", [
      { header: g.label, key: "key", width: 28 }, { header: "العدد", key: "count", width: 10 },
      ...money.map((c) => ({ header: `مجموع ${c.label}`, key: c.key, money: c.type === "money", width: 16 })),
    ], [...groups.map((x) => ({ key: x.key, count: x.count, ...x.sums })), { key: "الإجمالي", count: rows.length, ...sums }]);
  }
  addSheet(wb, source.label, cols.map((c) => ({ header: c.label, key: c.key, date: c.type === "date", money: c.type === "money", width: c.key === "title" || c.key === "summary" ? 36 : 18 })), rows);
  const today = new Date().toISOString().slice(0, 10);
  return xlsxResponse(wb, `تقرير-${source.label}-${today}.xlsx`);
}
