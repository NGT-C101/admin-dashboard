"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireSection, requireUser } from "@/lib/auth";
import { SECTION, attApprovers, canDecideAtt } from "@/lib/attendance-requests";
import { MISSION_LABELS, quickLeaveDay } from "@/lib/attendance";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { type FormState, firstError, optionalText } from "@/lib/forms";
import { countText } from "@/lib/hr";
import { notify } from "@/lib/notifications";
import { getScheduleSettings, saveScheduleSettings } from "@/lib/schedule";
import { annualBalance, leaveApprovers } from "@/lib/leave";
import { dateKey, hmToMinutes, minutesText, parseDateKey, riyadhDateTime, riyadhHM, riyadhToday } from "@/lib/time";
import { parsePunchFile } from "@/lib/punch-import";

function revalidateAll() {
  for (const p of ["/me", "/", "/attendance/today", "/attendance/mine", "/attendance/requests", "/attendance/calendar", "/attendance/report", "/attendance/settings"]) {
    revalidatePath(p);
  }
}
const dayStr = (msg: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg).transform(parseDateKey);
const hmOpt = z.string().regex(/^\d{2}:\d{2}$/, "وقت غير صحيح").or(z.literal("")).optional().transform((v) => v || null);

async function myActiveEmployee() {
  const user = await requireUser();
  if (!user.employeeId) return null;
  const e = await db.employee.findUnique({ where: { id: user.employeeId } });
  return e && e.status !== "TERMINATED" ? e : null;
}

// ===== تسجيل الحضور والانصراف (الوقت من السيرفر، لا من جهاز الموظف) =====
export async function checkIn() {
  const e = await myActiveEmployee();
  if (!e) return;
  const date = riyadhToday();
  const existing = await db.attendance.findUnique({ where: { employeeId_date: { employeeId: e.id, date } } });
  if (existing?.checkIn) return;
  await db.attendance.upsert({
    where: { employeeId_date: { employeeId: e.id, date } },
    update: { checkIn: new Date() }, create: { employeeId: e.id, date, checkIn: new Date() },
  });
  revalidateAll();
}

export async function checkOut() {
  const e = await myActiveEmployee();
  if (!e) return;
  const date = riyadhToday();
  const r = await db.attendance.findUnique({ where: { employeeId_date: { employeeId: e.id, date } } });
  if (!r?.checkIn) return;
  await db.attendance.update({ where: { id: r.id }, data: { checkOut: new Date() } });
  revalidateAll();
}

// ===== تعديل يدوي من مسؤول الحضور (يُسجَّل من عدّل) =====
const manualSchema = z.object({
  employeeId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "يرجى تحديد التاريخ"),
  checkIn: hmOpt,
  checkOut: hmOpt,
  note: optionalText,
}).refine((d) => !d.checkOut || d.checkIn, { message: "يرجى إدخال وقت الحضور" })
  .refine((d) => !d.checkOut || !d.checkIn || hmToMinutes(d.checkOut) > hmToMinutes(d.checkIn), { message: "يجب أن يكون الانصراف بعد الحضور" });

export async function saveAttendance(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireSection(SECTION, "EDIT");
  const p = manualSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: firstError(p.error) };
  const date = parseDateKey(p.data.date);
  if (date > riyadhToday()) return { error: "لا يمكن تسجيل حضور ليوم لم يأتِ بعد" };
  const where = { employeeId_date: { employeeId: p.data.employeeId, date } };
  if (!p.data.checkIn) {
    await db.attendance.deleteMany({ where: { employeeId: p.data.employeeId, date } });
  } else {
    const data = {
      checkIn: riyadhDateTime(date, p.data.checkIn), checkOut: p.data.checkOut ? riyadhDateTime(date, p.data.checkOut) : null,
      note: p.data.note, source: "MANUAL", editedById: user.id,
    };
    await db.attendance.upsert({ where, update: data, create: { employeeId: p.data.employeeId, date, ...data } });
  }
  revalidateAll();
  return { success: "تم الحفظ" };
}

// ===== الإعدادات: الدوام، رمضان، العطلات، أرقام البصمة =====
const hm = z.string().regex(/^\d{2}:\d{2}$/, "وقت غير صحيح");
const scheduleSchema = z.object({
  start: hm, end: hm, grace: z.coerce.number().int().min(0).max(120),
  earlyGrace: z.coerce.number().int().min(0).max(120),
  overtimeMinMinutes: z.coerce.number().int().min(0).max(600),
  ramadanStart: hm, ramadanEnd: hm,
}).refine((d) => hmToMinutes(d.end) > hmToMinutes(d.start), { message: "يجب أن تكون نهاية الدوام بعد بدايته" })
  .refine((d) => hmToMinutes(d.ramadanEnd) > hmToMinutes(d.ramadanStart), { message: "يجب أن تكون نهاية دوام رمضان بعد بدايته" });

export async function updateSchedule(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSection(SECTION, "MANAGE");
  const p = scheduleSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: firstError(p.error) };
  const cur = await getScheduleSettings();
  const { ramadanStart, ramadanEnd, ...rest } = p.data;
  await saveScheduleSettings({ ...cur, ...rest, ramadan: { ...cur.ramadan, start: ramadanStart, end: ramadanEnd } });
  revalidateAll();
  return { success: "تم حفظ مواعيد الدوام" };
}

const periodSchema = z.object({ from: dayStr("يرجى تحديد بداية رمضان"), to: dayStr("يرجى تحديد نهاية رمضان") })
  .refine((d) => d.to >= d.from, { message: "يجب ألا تسبق النهاية البداية" });

export async function addRamadanPeriod(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSection(SECTION, "MANAGE");
  const p = periodSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: firstError(p.error) };
  const cur = await getScheduleSettings();
  const from = dateKey(p.data.from), to = dateKey(p.data.to);
  if (cur.ramadan.periods.some((x) => x.from <= to && from <= x.to)) return { error: "تتداخل هذه الفترة مع فترة رمضان مسجّلة" };
  const periods = [...cur.ramadan.periods, { from, to }].sort((a, b) => a.from.localeCompare(b.from));
  await saveScheduleSettings({ ...cur, ramadan: { ...cur.ramadan, periods } });
  revalidateAll();
  return { success: "تمت إضافة فترة رمضان" };
}

export async function deleteRamadanPeriod(formData: FormData) {
  await requireSection(SECTION, "MANAGE");
  const cur = await getScheduleSettings();
  const from = String(formData.get("from"));
  await saveScheduleSettings({ ...cur, ramadan: { ...cur.ramadan, periods: cur.ramadan.periods.filter((x) => x.from !== from) } });
  revalidateAll();
}

const holidaySchema = z.object({
  name: z.string().trim().min(2, "يرجى إدخال اسم العطلة"),
  startDate: dayStr("يرجى تحديد البداية"),
  endDate: dayStr("يرجى تحديد النهاية"),
}).refine((d) => d.endDate >= d.startDate, { message: "يجب ألا تسبق النهاية البداية" });

export async function addHoliday(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSection(SECTION, "MANAGE");
  const p = holidaySchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: firstError(p.error) };
  await db.holiday.create({ data: p.data });
  revalidateAll();
  return { success: "تمت إضافة العطلة" };
}

export async function deleteHoliday(formData: FormData) {
  await requireSection(SECTION, "MANAGE");
  await db.holiday.deleteMany({ where: { id: String(formData.get("id")) } });
  revalidateAll();
}

// ربط الموظفين بأرقامهم في جهاز البصمة
export async function saveAttendanceCodes(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSection(SECTION, "MANAGE");
  const entries = [...formData.entries()].filter(([k]) => k.startsWith("code_")).map(([k, v]) => [k.slice(5), String(v).trim()] as const);
  const seen = new Map<string, string>();
  for (const [id, code] of entries) {
    if (!code) continue;
    if (!/^[A-Za-z0-9-]{1,20}$/.test(code)) return { error: `رقم البصمة «${code}» غير صحيح (أرقام وحروف إنجليزية فقط)` };
    if (seen.has(code)) return { error: `رقم البصمة ${code} مكرر لأكثر من موظف` };
    seen.set(code, id);
  }
  await db.$transaction([
    db.employee.updateMany({ where: { id: { in: entries.map(([id]) => id) } }, data: { attendanceCode: null } }),
    ...entries.filter(([, c]) => c).map(([id, code]) => db.employee.update({ where: { id }, data: { attendanceCode: code } })),
  ]);
  revalidatePath("/attendance/settings");
  return { success: "تم حفظ أرقام البصمة" };
}

// ===== الطلبات: تصحيح بصمة، مأمورية/عمل عن بُعد، عمل إضافي =====
async function requestEmployee(fd: FormData) {
  const user = await requireUser();
  const onBehalf = String(fd.get("employeeId") ?? "");
  if (onBehalf && onBehalf !== user.employeeId && !can(user, SECTION, "EDIT")) return { user, error: "ليست لديك صلاحية تقديم طلب نيابةً عن موظف" };
  const id = onBehalf || user.employeeId;
  if (!id) return { user, error: "لا يوجد ملف موظف مرتبط بحسابك" };
  const e = await db.employee.findUnique({ where: { id }, select: { id: true, fullName: true, status: true } });
  if (!e || e.status === "TERMINATED") return { user, error: "الموظف غير موجود أو انتهت خدمته" };
  return { user, e };
}

const correctionSchema = z.object({
  date: dayStr("يرجى تحديد اليوم"),
  checkIn: hmOpt, checkOut: hmOpt,
  reason: z.string().trim().min(3, "يرجى توضيح السبب").max(500),
}).refine((d) => d.checkIn || d.checkOut, { message: "يرجى إدخال وقت الحضور أو الانصراف المطلوب" })
  .refine((d) => !d.checkIn || !d.checkOut || hmToMinutes(d.checkOut) > hmToMinutes(d.checkIn), { message: "يجب أن يكون الانصراف بعد الحضور" });

export async function submitCorrection(_prev: FormState, fd: FormData): Promise<FormState> {
  const r = await requestEmployee(fd);
  if (r.error || !r.e) return { error: r.error };
  const p = correctionSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const { date, checkIn: ci, checkOut: co, reason } = p.data;
  if (date > riyadhToday()) return { error: "لا يمكن طلب تصحيح ليوم لم يأتِ بعد" };
  if (await db.attendanceCorrection.findFirst({ where: { employeeId: r.e.id, date, status: "PENDING" } })) return { error: "يوجد طلب تصحيح لهذا اليوم بانتظار القرار" };
  await db.attendanceCorrection.create({
    data: {
      employeeId: r.e.id, date, reason, createdById: r.user.id,
      checkIn: ci ? riyadhDateTime(date, ci) : null, checkOut: co ? riyadhDateTime(date, co) : null,
    },
  });
  await notify({
    to: await attApprovers(r.e.id), actorId: r.user.id, kind: "ATTENDANCE", href: "/attendance/requests",
    title: `طلب تصحيح بصمة من ${r.e.fullName} بانتظار قرارك`,
    body: `${formatDate(date)}${ci ? ` · حضور ${ci}` : ""}${co ? ` · انصراف ${co}` : ""} — ${reason}`,
  });
  revalidateAll();
  return { success: "تم إرسال طلب التصحيح" };
}

const missionSchema = z.object({
  kind: z.enum(["MISSION", "REMOTE"]),
  startDate: dayStr("يرجى تحديد تاريخ البداية"),
  endDate: dayStr("يرجى تحديد تاريخ النهاية"),
  startTime: hmOpt, endTime: hmOpt,
  place: optionalText,
  purpose: z.string().trim().min(3, "يرجى توضيح الغرض").max(500),
}).refine((d) => d.endDate >= d.startDate, { message: "يجب ألا يسبق تاريخ النهاية تاريخ البداية" })
  .refine((d) => !(d.startTime || d.endTime) || d.startDate.getTime() === d.endDate.getTime(), { message: "تحديد الوقت متاح لمأمورية يوم واحد فقط" })
  .refine((d) => !d.startTime || !d.endTime || hmToMinutes(d.endTime) > hmToMinutes(d.startTime), { message: "يجب أن يكون وقت النهاية بعد البداية" })
  .refine((d) => (d.endDate.getTime() - d.startDate.getTime()) / 86400000 <= 60, { message: "المدة القصوى 60 يوماً للطلب الواحد" });

export async function submitMission(_prev: FormState, fd: FormData): Promise<FormState> {
  const r = await requestEmployee(fd);
  if (r.error || !r.e) return { error: r.error };
  const p = missionSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const d = p.data;
  const overlap = await db.attendanceMission.findFirst({
    where: { employeeId: r.e.id, status: { in: ["PENDING", "APPROVED"] }, startDate: { lte: d.endDate }, endDate: { gte: d.startDate } },
  });
  if (overlap) return { error: "يوجد طلب مأمورية أو عمل عن بُعد آخر في الفترة نفسها" };
  await db.attendanceMission.create({ data: { ...d, employeeId: r.e.id, createdById: r.user.id } });
  const range = d.startDate.getTime() === d.endDate.getTime() ? formatDate(d.startDate) : `${formatDate(d.startDate)} – ${formatDate(d.endDate)}`;
  await notify({
    to: await attApprovers(r.e.id), actorId: r.user.id, kind: "ATTENDANCE", href: "/attendance/requests?tab=missions",
    title: `طلب ${MISSION_LABELS[d.kind]} من ${r.e.fullName} بانتظار قرارك`, body: `${range}${d.place ? ` · ${d.place}` : ""} — ${d.purpose}`,
  });
  revalidateAll();
  return { success: "تم إرسال الطلب" };
}

const overtimeSchema = z.object({
  date: dayStr("يرجى تحديد اليوم"),
  hours: z.coerce.number().int().min(0).max(16),
  mins: z.coerce.number().int().min(0).max(59),
  reason: z.string().trim().min(3, "يرجى توضيح سبب العمل الإضافي").max(500),
}).refine((d) => d.hours * 60 + d.mins >= 15, { message: "أقل مدة للعمل الإضافي 15 دقيقة" });

export async function submitOvertime(_prev: FormState, fd: FormData): Promise<FormState> {
  const r = await requestEmployee(fd);
  if (r.error || !r.e) return { error: r.error };
  const p = overtimeSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const minutes = p.data.hours * 60 + p.data.mins;
  if (p.data.date > riyadhToday()) return { error: "يُطلب العمل الإضافي بعد أدائه" };
  await db.overtimeRequest.create({ data: { employeeId: r.e.id, date: p.data.date, minutes, reason: p.data.reason, createdById: r.user.id } });
  await notify({
    to: await attApprovers(r.e.id), actorId: r.user.id, kind: "ATTENDANCE", href: "/attendance/requests?tab=overtime",
    title: `طلب عمل إضافي من ${r.e.fullName} بانتظار قرارك`, body: `${formatDate(p.data.date)} · ${minutesText(minutes)} — ${p.data.reason}`,
  });
  revalidateAll();
  return { success: "تم إرسال طلب العمل الإضافي" };
}

type Kind = "correction" | "mission" | "overtime";
const KIND_TITLE: Record<Kind, string> = { correction: "تصحيح البصمة", mission: "المأمورية", overtime: "العمل الإضافي" };
const kindOf = (v: unknown): Kind | null => (v === "correction" || v === "mission" || v === "overtime" ? v : null);
const EMP = { employee: { select: { id: true, fullName: true, userId: true, manager: { select: { userId: true } } } } } as const;

// إلغاء الموظف لطلبه قبل القرار
export async function cancelAttRequest(fd: FormData) {
  const user = await requireUser();
  const kind = kindOf(fd.get("kind"));
  const id = String(fd.get("id"));
  const mine = { id, status: "PENDING" as const, OR: [{ createdById: user.id }, ...(user.employeeId ? [{ employeeId: user.employeeId }] : [])] };
  const data = { status: "CANCELLED" as const };
  if (kind === "correction") await db.attendanceCorrection.updateMany({ where: mine, data });
  else if (kind === "mission") await db.attendanceMission.updateMany({ where: mine, data });
  else if (kind === "overtime") await db.overtimeRequest.updateMany({ where: mine, data });
  revalidateAll();
}

// قرار المدير المباشر أو مسؤول الحضور
export async function decideAttRequest(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const kind = kindOf(fd.get("kind"));
  const id = String(fd.get("id"));
  if (!kind) return { error: "طلب غير صحيح" };
  const approve = fd.get("decision") === "APPROVED";
  const decisionNote = String(fd.get("note") ?? "").trim() || null;
  if (!approve && !decisionNote) return { error: "يرجى كتابة سبب الرفض" };
  const decided = { status: approve ? "APPROVED" as const : "REJECTED" as const, decidedById: user.id, decidedAt: new Date(), decisionNote };
  const denied = { error: "ليست لديك صلاحية البت في هذا الطلب" };
  const gone = { error: "الطلب غير متاح للقرار" };
  let detail: string;
  let who: { userId: string | null; createdById: string };

  if (kind === "correction") {
    const c = await db.attendanceCorrection.findUnique({ where: { id }, include: EMP });
    if (!c || c.status !== "PENDING") return gone;
    if (!canDecideAtt(user, c.employee)) return denied;
    if (approve) {
      const ex = await db.attendance.findUnique({ where: { employeeId_date: { employeeId: c.employeeId, date: c.date } } });
      const checkIn = c.checkIn ?? ex?.checkIn ?? null;
      const checkOut = c.checkOut ?? ex?.checkOut ?? null;
      if (!checkIn) return { error: "لا يوجد وقت حضور لهذا اليوم؛ يجب أن يتضمن الطلب وقت الحضور" };
      if (checkOut && checkOut <= checkIn) return { error: "وقت الانصراف بعد التصحيح يسبق وقت الحضور" };
      const data = { checkIn, checkOut, source: "CORRECTION", editedById: user.id, note: `طلب تصحيح رقم ${c.number}` };
      await db.$transaction([
        db.attendanceCorrection.update({ where: { id }, data: decided }),
        db.attendance.upsert({
          where: { employeeId_date: { employeeId: c.employeeId, date: c.date } }, update: data, create: { employeeId: c.employeeId, date: c.date, ...data },
        }),
      ]);
    } else await db.attendanceCorrection.update({ where: { id }, data: decided });
    detail = formatDate(c.date);
    who = { userId: c.employee.userId, createdById: c.createdById };
  } else if (kind === "mission") {
    const m = await db.attendanceMission.findUnique({ where: { id }, include: EMP });
    if (!m || m.status !== "PENDING") return gone;
    if (!canDecideAtt(user, m.employee)) return denied;
    await db.attendanceMission.update({ where: { id }, data: decided });
    detail = formatDate(m.startDate);
    who = { userId: m.employee.userId, createdById: m.createdById };
  } else {
    const o = await db.overtimeRequest.findUnique({ where: { id }, include: EMP });
    if (!o || o.status !== "PENDING") return gone;
    if (!canDecideAtt(user, o.employee)) return denied;
    let approvedMinutes: number | null = null;
    if (approve) {
      const h = String(fd.get("hours") ?? ""), mm = String(fd.get("mins") ?? "");
      approvedMinutes = h !== "" || mm !== "" ? Number(h || 0) * 60 + Number(mm || 0) : o.minutes;
      if (!Number.isInteger(approvedMinutes) || approvedMinutes < 1 || approvedMinutes > o.minutes) {
        return { error: `المدة المعتمدة يجب أن تكون بين دقيقة و${minutesText(o.minutes)}` };
      }
    }
    await db.overtimeRequest.update({ where: { id }, data: { ...decided, approvedMinutes } });
    detail = `${formatDate(o.date)}${approvedMinutes ? ` · ${minutesText(approvedMinutes)}` : ""}`;
    who = { userId: o.employee.userId, createdById: o.createdById };
  }

  await notify({
    to: [who.userId, who.createdById], actorId: user.id, kind: "ATTENDANCE", href: "/attendance/mine",
    title: `${approve ? "اعتُمد" : "رُفض"} طلب ${KIND_TITLE[kind]} (${detail})`, body: decisionNote,
  });
  revalidateAll();
  return { success: approve ? "تم اعتماد الطلب" : "تم رفض الطلب" };
}

// ===== استيراد ملف جهاز البصمة =====
export async function importPunches(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection(SECTION, "EDIT");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "يرجى اختيار ملف البصمة" };
  if (file.size > 10 * 1024 * 1024) return { error: "حجم الملف يتجاوز 10 ميجابايت" };
  const dryRun = fd.get("dryRun") === "on";
  const parsed = await parsePunchFile(Buffer.from(await file.arrayBuffer()), file.name);
  if ("error" in parsed) return { error: parsed.error };

  const emps = await db.employee.findMany({ where: { attendanceCode: { not: null } }, select: { id: true, attendanceCode: true, hireDate: true } });
  const byCode = new Map(emps.map((e) => [e.attendanceCode!, e]));
  const unmatched = new Set<string>();
  const today = riyadhToday();
  let updated = 0, skippedManual = 0;
  const writes: (() => Promise<unknown>)[] = [];
  for (const day of parsed.days) {
    const e = byCode.get(day.code);
    if (!e) { unmatched.add(day.code); continue; }
    if (day.date > today) continue;
    const ex = await db.attendance.findUnique({ where: { employeeId_date: { employeeId: e.id, date: day.date } } });
    // التعديل اليدوي والتصحيح المعتمد لهما الأولوية على الجهاز
    if (ex && (ex.source === "MANUAL" || ex.source === "CORRECTION")) { skippedManual++; continue; }
    const checkIn = ex?.checkIn && ex.checkIn < day.first ? ex.checkIn : day.first;
    const lastOut = day.last && day.last.getTime() - day.first.getTime() >= 60000 ? day.last : null;
    const checkOut = [ex?.checkOut, lastOut].filter((x): x is Date => !!x).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
    if (ex && ex.checkIn?.getTime() === checkIn.getTime() && (ex.checkOut?.getTime() ?? 0) === (checkOut?.getTime() ?? 0)) continue;
    updated++;
    writes.push(() => db.attendance.upsert({
      where: { employeeId_date: { employeeId: e.id, date: day.date } },
      update: { checkIn, checkOut, source: "DEVICE" },
      create: { employeeId: e.id, date: day.date, checkIn, checkOut, source: "DEVICE" },
    }));
  }
  const lines = [
    `${dryRun ? "معاينة فقط (لم يُحفظ شيء)" : "تم الاستيراد"}: ${countText(parsed.punches, ["بصمة واحدة", "بصمتان", "بصمات", "بصمة"])} لـ${countText(parsed.days.length, ["يوم واحد", "يومين", "أيام", "يوماً"])} حضور.`,
    `${dryRun ? "سيُحدَّث" : "حُدِّث"} في السجل: ${countText(updated, ["يوم واحد", "يومان", "أيام", "يوماً"])}.`,
    ...(skippedManual ? [`لم يُغيَّر ${countText(skippedManual, ["يوم واحد", "يومان", "أيام", "يوماً"])} لأنها معدّلة يدوياً أو بتصحيح معتمد.`] : []),
    ...(unmatched.size ? [`أرقام بصمة غير مربوطة بموظفين: ${[...unmatched].slice(0, 30).join("، ")} — اربطها من «المواعيد والإعدادات».`] : []),
  ];
  if (!dryRun) {
    for (const w of writes) await w();
    await db.attendanceImport.create({
      data: { fileName: file.name.slice(0, 200), punches: parsed.punches, days: updated, unmatched: unmatched.size ? [...unmatched].join(",") : null, createdById: user.id },
    });
    revalidateAll();
    revalidatePath("/attendance/import");
  }
  return { success: lines.join("\n") };
}

// ===== أزرار الضغطة الواحدة في بطاقة الحضور =====
async function quickEmployee() {
  const user = await requireUser();
  if (!user.employeeId) return { user, error: "لا يوجد ملف موظف مرتبط بحسابك" };
  const e = await db.employee.findUnique({ where: { id: user.employeeId } });
  if (!e || e.status === "TERMINATED") return { user, error: "انتهت خدمة الموظف" };
  return { user, e };
}
const nowHM = () => riyadhHM(new Date());

// خروج بإذن: يبدأ استئذاناً من الآن (يُكمَل عند العودة)
export async function startPermission(_prev: FormState): Promise<FormState> {
  const r = await quickEmployee();
  if (!r.e) return { error: r.error };
  const date = riyadhToday();
  const att = await db.attendance.findUnique({ where: { employeeId_date: { employeeId: r.e.id, date } } });
  if (!att?.checkIn) return { error: "يرجى تسجيل الحضور أولاً" };
  if (att.checkOut) return { error: "تم تسجيل الانصراف اليوم" };
  if (await db.leaveRequest.findFirst({ where: { employeeId: r.e.id, kind: "PERMISSION", startDate: date, endTime: null, status: "PENDING" } })) {
    return { error: "أنت في إذن بالفعل" };
  }
  await db.leaveRequest.create({
    data: { employeeId: r.e.id, kind: "PERMISSION", startDate: date, endDate: date, startTime: nowHM(), reason: "إذن مؤقت من بطاقة الحضور", createdById: r.user.id },
  });
  revalidateAll();
  revalidatePath("/employees/leaves");
  return { success: `بدأ الإذن الساعة ${nowHM()} — اضغط «عودة من الإذن» عند رجوعك` };
}

// عودة من الإذن: يُحسب المدة ويُرسل للمدير للاعتماد
export async function endPermission(_prev: FormState): Promise<FormState> {
  const r = await quickEmployee();
  if (!r.e) return { error: r.error };
  const date = riyadhToday();
  const open = await db.leaveRequest.findFirst({ where: { employeeId: r.e.id, kind: "PERMISSION", startDate: date, endTime: null, status: "PENDING" } });
  if (!open?.startTime) return { error: "لا يوجد إذن مفتوح" };
  const end = nowHM();
  const minutes = Math.max(1, hmToMinutes(end) - hmToMinutes(open.startTime));
  await db.leaveRequest.update({ where: { id: open.id }, data: { endTime: end, minutes } });
  await notify({
    to: await leaveApprovers(r.e), actorId: r.user.id, kind: "LEAVE", href: "/employees/leaves",
    title: `طلب استئذان من ${r.e.fullName} بانتظار قرارك`, body: `${formatDate(date)} من ${open.startTime} إلى ${end} (${minutesText(minutes)})`,
  });
  revalidateAll();
  revalidatePath("/employees/leaves");
  return { success: `تم تسجيل العودة: إذن ${minutesText(minutes)}، وأُرسل للاعتماد` };
}

// طلب إجازة سنوية ليوم واحد بضغطة واحدة
export async function quickLeave(_prev: FormState): Promise<FormState> {
  const r = await quickEmployee();
  if (!r.e) return { error: r.error };
  const day = await quickLeaveDay(r.e.id);
  if (!day) return { error: "تعذر تحديد يوم العمل التالي" };
  const overlap = await db.leaveRequest.findFirst({
    where: { employeeId: r.e.id, kind: "LEAVE", status: { in: ["PENDING", "APPROVED"] }, startDate: { lte: day }, endDate: { gte: day } },
  });
  if (overlap) return { error: `لديك طلب إجازة يشمل ${formatDate(day)} بالفعل` };
  const b = await annualBalance(r.e);
  if (b.remaining - b.pending < 1) return { error: "لا يكفي رصيد الإجازة السنوية" };
  await db.leaveRequest.create({
    data: { employeeId: r.e.id, kind: "LEAVE", type: "ANNUAL", startDate: day, endDate: day, days: 1, reason: "طلب سريع من بطاقة الحضور", createdById: r.user.id },
  });
  await notify({
    to: await leaveApprovers(r.e), actorId: r.user.id, kind: "LEAVE", href: "/employees/leaves",
    title: `طلب إجازة سنوية من ${r.e.fullName} بانتظار قرارك`, body: `يوم واحد: ${formatDate(day)}`,
  });
  revalidateAll();
  revalidatePath("/employees/leaves");
  return { success: `أُرسل طلب إجازة سنوية ليوم ${formatDate(day)} للاعتماد` };
}

// ===== ربط حساب مدير النظام بملف موظف (ليتمكن من تسجيل حضوره) =====
const linkSchema = z.object({
  employeeId: optionalText,
  jobTitle: optionalText,
  hireDate: optionalText,
});
export async function linkMyEmployee(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!user.isAdmin) return { error: "الربط لمدير النظام فقط" };
  if (user.employeeId) return { error: "حسابك مربوط بملف موظف بالفعل" };
  const p = linkSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  if (p.data.employeeId) {
    const e = await db.employee.findUnique({ where: { id: p.data.employeeId }, select: { userId: true } });
    if (!e) return { error: "الموظف غير موجود" };
    if (e.userId) return { error: "هذا الموظف مربوط بحساب آخر" };
    await db.employee.update({ where: { id: p.data.employeeId }, data: { userId: user.id } });
  } else {
    if (!p.data.jobTitle) return { error: "يرجى إدخال المسمى الوظيفي أو اختيار ملف موجود" };
    const hire = p.data.hireDate && /^\d{4}-\d{2}-\d{2}$/.test(p.data.hireDate) ? parseDateKey(p.data.hireDate) : riyadhToday();
    await db.employee.create({ data: { fullName: user.name, jobTitle: p.data.jobTitle, hireDate: hire, userId: user.id } });
  }
  revalidatePath("/", "layout");
  return { success: "تم ربط حسابك بملف الموظف، ويمكنك الآن تسجيل الحضور" };
}
