"use server";

import { revalidatePath } from "next/cache";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { ExcelJS, cellText } from "@/lib/excel";
import { EMPLOYEE_IMPORT_COLUMNS, SALARY_KEYS, employeeColumnOfHeader, type EmployeeImportKey, type EmployeeImportReport } from "@/lib/employee-import-columns";
import { isValidSaudiIban, normalizeIban } from "@/lib/hr";
import { fixPhone, nameKey, parseDay } from "@/lib/import-columns";

const MAX_ROWS = 1000;
const GENDER: Record<string, "MALE" | "FEMALE"> = { "ذكر": "MALE", "أنثى": "FEMALE", "انثى": "FEMALE" };
const EMP_TYPE: Record<string, "FULL_TIME" | "PART_TIME" | "TEMPORARY" | "TRAINEE"> = {
  "دوام كامل": "FULL_TIME", "دوام جزئي": "PART_TIME", "عقد مؤقت": "TEMPORARY", "مؤقت": "TEMPORARY", "متدرب": "TRAINEE",
};
const YES = new Set(["نعم", "مسجل", "مسجّل", "yes", "true", "1"]);
const NO = new Set(["لا", "غير مسجل", "no", "false", "0"]);

export type EmployeeImportState = { error?: string; report?: EmployeeImportReport } | undefined;

export async function importEmployees(_prev: EmployeeImportState, formData: FormData): Promise<EmployeeImportState> {
  const user = await requireSection("employees", "EDIT");
  const canSalary = can(user, "employees", "MANAGE");
  const mode = formData.get("mode") === "commit" ? "commit" : "check";
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "يرجى اختيار ملف Excel" };
  if (file.size > 5 * 1024 * 1024) return { error: "حجم الملف يتجاوز 5 ميجابايت" };

  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(await file.arrayBuffer()); } catch { return { error: "الملف ليس ملف Excel (xlsx) صالحاً" }; }
  const ws = wb.worksheets[0];
  if (!ws) return { error: "الملف فارغ" };

  const colOf = new Map<EmployeeImportKey, number>();
  ws.getRow(1).eachCell((cell, col) => {
    const c = employeeColumnOfHeader(cellText(cell.value));
    if (c && !colOf.has(c.key)) colOf.set(c.key, col);
  });
  if (!colOf.has("fullName")) return { error: `لم يُعثر على عمود "${EMPLOYEE_IMPORT_COLUMNS.find((c) => c.key === "fullName")!.header}" في الصف الأول. يرجى استخدام النموذج الجاهز` };

  type Row = Record<EmployeeImportKey, string> & { row: number };
  const rows: Row[] = [];
  ws.eachRow((r, i) => {
    if (i === 1) return;
    const o = { row: i } as Row;
    for (const c of EMPLOYEE_IMPORT_COLUMNS) o[c.key] = colOf.has(c.key) ? cellText(r.getCell(colOf.get(c.key)!).value) : "";
    if (EMPLOYEE_IMPORT_COLUMNS.some((c) => o[c.key])) rows.push(o);
  });
  if (rows.length === 0) return { error: "لا توجد بيانات في الملف" };
  if (rows.length > MAX_ROWS) return { error: `يحتوي الملف على أكثر من ${MAX_ROWS} صف. يرجى تقسيمه إلى عدة ملفات` };

  const report: EmployeeImportReport = { mode, rows: rows.length, newEmployees: 0, skipped: 0, errors: [], notes: [] };
  const note = (row: number, msg: string) => report.notes.push({ row, msg });

  const [existingIds, existingCodes, employees] = await Promise.all([
    db.employee.findMany({ where: { nationalId: { in: rows.map((r) => r.nationalId).filter(Boolean) } }, select: { nationalId: true, fullName: true } }),
    db.employee.findMany({ where: { attendanceCode: { in: rows.map((r) => r.attendanceCode).filter(Boolean) } }, select: { attendanceCode: true, fullName: true } }),
    db.employee.findMany({ where: { status: { not: "TERMINATED" } }, select: { id: true, fullName: true } }),
  ]);
  const existingId = new Map(existingIds.map((e) => [e.nationalId!, e.fullName]));
  const existingCode = new Map(existingCodes.map((e) => [e.attendanceCode!, e.fullName]));
  // المدير المباشر: موظف مسجّل، أو موظف جديد في نفس الملف
  const managerByName = new Map<string, string>();
  const dupNames = new Set<string>();
  for (const e of employees) { const k = nameKey(e.fullName); if (managerByName.has(k)) dupNames.add(k); managerByName.set(k, e.id); }
  const fileNames = new Map<string, number>();
  for (const r of rows) if (r.fullName) { const k = nameKey(r.fullName); fileNames.set(k, (fileNames.get(k) ?? 0) + 1); }

  // الاستيراد متسامح: أي خانة بصيغة غير صحيحة تُصلَح أو تُترك فارغة مع ملاحظة توضّحها، ولا يُرفض الملف بسببها
  const date = (r: Row, k: EmployeeImportKey, label: string) => {
    if (!r[k]) return null;
    const d = parseDay(r[k]);
    if (!d || d.getUTCFullYear() < 1930 || d.getUTCFullYear() > 2100) { note(r.row, `${label} "${r[k]}" غير مفهوم — تُرك فارغاً`); return null; }
    return d;
  };
  const money = (r: Row, k: EmployeeImportKey, label: string) => {
    const raw = r[k].replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[٫]/g, ".");
    if (!raw.trim()) return null;
    const v = raw.replace(/[^\d.]/g, "");
    if (!/^\d+(\.\d+)?$/.test(v)) { note(r.row, `${label} "${r[k]}" ليس مبلغاً — تُرك فارغاً`); return null; }
    const n = Math.round(Number(v) * 100) / 100;
    if (v !== raw.replace(/[,\s]/g, "")) note(r.row, `${label}: حُفظ المبلغ ${n} من "${r[k]}"`);
    return String(n);
  };
  const today = new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()));

  type Plan = { row: number; nameKey: string; manager: string; data: Record<string, unknown> };
  const plans: Plan[] = [];
  const seenIds = new Set<string>();
  const seenCodes = new Set<string>();
  let salaryIgnored = false;

  for (const r of rows) {
    // الاسم: لا يُنشأ موظف بلا اسم (يُستعمل الاسم الإنجليزي إن وُجد)
    let fullName = r.fullName.replace(/\s+/g, " ").trim();
    if (fullName.length < 2 && r.fullNameEn.trim().length >= 2) { fullName = r.fullNameEn.trim(); note(r.row, `الاسم العربي مفقود — سُجّل الموظف بالاسم الإنجليزي "${fullName}"`); }
    if (fullName.length < 2) { report.skipped++; note(r.row, "صف دون اسم — تُخطّي"); continue; }
    const jobTitle = r.jobTitle.trim().length >= 2 ? r.jobTitle.trim() : "غير محدد";
    if (jobTitle === "غير محدد") note(r.row, "المسمى الوظيفي مفقود — سُجّل «غير محدد»، عدّله من ملف الموظف");

    let nationalId = r.nationalId.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[\s-]/g, "");
    if (nationalId && existingId.has(nationalId)) {
      report.skipped++;
      note(r.row, `الموظف ${existingId.get(nationalId)} مسجّل مسبقاً برقم الهوية نفسه — لن يُضاف مرة أخرى`);
      continue;
    }
    if (nationalId && seenIds.has(nationalId)) { note(r.row, `رقم الهوية ${nationalId} مكرر في الملف — حُفظ الموظف دون رقم هوية`); nationalId = ""; }
    else if (nationalId && !/^[12]\d{9}$/.test(nationalId)) note(r.row, `رقم الهوية "${r.nationalId}" لا يطابق الصيغة المعتادة (10 أرقام تبدأ بـ 1 أو 2) — حُفظ كما هو، راجعه`);

    const phone = fixPhone(r.phone);
    const emergencyPhone = fixPhone(r.emergencyPhone);
    for (const [v, label] of [[phone, "رقم الجوال"], [emergencyPhone, "جوال الطوارئ"]] as const) {
      if (v && !/^(05\d{8}|\+?\d{9,15})$/.test(v)) note(r.row, `${label} "${v}" بصيغة غير معتادة — حُفظ كما هو`);
    }
    let personalEmail = r.personalEmail.trim();
    if (personalEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(personalEmail)) { note(r.row, `البريد الشخصي "${personalEmail}" غير صحيح — تُرك فارغاً`); personalEmail = ""; }
    const gender = r.gender ? GENDER[r.gender.trim()] ?? null : null;
    if (r.gender && !gender) note(r.row, `الجنس "${r.gender}" غير مفهوم (ذكر أو أنثى) — تُرك فارغاً`);
    let employmentType = r.employmentType ? EMP_TYPE[r.employmentType.trim()] : "FULL_TIME";
    if (!employmentType) { note(r.row, `نوع التوظيف "${r.employmentType}" غير مفهوم — سُجّل «دوام كامل»`); employmentType = "FULL_TIME"; }
    let attendanceCode = r.attendanceCode.trim();
    if (attendanceCode) {
      if (seenCodes.has(attendanceCode)) { note(r.row, `رقم البصمة ${attendanceCode} مكرر في الملف — تُرك فارغاً`); attendanceCode = ""; }
      else if (existingCode.has(attendanceCode)) { note(r.row, `رقم البصمة ${attendanceCode} مستخدم للموظف ${existingCode.get(attendanceCode)} — تُرك فارغاً`); attendanceCode = ""; }
    }
    let mk = r.manager ? nameKey(r.manager) : "";
    if (mk) {
      const why = mk === nameKey(fullName) ? "لا يمكن أن يكون المدير المباشر هو الموظف نفسه"
        : dupNames.has(mk) || (fileNames.get(mk) ?? 0) > 1 ? `يوجد أكثر من موظف باسم "${r.manager}"`
        : !managerByName.has(mk) && !fileNames.has(mk) ? `المدير المباشر "${r.manager}" غير مسجّل في المنصة ولا موجود في الملف` : "";
      if (why) { note(r.row, `${why} — لم يُربط بمدير، اربطه من ملف الموظف`); mk = ""; }
    }
    const dates = {
      birthDate: date(r, "birthDate", "تاريخ الميلاد"), idExpiry: date(r, "idExpiry", "انتهاء الهوية"),
      passportExpiry: date(r, "passportExpiry", "انتهاء الجواز"), hireDate: parseDay(r.hireDate),
      probationEnd: date(r, "probationEnd", "نهاية فترة التجربة"), contractEnd: date(r, "contractEnd", "نهاية العقد"),
    };
    if (!dates.hireDate) { dates.hireDate = today; note(r.row, `تاريخ الالتحاق ${r.hireDate ? `"${r.hireDate}" غير مفهوم` : "مفقود"} — سُجّل تاريخ اليوم، عدّله من ملف الموظف`); }

    let salary: Record<string, unknown> = {};
    const hasSalary = SALARY_KEYS.some((k) => r[k]);
    if (hasSalary && !canSalary) salaryIgnored = true;
    if (hasSalary && canSalary) {
      let iban = r.iban ? normalizeIban(r.iban) : null;
      if (iban && !isValidSaudiIban(iban)) { note(r.row, "رقم الآيبان غير صحيح (يجب أن يبدأ بـ SA ويتكون من 24 خانة) — تُرك فارغاً، أضفه من ملف الموظف"); iban = null; }
      const gosi = r.gosiRegistered.trim().toLowerCase();
      if (gosi && !YES.has(gosi) && !NO.has(gosi)) note(r.row, `مسجّل في التأمينات "${r.gosiRegistered}" غير مفهوم (نعم أو لا) — سُجّل «لا»`);
      const carry = r.leaveCarryover.replace(/[^\d]/g, "");
      if (r.leaveCarryover && !/^\d{1,3}$/.test(r.leaveCarryover.trim())) note(r.row, `رصيد الإجازة المرحّل "${r.leaveCarryover}" غير صحيح — ${carry && carry.length <= 3 ? `حُفظ ${carry} يوماً` : "سُجّل صفراً"}`);
      salary = {
        basicSalary: money(r, "basicSalary", "الراتب الأساسي"), housingAllowance: money(r, "housingAllowance", "بدل السكن"),
        transportAllowance: money(r, "transportAllowance", "بدل النقل"), otherAllowances: money(r, "otherAllowances", "بدلات أخرى"),
        bankName: r.bankName || null, iban, gosiRegistered: YES.has(gosi), leaveCarryover: carry && carry.length <= 3 ? Number(carry) : 0,
      };
    }
    if (nationalId) seenIds.add(nationalId);
    if (attendanceCode) seenCodes.add(attendanceCode);
    if (!nationalId && managerByName.has(nameKey(fullName))) note(r.row, `يوجد موظف مسجّل باسم "${fullName}" — تأكد أنه ليس الشخص نفسه`);

    plans.push({
      row: r.row, nameKey: nameKey(fullName), manager: mk,
      data: {
        fullName, fullNameEn: r.fullNameEn || null, gender, maritalStatus: r.maritalStatus || null,
        nationality: r.nationality || null, nationalId: nationalId || null, passportNumber: r.passportNumber || null,
        phone: phone || null, personalEmail: personalEmail || null, city: r.city || null, address: r.address || null,
        emergencyName: r.emergencyName || null, emergencyRelation: r.emergencyRelation || null, emergencyPhone: emergencyPhone || null,
        jobTitle, orgDepartment: r.orgDepartment || null, employmentType, workLocation: r.workLocation || null,
        attendanceCode: attendanceCode || null, notes: r.notes || null, ...dates, ...salary,
      },
    });
  }
  if (salaryIgnored) note(0, "بيانات الراتب والبنك في الملف لن تُحفظ لأنها تحتاج صلاحية «إدارة» في قسم الموظفين");
  report.newEmployees = plans.length;

  // المدير من نفس الملف لازم يكون هيتضاف؛ وإلا لا يُربط
  const planNames = new Set(plans.map((p) => p.nameKey));
  for (const p of plans) {
    if (p.manager && !managerByName.has(p.manager) && !planNames.has(p.manager)) { note(p.row, "المدير المباشر موجود في الملف لكن صفه متخطّى — لم يُربط بمدير"); p.manager = ""; }
  }
  // منع الحلقة بين الجدد: (أ) مديره (ب) و(ب) مديره (أ) — يُفك الربط مع ملاحظة
  const managerOfNew = new Map(plans.map((p) => [p.nameKey, p.manager]));
  for (const p of plans) {
    let cur = p.manager;
    for (let i = 0; cur && i <= plans.length; i++) {
      if (cur === p.nameKey) { note(p.row, "تسلسل المدير المباشر يعود إلى الموظف نفسه — لم يُربط بمدير"); p.manager = ""; managerOfNew.set(p.nameKey, ""); break; }
      cur = managerOfNew.get(cur) ?? "";
    }
  }

  report.notes.sort((a, b) => a.row - b.row);
  if (mode === "check") return { report };

  // الحفظ صفاً صفاً: لو تعذّر حفظ صف لا يوقف بقية الملف
  const idOf = new Map<string, string>();
  const created: { id: string; manager: string }[] = [];
  for (const p of plans) {
    try {
      const e = await db.employee.create({ data: p.data as never, select: { id: true } });
      idOf.set(p.nameKey, e.id);
      created.push({ id: e.id, manager: p.manager });
    } catch {
      try {
        // غالباً تعارض رقم الهوية أو البصمة مع موظف أُضيف للتو: يُحفظ دونهما
        const e = await db.employee.create({ data: { ...(p.data as object), nationalId: null, attendanceCode: null } as never, select: { id: true } });
        idOf.set(p.nameKey, e.id);
        created.push({ id: e.id, manager: p.manager });
        note(p.row, "تعارض رقم الهوية أو البصمة مع موظف آخر — حُفظ الموظف دونهما");
      } catch { note(p.row, "تعذّر حفظ هذا الصف — أضف الموظف يدوياً"); report.skipped++; }
    }
  }
  // الربط بالمدير بعد إنشاء الكل (الموظف الجديد يسبق أو يلي مديره في الملف)
  for (const c of created) {
    if (!c.manager) continue;
    const managerId = idOf.get(c.manager) ?? managerByName.get(c.manager);
    if (managerId) await db.employee.update({ where: { id: c.id }, data: { managerId } }).catch(() => null);
  }
  report.newEmployees = created.length;
  report.notes.sort((a, b) => a.row - b.row);
  revalidatePath("/employees/profiles");
  return { report };
}
