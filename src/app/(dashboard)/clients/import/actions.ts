"use server";

import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { ExcelJS, cellText } from "@/lib/excel";
import { IMPORT_COLUMNS, columnOfHeader, type ImportKey, type ImportReport } from "@/lib/import-columns";

const STATUS: Record<string, "ACTIVE" | "LEAD" | "INACTIVE"> = { "نشط": "ACTIVE", "محتمل": "LEAD", "عميل محتمل": "LEAD", "متوقف": "INACTIVE" };
const MAX_ROWS = 2000;
// مقارنة الأسماء: بدون فروق المسافات والهمزات والتاء المربوطة
const nameKey = (s: string) => s.trim().replace(/\s+/g, " ").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
// الجوال المكتوب كرقم في Excel يفقد الصفر: 551234567 ← 0551234567
const fixPhone = (p: string) => { const v = p.replace(/[\s-]/g, ""); return /^5\d{8}$/.test(v) ? "0" + v : v; };

export type ImportState = { error?: string; report?: ImportReport } | undefined;

export async function importClients(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const user = await requireSection("clients", "EDIT");
  const mode = formData.get("mode") === "commit" ? "commit" : "check";
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "يرجى اختيار ملف Excel" };
  if (file.size > 5 * 1024 * 1024) return { error: "حجم الملف يتجاوز 5 ميجابايت" };

  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(await file.arrayBuffer()); } catch { return { error: "الملف ليس ملف Excel (xlsx) صالحاً" }; }
  const ws = wb.worksheets[0];
  if (!ws) return { error: "الملف فارغ" };

  // نحدد الأعمدة من صف العناوين (العناوين الحالية أو عناوين القالب القديم)
  const colOf = new Map<ImportKey, number>();
  ws.getRow(1).eachCell((cell, col) => {
    const c = columnOfHeader(cellText(cell.value));
    if (c && !colOf.has(c.key)) colOf.set(c.key, col);
  });
  if (!colOf.has("name")) return { error: `لم يُعثر على عمود "اسم العميل" في الصف الأول. يرجى استخدام القالب الجاهز` };

  type Row = Record<ImportKey, string> & { row: number };
  const rows: Row[] = [];
  ws.eachRow((r, i) => {
    if (i === 1) return;
    const o = { row: i } as Row;
    for (const c of IMPORT_COLUMNS) o[c.key] = colOf.has(c.key) ? cellText(r.getCell(colOf.get(c.key)!).value) : "";
    if (IMPORT_COLUMNS.some((c) => o[c.key])) rows.push(o);
  });
  if (rows.length === 0) return { error: "لا توجد بيانات في الملف" };
  if (rows.length > MAX_ROWS) return { error: `يحتوي الملف على أكثر من ${MAX_ROWS} صف. يرجى تقسيمه إلى عدة ملفات` };

  const report: ImportReport = { mode, rows: rows.length, newClients: 0, existingClients: 0, newCompanies: 0, errors: [], notes: [] };
  const err = (row: number, msg: string) => report.errors.push({ row, msg });

  // بيانات موجودة قبل كده
  const ids = rows.map((r) => r.nationalId).filter(Boolean);
  const crs = rows.map((r) => r.crNumber).filter(Boolean);
  const phones = rows.map((r) => fixPhone(r.phone)).filter(Boolean);
  const [existingByIdList, existingByPhoneList, existingCrList, existingUnified, users, sourceClients] = await Promise.all([
    db.client.findMany({ where: { nationalId: { in: ids } }, select: { id: true, nationalId: true } }),
    db.client.findMany({ where: { phone: { in: phones } }, select: { id: true, name: true, phone: true } }),
    db.company.findMany({ where: { crNumber: { in: crs } }, select: { crNumber: true } }),
    db.company.findMany({ where: { unifiedNumber: { in: rows.map((r) => r.unifiedNumber).filter(Boolean) } }, select: { unifiedNumber: true } }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true, email: true } }),
    // «جاء عن طريق» اسم عميل مسجّل ← يُربط به كمحيل
    db.client.findMany({ where: { archivedAt: null, name: { in: [...new Set(rows.map((r) => r.source.trim()).filter((s) => s.length >= 3))] } }, select: { id: true, name: true } }),
  ]);
  const existingById = new Map(existingByIdList.map((c) => [c.nationalId!, c.id]));
  // عميل من غير رقم هوية: بنتعرف عليه بالاسم + الجوال
  const existingByNamePhone = new Map(existingByPhoneList.map((c) => [`${c.name.trim()}|${c.phone}`, c.id]));
  const existingCr = new Set(existingCrList.map((c) => c.crNumber));
  const existingUni = new Set(existingUnified.map((c) => c.unifiedNumber));
  const userByName = new Map<string, string>();
  for (const u of users) { userByName.set(nameKey(u.name), u.id); userByName.set(u.email.toLowerCase(), u.id); }
  const referrerByName = new Map(sourceClients.map((c) => [c.name.trim(), c.id]));

  type Plan = { key: string; existingId?: string; data: Record<string, unknown>; companies: Record<string, unknown>[] };
  const plans = new Map<string, Plan>();
  const seenCr = new Set<string>();
  const intOf = (v: string) => (v === "" ? null : Number(v));

  for (const r of rows) {
    const before = report.errors.length;
    if (r.name.length < 2) err(r.row, "اسم العميل مفقود");
    if (r.nationalId && !/^[12]\d{9}$/.test(r.nationalId)) err(r.row, "يجب أن يتكون رقم الهوية أو الإقامة من 10 أرقام ويبدأ بـ 1 أو 2");
    const phone = fixPhone(r.phone);
    if (phone && !/^(05\d{8}|\+?\d{9,15})$/.test(phone)) err(r.row, "رقم الجوال غير صحيح");
    if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) err(r.row, "البريد الإلكتروني غير صحيح");
    if (r.status && !STATUS[r.status]) err(r.row, `يجب أن تكون الحالة: نشط أو محتمل أو متوقف`);
    const managerId = r.manager ? userByName.get(nameKey(r.manager)) ?? userByName.get(r.manager.toLowerCase()) : user.id;
    if (r.manager && !managerId) err(r.row, `الموظف "${r.manager}" غير مسجّل في المنصة. يرجى اختياره من القائمة في القالب`);
    if (r.crNumber && !/^\d{10}$/.test(r.crNumber)) err(r.row, "يجب أن يتكون السجل التجاري من 10 أرقام");
    if (r.unifiedNumber && !/^7\d{9}$/.test(r.unifiedNumber)) err(r.row, "يجب أن يتكون الرقم الموحد من 10 أرقام ويبدأ بـ 7");
    if (r.vatNumber && !/^3\d{13}3$/.test(r.vatNumber)) err(r.row, "يجب أن يتكون الرقم الضريبي من 15 رقماً ويبدأ وينتهي بـ 3");
    const nationalAddress = r.nationalAddress.replace(/\s/g, "").toUpperCase();
    if (nationalAddress && !/^[A-Z]{4}\d{4}$/.test(nationalAddress)) err(r.row, "العنوان الوطني المختصر: 4 أحرف إنجليزية و4 أرقام (مثال: RRRD2929)");
    if (r.buildingNumber && !/^\d{4}$/.test(r.buildingNumber)) err(r.row, "رقم المبنى 4 أرقام");
    if (r.postalCode && !/^\d{5}$/.test(r.postalCode)) err(r.row, "الرمز البريدي 5 أرقام");
    for (const [k, label] of [["saudiCount", "عدد السعوديين"], ["nonSaudiCount", "عدد غير السعوديين"]] as const) {
      if (r[k] && !/^\d{1,6}$/.test(r[k])) err(r.row, `${label}: يرجى إدخال رقم صحيح`);
    }
    const expiry = r.crExpiry ? new Date(r.crExpiry) : null;
    if (expiry && isNaN(expiry.getTime())) err(r.row, "صيغة تاريخ انتهاء السجل غير صحيحة (الصيغة المطلوبة: 2027-03-15)");
    const companyKeys = ["crNumber", "unifiedNumber", "vatNumber", "crExpiry", "legalForm", "companyCity", "activity", "nationalAddress", "streetName", "buildingNumber", "district", "postalCode", "molFileNumber", "gosiNumber", "saudiCount", "nonSaudiCount"] as const;
    if (!r.companyName && companyKeys.some((k) => r[k])) err(r.row, "توجد بيانات شركة دون اسم الشركة");
    if (report.errors.length > before) continue;

    // نفس العميل: برقم الهوية، أو بالاسم + الجوال
    const key = r.nationalId ? `id:${r.nationalId}` : `np:${r.name}|${phone}`;
    let plan = plans.get(key);
    if (!plan) {
      const existingId = r.nationalId ? existingById.get(r.nationalId) : phone ? existingByNamePhone.get(`${r.name}|${phone}`) : undefined;
      const source = r.source.trim();
      const referredById = source ? referrerByName.get(source) : undefined;
      const tags = [...new Set(r.tags.split(/[,،]/).map((t) => t.trim().replace(/\s+/g, " ")).filter((t) => t.length >= 2 && t.length <= 40))].slice(0, 12);
      plan = {
        key, existingId, companies: [],
        data: {
          name: r.name, nationalId: r.nationalId || null, phone: phone || null, email: r.email || null,
          nationality: r.nationality || null, city: r.city || null, status: STATUS[r.status] ?? "ACTIVE", notes: r.notes || null,
          accountManagerId: managerId, source: referredById ? "توصية من عميل" : source || null, referredById: referredById ?? null, tags,
        },
      };
      plans.set(key, plan);
      if (existingId) { report.existingClients++; report.notes.push({ row: r.row, msg: `العميل "${r.name}" مسجّل مسبقاً — ستُضاف شركاته الجديدة فقط` }); }
      else report.newClients++;
      if (referredById && !existingId) report.notes.push({ row: r.row, msg: `سيُربط العميل "${r.name}" بالعميل المحيل "${source}"` });
    }

    if (r.companyName) {
      if (r.crNumber && (existingCr.has(r.crNumber) || seenCr.has(r.crNumber))) {
        report.notes.push({ row: r.row, msg: `السجل ${r.crNumber} مسجّل مسبقاً — سيتم تخطي هذه الشركة` });
      } else if (r.unifiedNumber && existingUni.has(r.unifiedNumber)) {
        report.notes.push({ row: r.row, msg: `الرقم الموحد ${r.unifiedNumber} مسجّل مسبقاً — سيتم تخطي هذه الشركة` });
      } else {
        if (r.crNumber) seenCr.add(r.crNumber);
        plan.companies.push({
          name: r.companyName, crNumber: r.crNumber || null, crExpiry: expiry,
          unifiedNumber: r.unifiedNumber || null, vatNumber: r.vatNumber || null,
          legalForm: r.legalForm || null, city: r.companyCity || null, activity: r.activity || null,
          nationalAddress: nationalAddress || null, streetName: r.streetName || null, buildingNumber: r.buildingNumber || null,
          district: r.district || null, postalCode: r.postalCode || null,
          molFileNumber: r.molFileNumber || null, gosiNumber: r.gosiNumber || null,
          saudiCount: intOf(r.saudiCount), nonSaudiCount: intOf(r.nonSaudiCount),
        });
        report.newCompanies++;
      }
    }
  }

  if (mode === "check" || report.errors.length > 0) return { report: { ...report, mode: "check" } };

  await db.$transaction(async (tx) => {
    for (const p of plans.values()) {
      if (p.existingId) {
        for (const co of p.companies) await tx.company.create({ data: { ...co, clientId: p.existingId } as never });
      } else {
        await tx.client.create({ data: { ...(p.data as object), onboardedAt: new Date(), companies: { create: p.companies } } as never }); // المستورد عميل قائم: لا يدخل قائمة الاستلام
      }
    }
  }, { timeout: 60000 });
  revalidatePath("/clients/directory");
  revalidatePath("/clients/companies");
  return { report };
}
