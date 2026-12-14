"use server";

import { revalidatePath } from "next/cache";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { ExcelJS, cellText } from "@/lib/excel";
import { EMPLOYEE_IMPORT_COLUMNS, SALARY_KEYS, employeeColumnOfHeader, type EmployeeImportKey, type EmployeeImportReport } from "@/lib/employee-import-columns";
import { isValidSaudiIban, normalizeIban } from "@/lib/hr";
import { fixPhone, nameKey } from "@/lib/import-columns";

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
  for (const k of ["fullName", "jobTitle", "hireDate"] as const) {
    if (!colOf.has(k)) return { error: `لم يُعثر على عمود "${EMPLOYEE_IMPORT_COLUMNS.find((c) => c.key === k)!.header}" في الصف الأول. يرجى استخدام النموذج الجاهز` };
  }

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
  const err = (row: number, msg: string) => report.errors.push({ row, msg });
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

  const date = (r: Row, k: EmployeeImportKey, label: string) => {
    if (!r[k]) return null;
    const d = new Date(r[k]);
    if (isNaN(d.getTime()) || d.getFullYear() < 1930 || d.getFullYear() > 2100) { err(r.row, `صيغة ${label} غير صحيحة (الصيغة المطلوبة: 2027-03-15)`); return null; }
    return d;
  };
  const money = (r: Row, k: EmployeeImportKey, label: string) => {
    const v = r[k].replace(/[,\s]/g, "");
    if (!v) return null;
    if (!/^\d+(\.\d{1,2})?$/.test(v)) { err(r.row, `${label}: يرجى إدخال مبلغ صحيح`); return null; }
    return v;
  };

  type Plan = { row: number; nameKey: string; manager: string; data: Record<string, unknown> };
  const plans: Plan[] = [];
  const seenIds = new Set<string>();
  const seenCodes = new Set<string>();
  let salaryIgnored = false;

  for (const r of rows) {
    const before = report.errors.length;
    if (r.fullName.length < 3) err(r.row, "الاسم الكامل مفقود");
    if (r.jobTitle.length < 2) err(r.row, "المسمى الوظيفي مفقود");
    if (!r.hireDate) err(r.row, "تاريخ الالتحاق مفقود");
    if (r.nationalId && !/^[12]\d{9}$/.test(r.nationalId)) err(r.row, "يجب أن يتكون رقم الهوية أو الإقامة من 10 أرقام ويبدأ بـ 1 أو 2");
    if (r.nationalId && seenIds.has(r.nationalId)) err(r.row, "رقم الهوية مكرر في الملف");
    const phone = fixPhone(r.phone);
    const emergencyPhone = fixPhone(r.emergencyPhone);
    for (const [v, label] of [[phone, "رقم الجوال"], [emergencyPhone, "جوال الطوارئ"]] as const) {
      if (v && !/^(05\d{8}|\+?\d{9,15})$/.test(v)) err(r.row, `${label} غير صحيح`);
    }
    if (r.personalEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.personalEmail)) err(r.row, "البريد الشخصي غير صحيح");
    const gender = r.gender ? GENDER[r.gender] : null;
    if (r.gender && !gender) err(r.row, "الجنس: ذكر أو أنثى");
    const employmentType = r.employmentType ? EMP_TYPE[r.employmentType] : "FULL_TIME";
    if (!employmentType) err(r.row, "نوع التوظيف: دوام كامل أو دوام جزئي أو عقد مؤقت أو متدرب");
    if (r.attendanceCode) {
      if (seenCodes.has(r.attendanceCode)) err(r.row, "رقم البصمة مكرر في الملف");
      else if (existingCode.has(r.attendanceCode)) err(r.row, `رقم البصمة ${r.attendanceCode} مستخدم للموظف ${existingCode.get(r.attendanceCode)}`);
    }
    const mk = r.manager ? nameKey(r.manager) : "";
    if (mk) {
      if (mk === nameKey(r.fullName)) err(r.row, "لا يمكن أن يكون المدير المباشر هو الموظف نفسه");
      else if (dupNames.has(mk) || (fileNames.get(mk) ?? 0) > 1) err(r.row, `يوجد أكثر من موظف باسم "${r.manager}". يرجى ربط المدير يدوياً بعد الاستيراد`);
      else if (!managerByName.has(mk) && !fileNames.has(mk)) err(r.row, `المدير المباشر "${r.manager}" غير مسجّل في المنصة ولا موجود في الملف`);
    }
    const dates = {
      birthDate: date(r, "birthDate", "تاريخ الميلاد"), idExpiry: date(r, "idExpiry", "انتهاء الهوية"),
      passportExpiry: date(r, "passportExpiry", "انتهاء الجواز"), hireDate: date(r, "hireDate", "تاريخ الالتحاق"),
      probationEnd: date(r, "probationEnd", "نهاية فترة التجربة"), contractEnd: date(r, "contractEnd", "نهاية العقد"),
    };

    let salary: Record<string, unknown> = {};
    const hasSalary = SALARY_KEYS.some((k) => r[k]);
    if (hasSalary && !canSalary) salaryIgnored = true;
    if (hasSalary && canSalary) {
      const iban = r.iban ? normalizeIban(r.iban) : null;
      if (iban && !isValidSaudiIban(iban)) err(r.row, "رقم الآيبان غير صحيح (يجب أن يبدأ بـ SA ويتكون من 24 خانة)");
      const gosi = r.gosiRegistered.toLowerCase();
      if (gosi && !YES.has(gosi) && !NO.has(gosi)) err(r.row, "مسجّل في التأمينات: نعم أو لا");
      if (r.leaveCarryover && !/^\d{1,3}$/.test(r.leaveCarryover)) err(r.row, "رصيد الإجازة المرحّل: عدد أيام صحيح");
      salary = {
        basicSalary: money(r, "basicSalary", "الراتب الأساسي"), housingAllowance: money(r, "housingAllowance", "بدل السكن"),
        transportAllowance: money(r, "transportAllowance", "بدل النقل"), otherAllowances: money(r, "otherAllowances", "بدلات أخرى"),
        bankName: r.bankName || null, iban, gosiRegistered: YES.has(gosi), leaveCarryover: r.leaveCarryover ? Number(r.leaveCarryover) : 0,
      };
    }
    if (r.nationalId) seenIds.add(r.nationalId);
    if (r.attendanceCode) seenCodes.add(r.attendanceCode);
    if (report.errors.length > before) continue;

    if (r.nationalId && existingId.has(r.nationalId)) {
      report.skipped++;
      note(r.row, `الموظف ${existingId.get(r.nationalId)} مسجّل مسبقاً برقم الهوية نفسه — لن يُضاف مرة أخرى`);
      continue;
    }
    if (!r.nationalId && managerByName.has(nameKey(r.fullName))) note(r.row, `يوجد موظف مسجّل باسم "${r.fullName}" — تأكد أنه ليس الشخص نفسه`);

    plans.push({
      row: r.row, nameKey: nameKey(r.fullName), manager: mk,
      data: {
        fullName: r.fullName.replace(/\s+/g, " "), fullNameEn: r.fullNameEn || null, gender, maritalStatus: r.maritalStatus || null,
        nationality: r.nationality || null, nationalId: r.nationalId || null, passportNumber: r.passportNumber || null,
        phone: phone || null, personalEmail: r.personalEmail || null, city: r.city || null, address: r.address || null,
        emergencyName: r.emergencyName || null, emergencyRelation: r.emergencyRelation || null, emergencyPhone: emergencyPhone || null,
        jobTitle: r.jobTitle, orgDepartment: r.orgDepartment || null, employmentType, workLocation: r.workLocation || null,
        attendanceCode: r.attendanceCode || null, notes: r.notes || null, ...dates, ...salary,
      },
    });
  }
  if (salaryIgnored) note(0, "بيانات الراتب والبنك في الملف لن تُحفظ لأنها تحتاج صلاحية «إدارة» في قسم الموظفين");
  report.newEmployees = plans.length;

  // مدير من نفس الملف لازم يكون هيتضاف (مش متخطّى ولا فيه خطأ)
  const planNames = new Set(plans.map((p) => p.nameKey));
  for (const p of plans) {
    if (p.manager && !managerByName.has(p.manager) && !planNames.has(p.manager)) err(p.row, "المدير المباشر موجود في الملف لكن صفه به خطأ أو متخطّى");
  }
  // منع الحلقة بين الجدد: (أ) مديره (ب) و(ب) مديره (أ)
  const managerOfNew = new Map(plans.map((p) => [p.nameKey, p.manager]));
  for (const p of plans) {
    let cur = p.manager;
    for (let i = 0; cur && i <= plans.length; i++) {
      if (cur === p.nameKey) { err(p.row, "تسلسل المدير المباشر يعود إلى الموظف نفسه. يرجى مراجعة عمود المدير المباشر"); break; }
      cur = managerOfNew.get(cur) ?? "";
    }
  }

  report.errors.sort((a, b) => a.row - b.row);
  if (mode === "check" || report.errors.length > 0) return { report: { ...report, mode: "check" } };

  try {
    await db.$transaction(async (tx) => {
      const idOf = new Map<string, string>();
      const ids: string[] = [];
      for (const p of plans) {
        const e = await tx.employee.create({ data: p.data as never, select: { id: true } });
        idOf.set(p.nameKey, e.id);
        ids.push(e.id);
      }
      // الربط بالمدير بعد إنشاء الكل (الموظف الجديد يسبق أو يلي مديره في الملف)
      for (const [i, p] of plans.entries()) {
        if (!p.manager) continue;
        const managerId = idOf.get(p.manager) ?? managerByName.get(p.manager);
        if (managerId) await tx.employee.update({ where: { id: ids[i] }, data: { managerId } });
      }
    }, { timeout: 60_000 });
  } catch {
    return { error: "حدث خطأ أثناء الحفظ ولم يُستورد أي موظف. يرجى إعادة الفحص والمحاولة مرة أخرى" };
  }
  revalidatePath("/employees/profiles");
  return { report };
}
