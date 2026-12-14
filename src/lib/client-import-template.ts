import "server-only";
import { CLIENT_SOURCES, LEGAL_FORMS } from "@/lib/clients";
import { ExcelJS } from "@/lib/excel";
import { IMPORT_CITIES, IMPORT_GROUPS, IMPORT_NATIONALITIES, TEMPLATE_COLUMNS, type ImportList } from "@/lib/import-columns";

const ROWS = 500;
const STATUSES = ["نشط", "محتمل", "متوقف"];

// نموذج «تسجيل العملاء» للتعبئة ثم الاستيراد: عناوين ملوّنة حسب نوع البيانات، رسائل إرشاد، قوائم اختيار، وتنبيه عند نقص الأرقام
export function buildClientImportTemplate(userNames: string[]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("العملاء", { views: [{ rightToLeft: true, state: "frozen", xSplit: 1, ySplit: 1 }] });
  const thin = { style: "thin" as const, color: { argb: "FFD9D9D9" } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };

  ws.columns = TEMPLATE_COLUMNS.map((c) => ({ key: c.key, width: c.width }));
  const head = ws.getRow(1);
  TEMPLATE_COLUMNS.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.header + ("required" in c && c.required ? " *" : "");
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: IMPORT_GROUPS[c.group as keyof typeof IMPORT_GROUPS].argb } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = border;
  });
  head.height = 36;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: TEMPLATE_COLUMNS.length } };

  // القوائم في ورقة مخفية
  const lists = wb.addWorksheet("القوائم", { state: "hidden" });
  const listData: [ImportList, string, string[]][] = [
    ["nationalities", "الجنسيات", IMPORT_NATIONALITIES],
    ["cities", "المدن", IMPORT_CITIES],
    ["legalForms", "نوع الكيان", LEGAL_FORMS],
    ["sources", "مصدر العميل", CLIENT_SOURCES],
    ["users", "الموظفون", userNames.length ? userNames : ["—"]],
    ["statuses", "الحالة", STATUSES],
  ];
  const listRef = new Map<ImportList, string>();
  listData.forEach(([key, title, items], j) => {
    const col = lists.getColumn(j + 1);
    col.values = [title, ...items];
    const letter = col.letter;
    listRef.set(key, `'القوائم'!$${letter}$2:$${letter}$${items.length + 1}`);
  });

  for (let r = 2; r <= ROWS + 1; r++) {
    const row = ws.getRow(r);
    TEMPLATE_COLUMNS.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      cell.border = border;
      cell.alignment = { horizontal: "right", vertical: "middle" };
      if (r % 2 === 0) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF7F3EE" } };
      if ("text" in c && c.text) cell.numFmt = "@";
      if ("date" in c && c.date) cell.numFmt = "yyyy-mm-dd";
    });
  }

  // التحقق لكل عمود كنطاق واحد (A2:A501). الإضافة خلية خلية تُنتج في exceljs نطاقات متداخلة يعتبرها Excel تلفاً في الملف
  const dvs = (ws as unknown as { dataValidations: { add(address: string, v: ExcelJS.DataValidation): void } }).dataValidations;
  TEMPLATE_COLUMNS.forEach((c, i) => {
    const letter = ws.getColumn(i + 1).letter;
    const range = `${letter}2:${letter}${ROWS + 1}`;
    const base = { allowBlank: true, showInputMessage: true, promptTitle: c.header.slice(0, 32), prompt: c.hint, showErrorMessage: true, errorStyle: "warning" as const, errorTitle: "تحقق من القيمة" };
    let v: ExcelJS.DataValidation;
    if ("list" in c && c.list) {
      v = { ...base, type: "list", formulae: [listRef.get(c.list)!], error: "القيمة ليست في القائمة. يمكنك المتابعة إن كانت صحيحة." };
    } else if ("length" in c && c.length) {
      const [min, max] = Array.isArray(c.length) ? c.length : [c.length, c.length];
      v = min === max
        ? { ...base, type: "textLength", operator: "equal", formulae: [min], error: `يجب أن يتكون من ${min} خانات.` }
        : { ...base, type: "textLength", operator: "between", formulae: [min, max], error: "الرقم غير مكتمل." };
    } else if ("date" in c && c.date) {
      v = { ...base, type: "date", operator: "greaterThan", formulae: [new Date(2000, 0, 1)], error: "اكتب التاريخ بالميلادي، مثال: 2027-03-15" };
    } else if ("int" in c && c.int) {
      v = { ...base, errorStyle: "stop", type: "whole", operator: "greaterThanOrEqual", formulae: [0], error: "يرجى إدخال رقم صحيح." };
    } else {
      v = { ...base, type: "textLength", operator: "lessThanOrEqual", formulae: [200], error: "النص طويل جداً." };
    }
    dvs.add(range, v);
  });

  // التعليمات ومثال ببيانات وهمية (في ورقة مستقلة حتى لا يُستورد بالخطأ)
  const ins = wb.addWorksheet("تعليمات ومثال", { views: [{ rightToLeft: true }] });
  ins.getColumn(1).width = 110;
  const lines: [string, boolean][] = [
    ["نموذج تسجيل العملاء", true],
    ["", false],
    ["طريقة التعبئة", true],
    ["1. كل صف في ورقة «العملاء» يمثل عميلاً واحداً مع شركة واحدة.", false],
    ["2. إذا كان للعميل أكثر من شركة: كرّر اسمه ورقم هويته في صف جديد لكل شركة.", false],
    ["3. «اسم العميل» إلزامي، وبقية الخانات تُعبّأ حسب المتوفر.", false],
    ["4. عند الوقوف على أي خانة تظهر رسالة توضح المطلوب، وبعض الخانات لها قائمة اختيار.", false],
    ["5. خانات الأرقام (الهوية، الجوال، السجل، الرقم الضريبي…) مهيأة لحفظ الصفر في البداية.", false],
    ["6. التاريخ بالميلادي بالصيغة: 2027-03-15", false],
    ["7. لا تغيّر عناوين الأعمدة في الصف الأول، ولا ترتيب الأوراق.", false],
    ["8. «الموظف المسؤول» يُختار من القائمة، وإن تُرك فارغاً يصبح المسؤول هو من يستورد الملف.", false],
    ["9. «مصدر العميل»: إن كتبت اسم عميل مسجّل في المنصة يُربط به كـ«أحاله إلينا».", false],
    ["10. العميل المسجّل مسبقاً (برقم الهوية نفسه) لا يتكرر، وتُضاف شركاته الجديدة فقط. والشركة المسجّل سجلها مسبقاً تُتخطّى.", false],
    ["", false],
    ["ألوان العناوين", true],
    [Object.values(IMPORT_GROUPS).map((g) => g.label).join(" · ") + " (بالترتيب: أحمر، بترولي، أخضر داكن، ذهبي)", false],
    ["", false],
    ["مثال (بيانات وهمية للتوضيح فقط — لا تنسخه إلى ورقة العملاء)", true],
    ...TEMPLATE_COLUMNS.map((c): [string, boolean] => [`${c.header}:  ${c.example}`, false]),
  ];
  lines.forEach(([t, bold], i) => {
    const cell = ins.getCell(i + 1, 1);
    cell.value = t;
    cell.font = { bold, size: i === 0 ? 13 : 11, color: { argb: i === 0 ? "FF7D0000" : "FF1F1A17" } };
    cell.alignment = { horizontal: "right", wrapText: true };
  });

  return wb;
}
