import "server-only";
import { ExcelJS } from "@/lib/excel";
import type { ImportColumn, ImportGroups } from "@/lib/import-columns";

const ROWS = 500;

// نموذج Excel للتعبئة ثم الاستيراد (العملاء، الموظفين): ورقة البيانات أولاً بعناوين ملوّنة حسب المجموعة،
// رسائل إرشاد لكل خانة، قوائم اختيار من ورقة مخفية، تنبيه عند نقص الأرقام، وورقة تعليمات بمثال وهمي (لا يُستورد بالخطأ)
export function buildImportTemplate(opts: {
  sheetName: string;
  columns: readonly ImportColumn[];
  groups: ImportGroups;
  lists: Record<string, string[]>;
  title: string;
  steps: string[];
}) {
  const { columns, groups } = opts;
  const wb = new ExcelJS.Workbook();
  wb.creator = "NGT";
  const ws = wb.addWorksheet(opts.sheetName, { views: [{ rightToLeft: true, state: "frozen", xSplit: 1, ySplit: 1 }] });
  const thin = { style: "thin" as const, color: { argb: "FFD9D9D9" } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };

  ws.columns = columns.map((c) => ({ key: c.key, width: c.width }));
  const head = ws.getRow(1);
  columns.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.header + (c.required ? " *" : "");
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: groups[c.group]?.argb ?? "FF7D0000" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = border;
  });
  head.height = 36;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };

  // القوائم في ورقة مخفية
  const listSheet = wb.addWorksheet("القوائم", { state: "hidden" });
  const listRef = new Map<string, string>();
  // القائمة الفارغة (مثلاً لا يوجد موظفون بعد) تبقى خانة كتابة حرة
  Object.entries(opts.lists).filter(([, items]) => items.length).forEach(([key, items], j) => {
    const col = listSheet.getColumn(j + 1);
    col.values = [key, ...items];
    listRef.set(key, `'القوائم'!$${col.letter}$2:$${col.letter}$${items.length + 1}`);
  });

  for (let r = 2; r <= ROWS + 1; r++) {
    const row = ws.getRow(r);
    columns.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      cell.border = border;
      cell.alignment = { horizontal: "right", vertical: "middle" };
      if (r % 2 === 0) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF7F3EE" } };
      if (c.text) cell.numFmt = "@";
      if (c.date) cell.numFmt = "yyyy-mm-dd";
      if (c.money) cell.numFmt = "#,##0.00";
    });
  }

  // التحقق لكل عمود كنطاق واحد (A2:A501). الإضافة خلية خلية تُنتج في exceljs نطاقات متداخلة يعتبرها Excel تلفاً في الملف
  const dvs = (ws as unknown as { dataValidations: { add(address: string, v: ExcelJS.DataValidation): void } }).dataValidations;
  columns.forEach((c, i) => {
    const letter = ws.getColumn(i + 1).letter;
    const base = { allowBlank: true, showInputMessage: true, promptTitle: c.header.slice(0, 32), prompt: c.hint, showErrorMessage: true, errorStyle: "warning" as const, errorTitle: "تحقق من القيمة" };
    let v: ExcelJS.DataValidation;
    if (c.list && listRef.has(c.list)) {
      v = { ...base, type: "list", formulae: [listRef.get(c.list)!], error: "القيمة ليست في القائمة. يمكنك المتابعة إن كانت صحيحة." };
    } else if (c.length) {
      const [min, max] = typeof c.length === "number" ? [c.length, c.length] : c.length;
      v = min === max
        ? { ...base, type: "textLength", operator: "equal", formulae: [min], error: `يجب أن يتكون من ${min} خانة.` }
        : { ...base, type: "textLength", operator: "between", formulae: [min, max], error: "الرقم غير مكتمل." };
    } else if (c.date) {
      v = { ...base, type: "date", operator: "greaterThan", formulae: [new Date(1940, 0, 1)], error: "اكتب التاريخ بالميلادي، مثال: 2027-03-15" };
    } else if (c.int) {
      v = { ...base, errorStyle: "stop", type: "whole", operator: "greaterThanOrEqual", formulae: [0], error: "يرجى إدخال رقم صحيح." };
    } else if (c.money) {
      v = { ...base, errorStyle: "stop", type: "decimal", operator: "greaterThanOrEqual", formulae: [0], error: "يرجى إدخال مبلغ صحيح." };
    } else {
      v = { ...base, type: "textLength", operator: "lessThanOrEqual", formulae: [200], error: "النص طويل جداً." };
    }
    dvs.add(`${letter}2:${letter}${ROWS + 1}`, v);
  });

  const ins = wb.addWorksheet("تعليمات ومثال", { views: [{ rightToLeft: true }] });
  ins.getColumn(1).width = 110;
  const usedGroups = Object.entries(groups).filter(([g]) => columns.some((c) => c.group === g));
  const lines: [string, "title" | "head" | "text"][] = [
    [opts.title, "title"],
    ["", "text"],
    ["طريقة التعبئة", "head"],
    ...opts.steps.map((t, i): [string, "text"] => [`${i + 1}. ${t}`, "text"]),
    ["", "text"],
    ["ألوان العناوين", "head"],
    [usedGroups.map(([, g]) => g.label).join(" · "), "text"],
    ["", "text"],
    ["مثال (بيانات وهمية للتوضيح فقط — لا تنسخه إلى ورقة البيانات)", "head"],
    ...columns.map((c): [string, "text"] => [`${c.header}:  ${c.example}`, "text"]),
  ];
  lines.forEach(([t, kind], i) => {
    const cell = ins.getCell(i + 1, 1);
    cell.value = t;
    cell.font = { bold: kind !== "text", size: kind === "title" ? 13 : 11, color: { argb: kind === "title" ? "FF7D0000" : "FF1F1A17" } };
    cell.alignment = { horizontal: "right", wrapText: true };
  });
  return wb;
}
