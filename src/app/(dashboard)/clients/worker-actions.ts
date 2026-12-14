"use server";

// عمالة الشركات: إضافة وتعديل وحذف واستيراد من Excel
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { ExcelJS, cellText } from "@/lib/excel";
import { type FormState, firstError } from "@/lib/forms";
import { parseAnyDate } from "@/lib/hijri";
import { optDate, text } from "@/lib/pr-form";
import { validIqama } from "@/lib/workers";

const STATUSES = ["ACTIVE", "VACATION", "ABSCONDED", "TRANSFERRED", "EXITED"] as const;
const digits = (v: unknown) => String(v ?? "").replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/\s/g, "");

const schema = z.object({
  companyId: z.string().min(1),
  name: z.string({ message: "يرجى كتابة اسم العامل" }).trim().min(2, "يرجى كتابة اسم العامل").max(150),
  iqamaNumber: z.string().optional().transform((v, ctx) => {
    const s = digits(v);
    if (!s) return null;
    if (!validIqama(s)) { ctx.addIssue({ code: "custom", message: "رقم الإقامة 10 أرقام ويبدأ بـ 2" }); return z.NEVER; }
    return s;
  }),
  nationality: text(60), occupation: text(100), phone: text(30), passportNumber: text(30), notes: text(1000),
  iqamaExpiry: optDate, workPermitExpiry: optDate, insuranceExpiry: optDate, passportExpiry: optDate,
  status: z.enum(STATUSES).default("ACTIVE"),
});

const back = (companyId: string) => {
  revalidatePath(`/clients/companies/${companyId}`);
  revalidatePath("/clients/workers");
  revalidatePath("/clients/alerts");
};

export async function saveWorker(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("clients", "EDIT");
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const id = String(fd.get("id") ?? "");
  if (p.data.iqamaNumber) {
    const dup = await db.companyWorker.findFirst({ where: { companyId: p.data.companyId, iqamaNumber: p.data.iqamaNumber, NOT: id ? { id } : undefined }, select: { name: true } });
    if (dup) return { error: `رقم الإقامة مسجّل لـ ${dup.name} في هذه الشركة` };
  }
  if (id) {
    const w = await db.companyWorker.findUnique({ where: { id } });
    if (!w || w.companyId !== p.data.companyId) return { error: "العامل غير موجود" };
    await db.companyWorker.update({ where: { id }, data: p.data });
  } else {
    await db.companyWorker.create({ data: { ...p.data, createdById: user.id } });
  }
  back(p.data.companyId);
  return { success: id ? "تم حفظ بيانات العامل" : "تمت إضافة العامل" };
}

export async function deleteWorker(fd: FormData) {
  await requireSection("clients", "MANAGE");
  const w = await db.companyWorker.findUnique({ where: { id: String(fd.get("id")) } });
  if (!w) return;
  await db.companyWorker.delete({ where: { id: w.id } });
  back(w.companyId);
}

// ===== الاستيراد من Excel (تصدير قوى أو القالب الجاهز) =====
// الأعمدة تُعرف بالعنوان؛ نقبل أكثر من صيغة لنفس العمود
const HEADERS: [key: string, names: string[]][] = [
  ["name", ["الاسم", "اسم العامل", "اسم الموظف", "الاسم بالعربي"]],
  ["iqamaNumber", ["رقم الإقامة", "رقم الاقامة", "رقم الهوية", "الإقامة"]],
  ["nationality", ["الجنسية"]],
  ["occupation", ["المهنة"]],
  ["phone", ["الجوال", "رقم الجوال"]],
  ["passportNumber", ["رقم الجواز"]],
  ["iqamaExpiry", ["انتهاء الإقامة", "تاريخ انتهاء الإقامة", "تاريخ انتهاء الاقامة"]],
  ["workPermitExpiry", ["انتهاء رخصة العمل", "تاريخ انتهاء رخصة العمل"]],
  ["insuranceExpiry", ["انتهاء التأمين الطبي", "تاريخ انتهاء التأمين"]],
  ["passportExpiry", ["انتهاء الجواز", "تاريخ انتهاء الجواز"]],
];
const DATE_KEYS = ["iqamaExpiry", "workPermitExpiry", "insuranceExpiry", "passportExpiry"];

export type WorkerImport = { error?: string; success?: string; notes?: { row: number; msg: string }[] } | undefined;

export async function importWorkers(_prev: WorkerImport, fd: FormData): Promise<WorkerImport> {
  const user = await requireSection("clients", "EDIT");
  const companyId = String(fd.get("companyId") ?? "");
  const company = await db.company.findUnique({ where: { id: companyId }, select: { id: true } });
  if (!company) return { error: "الشركة غير موجودة" };
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "يرجى اختيار ملف Excel" };
  if (file.size > 5 * 1024 * 1024) return { error: "حجم الملف يتجاوز 5 ميجابايت" };
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(await file.arrayBuffer()); } catch { return { error: "الملف ليس ملف Excel (xlsx) صالحاً" }; }
  const ws = wb.worksheets[0];
  if (!ws) return { error: "الملف فارغ" };

  const norm = (s: string) => s.replace(/[*:\s]+/g, " ").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").trim();
  const col = new Map<string, number>();
  ws.getRow(1).eachCell((cell, i) => {
    const h = norm(cellText(cell.value));
    const hit = HEADERS.find(([, names]) => names.some((n) => norm(n) === h));
    if (hit && !col.has(hit[0])) col.set(hit[0], i);
  });
  if (!col.has("name")) return { error: "لم يُعثر على عمود «الاسم» في الصف الأول. استخدم القالب الجاهز" };

  // متسامح: الخانة غير الصحيحة تُترك فارغة أو تُحفظ كما هي مع ملاحظة، ولا يُرفض الملف
  const notes: { row: number; msg: string }[] = [];
  const rows: { row: number; data: Record<string, unknown> }[] = [];
  ws.eachRow((r, i) => {
    if (i === 1) return;
    const get = (k: string) => (col.has(k) ? cellText(r.getCell(col.get(k)!).value) : "");
    const name = get("name");
    if (!name && !get("iqamaNumber")) return;
    const iq = digits(get("iqamaNumber"));
    const data: Record<string, unknown> = { name: name.length >= 2 ? name : `عامل ${iq}` };
    if (name.length < 2) notes.push({ row: i, msg: `الاسم مفقود — سُجّل «عامل ${iq}»، عدّله لاحقاً` });
    if (iq && !validIqama(iq)) notes.push({ row: i, msg: `رقم الإقامة "${get("iqamaNumber")}" لا يطابق الصيغة المعتادة (10 أرقام تبدأ بـ 2) — حُفظ كما هو، راجعه` });
    data.iqamaNumber = iq || null;
    for (const k of ["nationality", "occupation", "phone", "passportNumber"]) data[k] = get(k).slice(0, 100) || null;
    for (const k of DATE_KEYS) {
      const v = parseAnyDate(get(k));
      if (v === "invalid") notes.push({ row: i, msg: `تاريخ غير مفهوم في «${HEADERS.find(([x]) => x === k)![1][0]}»: ${get(k)} — تُرك فارغاً` });
      else data[k] = v;
    }
    data._row = i;
    if (name.length < 2) data._noName = true;
    rows.push({ row: i, data });
  });
  if (!rows.length) return { error: "لا توجد بيانات في الملف" };
  if (rows.length > 1000) return { error: "الحد الأقصى 1000 عامل في الملف الواحد" };

  // نفس رقم الإقامة: نحدّث التواريخ والبيانات (لتحديث السجل شهرياً من تصدير قوى)
  const existing = new Map((await db.companyWorker.findMany({ where: { companyId, iqamaNumber: { in: rows.map((r) => r.data.iqamaNumber as string).filter(Boolean) } }, select: { id: true, iqamaNumber: true } })).map((w) => [w.iqamaNumber!, w.id]));
  let added = 0, updated = 0;
  const seen = new Set<string>();
  for (const { data: withRow } of rows) {
    const data = { ...withRow };
    const noName = data._noName === true;
    delete data._row; delete data._noName;
    const iq = data.iqamaNumber as string | null;
    if (iq && seen.has(iq)) { notes.push({ row: Number(withRow._row), msg: `رقم الإقامة ${iq} مكرر في الملف — اعتُمد أول صف` }); continue; }
    if (iq) seen.add(iq);
    // العامل المسجّل لا يُستبدل اسمه بالاسم المؤقت
    const clean = Object.fromEntries(Object.entries(data).filter(([k, v]) => v !== null && v !== "" && !(noName && k === "name")));
    try {
      if (iq && existing.has(iq)) { await db.companyWorker.update({ where: { id: existing.get(iq)! }, data: clean }); updated++; }
      else { await db.companyWorker.create({ data: { ...(data as { name: string }), companyId, createdById: user.id } }); added++; }
    } catch { notes.push({ row: Number(withRow._row), msg: "تعذّر حفظ هذا الصف — أضف العامل يدوياً" }); }
  }
  back(companyId);
  const n = (k: number, one: string, two: string, few: string, many: string) => (k === 1 ? one : k === 2 ? two : k <= 10 ? `${k} ${few}` : `${k} ${many}`);
  return { success: `تم الاستيراد: ${added ? n(added, "عامل جديد", "عاملان جديدان", "عمال جدد", "عاملاً جديداً") : "لا عمال جدد"}${updated ? ` وتحديث بيانات ${n(updated, "عامل", "عاملين", "عمال", "عاملاً")}` : ""}`, notes: notes.sort((a, b) => a.row - b.row).slice(0, 200) };
}
