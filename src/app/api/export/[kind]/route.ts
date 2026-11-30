// تصدير القوايم لـ Excel (لأصحاب صلاحية قسم العملاء)
import { can, canAccess, getCurrentUser } from "@/lib/auth";
import { CLIENT_STATUS_LABELS, CONTRACT_STATE_LABELS, CONTRACT_TYPE_LABELS, contractState, saudizationRate } from "@/lib/clients";
import { db } from "@/lib/db";
import { ExcelJS, addSheet, xlsxResponse } from "@/lib/excel";
import { IMPORT_COLUMNS } from "@/lib/import-columns";
import { findSection } from "@/lib/nav";
import { attendanceData, monthSummary } from "@/lib/attendance";
import { DAY_MS, currentMonthKey, monthBounds } from "@/lib/time";

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const user = await getCurrentUser();
  const { kind } = await params;
  const section = kind === "attendance" ? "attendance" : kind === "payroll" ? "employees" : "clients";
  if (!user || !canAccess(user, findSection(section)!)) return new Response("غير مسموح", { status: 403 });
  if (kind === "payroll" && !can(user, "employees", "MANAGE")) return new Response("غير مسموح", { status: 403 });
  const wb = new ExcelJS.Workbook();
  wb.creator = "NGT";
  const today = new Date().toISOString().slice(0, 10);

  if (kind === "clients") {
    const clients = await db.client.findMany({
      where: { archivedAt: null }, orderBy: { name: "asc" },
      include: { accountManager: { select: { name: true } }, companies: { orderBy: { name: "asc" } } },
    });
    addSheet(wb, "العملاء", [
      { header: "اسم العميل", key: "name", width: 28 }, { header: "رقم الهوية", key: "nationalId" },
      { header: "الجوال", key: "phone" }, { header: "جوال آخر", key: "phone2" }, { header: "البريد", key: "email", width: 26 },
      { header: "المدينة", key: "city" }, { header: "الحالة", key: "status", width: 12 }, { header: "مميز", key: "vip", width: 8 },
      { header: "المصدر", key: "source" }, { header: "المسؤول", key: "manager" }, { header: "عدد الشركات", key: "companies", width: 12 },
      { header: "تاريخ التسجيل", key: "createdAt", date: true }, { header: "ملاحظات", key: "notes", width: 30 },
    ], clients.map((c) => ({
      name: c.name, nationalId: c.nationalId, phone: c.phone, phone2: c.phone2, email: c.email, city: c.city,
      status: CLIENT_STATUS_LABELS[c.status], vip: c.vip ? "⭐" : "", source: c.source, manager: c.accountManager?.name,
      companies: c.companies.length, createdAt: c.createdAt, notes: c.notes,
    })));
    addSheet(wb, "الشركات", [
      { header: "الشركة", key: "name", width: 30 }, { header: "المالك", key: "client", width: 26 },
      { header: "السجل التجاري", key: "crNumber" }, { header: "انتهاء السجل", key: "crExpiry", date: true },
      { header: "الرقم الموحد", key: "unifiedNumber" }, { header: "الرقم الضريبي", key: "vatNumber", width: 20 },
      { header: "العنوان الوطني", key: "nationalAddress" }, { header: "ملف مكتب العمل", key: "molFileNumber" },
      { header: "رقم التأمينات", key: "gosiNumber" }, { header: "الكيان القانوني", key: "legalForm", width: 22 },
      { header: "المدينة", key: "city" }, { header: "النشاط", key: "activity", width: 22 }, { header: "النطاق", key: "nitaqat" },
      { header: "سعوديين", key: "saudi", width: 10 }, { header: "غير سعوديين", key: "nonSaudi", width: 12 }, { header: "نسبة السعودة %", key: "rate", width: 14 },
    ], clients.flatMap((c) => c.companies.map((co) => ({
      ...co, client: c.name, saudi: co.saudiCount, nonSaudi: co.nonSaudiCount, rate: saudizationRate(co.saudiCount, co.nonSaudiCount),
    }))));
    return xlsxResponse(wb, `عملاء-NGT-${today}.xlsx`);
  }

  if (kind === "contracts") {
    const contracts = await db.contract.findMany({
      where: { client: { archivedAt: null } }, orderBy: { number: "asc" },
      include: { client: { select: { name: true } }, company: { select: { name: true } } },
    });
    addSheet(wb, "العقود", [
      { header: "رقم العقد", key: "number", width: 10 }, { header: "العنوان", key: "title", width: 34 },
      { header: "العميل", key: "client", width: 24 }, { header: "الشركة", key: "company", width: 24 },
      { header: "النوع", key: "type", width: 12 }, { header: "القيمة (ريال)", key: "value", money: true, width: 14 },
      { header: "البداية", key: "startDate", date: true }, { header: "النهاية", key: "endDate", date: true },
      { header: "تجديد تلقائي", key: "autoRenew", width: 12 }, { header: "الحالة", key: "state", width: 12 }, { header: "الشروط", key: "terms", width: 34 },
    ], contracts.map((c) => ({
      number: `C-${String(c.number).padStart(4, "0")}`, title: c.title, client: c.client.name, company: c.company?.name,
      type: CONTRACT_TYPE_LABELS[c.type], value: num(c.value), startDate: c.startDate, endDate: c.endDate,
      autoRenew: c.autoRenew ? "نعم" : "", state: CONTRACT_STATE_LABELS[contractState(c)], terms: c.terms,
    })));
    return xlsxResponse(wb, `عقود-NGT-${today}.xlsx`);
  }

  // ملف التحويل البنكي للرواتب
  if (kind === "payroll") {
    const run = await db.payrollRun.findUnique({
      where: { id: new URL(req.url).searchParams.get("run") ?? "" },
      include: { slips: { include: { employee: { select: { number: true, fullName: true, nationalId: true } } }, orderBy: { employee: { fullName: "asc" } } } },
    });
    if (!run) return new Response("غير موجود", { status: 404 });
    addSheet(wb, "التحويل البنكي", [
      { header: "م", key: "i", width: 6 }, { header: "الرقم الوظيفي", key: "no", width: 12 }, { header: "اسم الموظف", key: "name", width: 28 },
      { header: "رقم الهوية / الإقامة", key: "nid", width: 16 }, { header: "البنك", key: "bank", width: 18 }, { header: "الآيبان", key: "iban", width: 30 },
      { header: "صافي الراتب", key: "net", money: true, width: 14 }, { header: "الأساسي", key: "basic", money: true, width: 12 },
      { header: "السكن", key: "housing", money: true, width: 12 }, { header: "بدلات أخرى", key: "allow", money: true, width: 12 }, { header: "الاستقطاعات", key: "ded", money: true, width: 12 },
      { header: "منها أقساط سلف", key: "adv", money: true, width: 14 }, { header: "منها جزاءات", key: "pen", money: true, width: 12 },
    ], run.slips.map((s, i) => ({
      i: i + 1, no: `EMP-${String(s.employee.number).padStart(4, "0")}`, name: s.employee.fullName, nid: s.employee.nationalId,
      bank: s.bankName, iban: s.iban, net: Number(s.net), basic: Number(s.basic), housing: Number(s.housing),
      allow: Number(s.transport) + Number(s.otherAllowances) + Number(s.overtime) + Number(s.bonus), ded: Number(s.totalDeductions), adv: Number(s.advanceDeduction), pen: Number(s.penaltyDeduction),
    })));
    return xlsxResponse(wb, `رواتب-NGT-${run.month}.xlsx`);
  }

  if (kind === "attendance") {
    const m = new URL(req.url).searchParams.get("month") ?? "";
    const month = /^\d{4}-\d{2}$/.test(m) ? m : currentMonthKey();
    const { start, end } = monthBounds(month);
    const last = new Date(end.getTime() - DAY_MS);
    const emps = await db.employee.findMany({ where: { status: { not: "TERMINATED" } }, orderBy: { fullName: "asc" }, select: { id: true, number: true, fullName: true, jobTitle: true, hireDate: true } });
    const data = await attendanceData(emps.map((e) => e.id), start, last);
    addSheet(wb, `الحضور ${month}`, [
      { header: "الرقم الوظيفي", key: "no", width: 12 }, { header: "الموظف", key: "name", width: 26 }, { header: "المسمى", key: "title", width: 24 },
      { header: "أيام العمل", key: "workdays", width: 11 }, { header: "حضور", key: "present", width: 9 }, { header: "إجازة", key: "leave", width: 9 },
      { header: "غياب", key: "absent", width: 9 }, { header: "مأمورية / عن بعد", key: "mission", width: 14 },
      { header: "مرات التأخير", key: "lateCount", width: 12 }, { header: "دقائق التأخير", key: "lateMinutes", width: 12 },
      { header: "مرات الانصراف المبكر", key: "earlyCount", width: 16 }, { header: "دقائق الانصراف المبكر", key: "earlyMinutes", width: 16 },
      { header: "ساعات العمل", key: "workedHours", width: 12 }, { header: "أيام بدون انصراف", key: "missingOut", width: 14 },
      { header: "عمل إضافي معتمد (ساعة)", key: "otHours", width: 18 },
    ], emps.map((e) => {
      const s = monthSummary(e, start, last, data);
      return { no: `EMP-${String(e.number).padStart(4, "0")}`, name: e.fullName, title: e.jobTitle, ...s,
        workedHours: Math.round(s.workedMinutes / 6) / 10, otHours: Math.round(s.overtimeMinutes / 6) / 10 };
    }));
    // ورقة تفصيلية: كل يوم لكل موظف
    const detail: Record<string, unknown>[] = [];
    for (const e of emps) for (let t = start.getTime(); t <= last.getTime(); t += DAY_MS) {
      const day = new Date(t);
      const st = data.state(e, day);
      if (["future", "before-hire"].includes(st.kind)) continue;
      const p = st.kind === "present" ? st : null;
      detail.push({
        name: e.fullName, date: day, state: st.label + (p?.mission ? " (مأمورية)" : ""), in: p?.checkIn ?? "", out: p?.checkOut ?? "",
        late: p ? p.late : "", early: p ? p.early : "", worked: p?.worked ?? "", source: p ? ({ SELF: "المنصة", MANUAL: "يدوي", CORRECTION: "تصحيح", DEVICE: "جهاز البصمة" } as Record<string, string>)[p.record.source] ?? p.record.source : "",
      });
    }
    addSheet(wb, "التفاصيل اليومية", [
      { header: "الموظف", key: "name", width: 26 }, { header: "التاريخ", key: "date", date: true, width: 13 }, { header: "الحالة", key: "state", width: 16 },
      { header: "الحضور", key: "in", width: 10 }, { header: "الانصراف", key: "out", width: 10 }, { header: "التأخير (دقيقة)", key: "late", width: 14 },
      { header: "انصراف مبكر (دقيقة)", key: "early", width: 16 }, { header: "دقائق العمل", key: "worked", width: 12 }, { header: "المصدر", key: "source", width: 12 },
    ], detail);
    return xlsxResponse(wb, `حضور-NGT-${month}.xlsx`);
  }

  if (kind === "template") {
    const ws = addSheet(wb, "العملاء", IMPORT_COLUMNS.map((c) => ({ header: c.header + (("required" in c && c.required) ? " *" : ""), key: c.key, width: 22 })),
      [Object.fromEntries(IMPORT_COLUMNS.map((c) => [c.key, c.example]))]);
    ws.getRow(2).font = { color: { argb: "FF888888" }, italic: true };
    ws.getColumn("crExpiry").numFmt = "@";
    addSheet(wb, "تعليمات", [{ header: "تعليمات", key: "t", width: 90 }], [
      { t: "الصف الرمادي مثال توضيحي — احذفه أو اكتب فوقه." },
      { t: "اسم العميل إلزامي، وبقية الأعمدة اختيارية." },
      { t: "الحالة: نشط أو محتمل أو متوقف (إذا تُركت فارغة تُعتبر: نشط)." },
      { t: "صيغة التاريخ: 2027-03-15" },
      { t: "إذا كان للعميل أكثر من شركة: كرّر اسمه ورقم هويته في صف مستقل لكل شركة." },
      { t: "العميل المسجّل مسبقاً (برقم الهوية نفسه) لن يتكرر، وستُضاف شركاته الجديدة فقط." },
      { t: "سيتم تخطي الشركة التي سجلها التجاري مسجّل مسبقاً." },
    ]);
    return xlsxResponse(wb, "قالب-استيراد-العملاء.xlsx");
  }

  return new Response("غير موجود", { status: 404 });
}
