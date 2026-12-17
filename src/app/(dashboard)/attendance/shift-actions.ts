"use server";

import type { SwapStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { requireSection, requireUser } from "@/lib/auth";
import { SECTION, attApprovers, canDecideAtt } from "@/lib/attendance-requests";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { formatDate } from "@/lib/format";
import { countText } from "@/lib/hr";
import { notify } from "@/lib/notifications";
import { MAX_BULK_DAYS, SHIFT_COLORS, expandDates, shiftError, weekStart } from "@/lib/shifts";
import { DAY_MS, dateKey, parseDateKey, riyadhToday } from "@/lib/time";

const reval = () => {
  for (const p of ["/attendance/shifts", "/attendance/shifts/settings", "/me", "/me/shifts", "/attendance/today", "/attendance/mine", "/attendance/calendar"]) revalidatePath(p);
};
const isDay = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

// إشعار عام بتحديث الجدول (بلا تفاصيل) لمن تغيّرت أيامهم القادمة
async function notifyChanged(actorId: string, employeeIds: string[]) {
  if (!employeeIds.length) return;
  const users = await db.employee.findMany({ where: { id: { in: [...new Set(employeeIds)] }, userId: { not: null } }, select: { userId: true } });
  const to = users.map((u) => u.userId!).filter((u) => u !== actorId);
  if (to.length) await notify({ to, actorId, kind: "ATTENDANCE", href: "/me/shifts", title: "تم تحديث جدول ورديتك" });
}

// ——— تعريف الورديات (الإدارة الكاملة على الحضور) ———
export async function saveShift(_p: FormState, fd: FormData): Promise<FormState> {
  await requireSection(SECTION, "MANAGE");
  const id = String(fd.get("id") ?? "");
  const name = String(fd.get("name") ?? "").trim().slice(0, 40);
  const code = String(fd.get("code") ?? "").trim().slice(0, 3);
  const start = String(fd.get("start") ?? ""), end = String(fd.get("end") ?? "");
  if (name.length < 2) return { error: "اكتب اسم الوردية" };
  if (!code) return { error: "اكتب اختصاراً للوردية (حرف أو حرفان)" };
  const err = shiftError(start, end);
  if (err) return { error: err };
  const graceRaw = String(fd.get("grace") ?? "").trim();
  const grace = graceRaw === "" ? null : Number(graceRaw);
  if (grace !== null && (!Number.isInteger(grace) || grace < 0 || grace > 120)) return { error: "دقائق السماح بين 0 و120" };
  const minStaff = Number(fd.get("minStaff") ?? 0);
  if (!Number.isInteger(minStaff) || minStaff < 0 || minStaff > 200) return { error: "الحد الأدنى للتغطية غير صحيح" };
  const color = SHIFT_COLORS[String(fd.get("color"))] ? String(fd.get("color")) : "sky";
  const dup = await db.shift.findFirst({ where: { OR: [{ name }, { code }], active: true, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
  if (dup) return { error: "يوجد وردية مفعّلة بالاسم أو الاختصار نفسه" };
  const data = { name, code, start, end, grace, minStaff, color };
  if (id) await db.shift.update({ where: { id }, data });
  else await db.shift.create({ data: { ...data, order: await db.shift.count() } });
  reval();
  return { success: id ? "تم حفظ الوردية" : "تمت إضافة الوردية" };
}

export async function toggleShift(fd: FormData) {
  await requireSection(SECTION, "MANAGE");
  const s = await db.shift.findUnique({ where: { id: String(fd.get("id")) } });
  if (!s) return;
  await db.shift.update({ where: { id: s.id }, data: { active: !s.active } });
  reval();
}

// قيمة الخلية: "" = الدوام العام (حذف التعيين)، "REST" = راحة، أو معرّف وردية
async function resolveValue(v: string) {
  if (v === "" || v === "REST") return { ok: true as const, shiftId: v === "REST" ? null : undefined };
  const s = await db.shift.findFirst({ where: { id: v, active: true }, select: { id: true } });
  return s ? { ok: true as const, shiftId: s.id } : { ok: false as const };
}

// ——— تعديل خلية واحدة في الجدول ———
export async function setCell(employeeId: string, day: string, value: string): Promise<{ error?: string }> {
  const user = await requireSection(SECTION, "EDIT");
  if (!isDay(day)) return { error: "تاريخ غير صحيح" };
  const date = parseDateKey(day);
  const e = await db.employee.findUnique({ where: { id: employeeId }, select: { id: true, status: true } });
  if (!e || e.status === "TERMINATED") return { error: "الموظف غير موجود" };
  const r = await resolveValue(value);
  if (!r.ok) return { error: "الوردية غير موجودة" };
  if (r.shiftId === undefined) await db.shiftAssignment.deleteMany({ where: { employeeId, date } });
  else await db.shiftAssignment.upsert({
    where: { employeeId_date: { employeeId, date } },
    update: { shiftId: r.shiftId, createdById: user.id },
    create: { employeeId, date, shiftId: r.shiftId, createdById: user.id },
  });
  reval();
  return {};
}

// ——— توزيع جماعي: موظفون × فترة × أيام أسبوع ———
export async function bulkAssign(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection(SECTION, "EDIT");
  const ids = fd.getAll("employeeIds").map(String).filter(Boolean);
  if (!ids.length) return { error: "اختر موظفاً واحداً على الأقل" };
  const from = String(fd.get("from") ?? ""), to = String(fd.get("to") ?? "");
  if (!isDay(from) || !isDay(to)) return { error: "حدد الفترة" };
  const f = parseDateKey(from), t = parseDateKey(to);
  if (t < f) return { error: "نهاية الفترة قبل بدايتها" };
  if ((t.getTime() - f.getTime()) / DAY_MS + 1 > MAX_BULK_DAYS) return { error: `الفترة لا تتجاوز ${MAX_BULK_DAYS} يوماً في المرة الواحدة` };
  const weekdays = fd.getAll("weekdays").map(Number).filter((n) => n >= 0 && n <= 6);
  if (!weekdays.length) return { error: "اختر أيام الأسبوع" };
  const r = await resolveValue(String(fd.get("value") ?? ""));
  if (!r.ok) return { error: "الوردية غير موجودة" };
  const emps = await db.employee.findMany({ where: { id: { in: ids }, status: { not: "TERMINATED" } }, select: { id: true } });
  const days = expandDates(f, t, weekdays);
  if (!days.length) return { error: "لا توجد أيام في الفترة تطابق الأيام المختارة" };
  await db.$transaction(async (tx) => {
    await tx.shiftAssignment.deleteMany({ where: { employeeId: { in: emps.map((e) => e.id) }, date: { in: days } } });
    if (r.shiftId !== undefined)
      await tx.shiftAssignment.createMany({ data: emps.flatMap((e) => days.map((date) => ({ employeeId: e.id, date, shiftId: r.shiftId ?? null, createdById: user.id }))) });
  });
  if (t >= riyadhToday()) await notifyChanged(user.id, emps.map((e) => e.id));
  reval();
  return { success: `تم التوزيع: ${countText(days.length, ["يوم واحد", "يومان", "أيام", "يوماً"])} لـ${countText(emps.length, ["موظف واحد", "موظفَين", "موظفين", "موظفاً"])}` };
}

// ——— نسخ جدول أسبوع سابق إلى الأسبوع المعروض (الخانات الفارغة فقط ما لم يُطلب الاستبدال) ———
export async function copyWeek(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection(SECTION, "EDIT");
  const target = String(fd.get("week") ?? "");
  if (!isDay(target)) return { error: "أسبوع غير صحيح" };
  const to = weekStart(parseDateKey(target));
  const from = new Date(to.getTime() - 7 * DAY_MS);
  const overwrite = fd.get("overwrite") === "on";
  const src = await db.shiftAssignment.findMany({
    where: { date: { gte: from, lt: to }, employee: { status: { not: "TERMINATED" } }, OR: [{ shiftId: null }, { shift: { active: true } }] },
    select: { employeeId: true, date: true, shiftId: true },
  });
  if (!src.length) return { error: "لا يوجد جدول في الأسبوع السابق لنسخه" };
  const existing = new Set((await db.shiftAssignment.findMany({ where: { date: { gte: to, lt: new Date(to.getTime() + 7 * DAY_MS) } }, select: { employeeId: true, date: true } })).map((a) => `${a.employeeId}|${dateKey(a.date)}`));
  const rows = src.map((a) => ({ employeeId: a.employeeId, date: new Date(a.date.getTime() + 7 * DAY_MS), shiftId: a.shiftId, createdById: user.id }))
    .filter((a) => overwrite || !existing.has(`${a.employeeId}|${dateKey(a.date)}`));
  await db.$transaction(async (tx) => {
    if (overwrite) await tx.shiftAssignment.deleteMany({ where: { date: { gte: to, lt: new Date(to.getTime() + 7 * DAY_MS) }, employeeId: { in: [...new Set(src.map((a) => a.employeeId))] } } });
    await tx.shiftAssignment.createMany({ data: rows });
  });
  if (rows.length) await notifyChanged(user.id, rows.map((r) => r.employeeId));
  reval();
  return { success: rows.length ? `تم نسخ ${countText(rows.length, ["خانة واحدة", "خانتين", "خانات", "خانة"])} من الأسبوع السابق` : "كل الخانات معبأة مسبقاً — لم يُنسخ شيء" };
}

// ——— تبديل الورديات ———
async function myEmployee() {
  const user = await requireUser();
  const e = user.employeeId ? await db.employee.findUnique({ where: { id: user.employeeId }, select: { id: true, fullName: true, status: true } }) : null;
  return { user, e: e && e.status !== "TERMINATED" ? e : null };
}
const entryOf = (employeeId: string, date: Date) => db.shiftAssignment.findUnique({ where: { employeeId_date: { employeeId, date } }, select: { shiftId: true } });
const same = (a: { shiftId: string | null } | null, b: { shiftId: string | null } | null) => (a ? `s:${a.shiftId}` : "default") === (b ? `s:${b.shiftId}` : "default");

export async function requestSwap(_p: FormState, fd: FormData): Promise<FormState> {
  const { e } = await myEmployee();
  if (!e) return { error: "لا يوجد ملف موظف مرتبط بحسابك" };
  const day = String(fd.get("date") ?? "");
  if (!isDay(day)) return { error: "اختر اليوم" };
  const date = parseDateKey(day);
  if (date <= riyadhToday()) return { error: "التبديل لأيام قادمة فقط (من الغد)" };
  if (date.getTime() > riyadhToday().getTime() + 60 * DAY_MS) return { error: "التبديل خلال الستين يوماً القادمة" };
  const peerId = String(fd.get("peerId") ?? "");
  if (!peerId || peerId === e.id) return { error: "اختر الزميل" };
  const peer = await db.employee.findUnique({ where: { id: peerId }, select: { id: true, userId: true, status: true } });
  if (!peer || peer.status === "TERMINATED") return { error: "الزميل غير موجود" };
  const [mine, theirs] = await Promise.all([entryOf(e.id, date), entryOf(peer.id, date)]);
  if (same(mine, theirs)) return { error: "ورديتك وورديته في هذا اليوم متطابقتان — لا حاجة للتبديل" };
  const open = await db.shiftSwap.findFirst({ where: { date, status: { in: ["PENDING_PEER", "PENDING_APPROVAL"] }, OR: [{ requesterId: { in: [e.id, peer.id] } }, { peerId: { in: [e.id, peer.id] } }] }, select: { id: true } });
  if (open) return { error: "يوجد طلب تبديل مفتوح لأحدكما في هذا اليوم" };
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 300) || null;
  await db.shiftSwap.create({ data: { requesterId: e.id, peerId: peer.id, date, reason } });
  if (peer.userId) await notify({ to: [peer.userId], kind: "ATTENDANCE", href: "/me/shifts", title: `طلب تبديل وردية من ${e.fullName} ليوم ${formatDate(date)}` });
  reval();
  return { success: "أُرسل الطلب إلى زميلك" };
}

export async function respondSwap(fd: FormData) {
  const { user, e } = await myEmployee();
  if (!e) return;
  const s = await db.shiftSwap.findUnique({ where: { id: String(fd.get("id")) }, include: { requester: { select: { userId: true, fullName: true } } } });
  if (!s || s.peerId !== e.id || s.status !== "PENDING_PEER") return;
  const accept = fd.get("accept") === "1";
  await db.shiftSwap.update({ where: { id: s.id }, data: { status: accept ? "PENDING_APPROVAL" : "DECLINED", peerAt: new Date() } });
  if (s.requester.userId) await notify({ to: [s.requester.userId], actorId: user.id, kind: "ATTENDANCE", href: "/me/shifts", title: accept ? "قُبل طلب تبديل الوردية من الزميل — بانتظار الاعتماد" : "لم يُقبل طلب تبديل الوردية من الزميل" });
  if (accept) {
    const to = (await attApprovers(s.requesterId)).filter((u) => u !== user.id);
    if (to.length) await notify({ to, actorId: user.id, kind: "ATTENDANCE", href: "/attendance/shifts#swaps", title: `طلب تبديل وردية بانتظار اعتمادك: ${s.requester.fullName} و${e.fullName}` });
  }
  reval();
}

export async function cancelSwap(fd: FormData) {
  const { e } = await myEmployee();
  if (!e) return;
  await db.shiftSwap.updateMany({ where: { id: String(fd.get("id")), requesterId: e.id, status: { in: ["PENDING_PEER", "PENDING_APPROVAL"] } }, data: { status: "CANCELLED" } });
  reval();
}

export async function decideSwap(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const s = await db.shiftSwap.findUnique({
    where: { id: String(fd.get("id")) },
    include: { requester: { select: { id: true, userId: true, manager: { select: { userId: true } } } }, peer: { select: { id: true, userId: true } } },
  });
  if (!s || s.status !== "PENDING_APPROVAL") return { error: "الطلب غير متاح" };
  if (!canDecideAtt(user, s.requester) || user.employeeId === s.peerId) return { error: "الاعتماد للمدير المباشر أو مسؤول الحضور" };
  const approve = fd.get("decision") === "approve";
  const note = String(fd.get("note") ?? "").trim().slice(0, 300) || null;
  if (!approve && !note) return { error: "اكتب سبب الرفض" };
  if (approve && s.date <= riyadhToday()) return { error: "مضى موعد اليوم المطلوب تبديله" };
  await db.$transaction(async (tx) => {
    if (approve) {
      const [a, b] = await Promise.all([
        tx.shiftAssignment.findUnique({ where: { employeeId_date: { employeeId: s.requesterId, date: s.date } } }),
        tx.shiftAssignment.findUnique({ where: { employeeId_date: { employeeId: s.peerId, date: s.date } } }),
      ]);
      await tx.shiftAssignment.deleteMany({ where: { employeeId: { in: [s.requesterId, s.peerId] }, date: s.date } });
      const rows = [
        ...(b ? [{ employeeId: s.requesterId, date: s.date, shiftId: b.shiftId, createdById: user.id }] : []),
        ...(a ? [{ employeeId: s.peerId, date: s.date, shiftId: a.shiftId, createdById: user.id }] : []),
      ];
      if (rows.length) await tx.shiftAssignment.createMany({ data: rows });
    }
    await tx.shiftSwap.update({ where: { id: s.id }, data: { status: (approve ? "APPROVED" : "REJECTED") as SwapStatus, decidedById: user.id, decidedAt: new Date(), decisionNote: note } });
  });
  const to = [s.requester.userId, s.peer.userId].filter((u): u is string => !!u && u !== user.id);
  if (to.length) await notify({ to, actorId: user.id, kind: "ATTENDANCE", href: "/me/shifts", title: approve ? `اعتُمد تبديل الوردية ليوم ${formatDate(s.date)}` : `رُفض طلب تبديل الوردية ليوم ${formatDate(s.date)}` });
  reval();
  return { success: approve ? "تم اعتماد التبديل وتحديث الجدول" : "تم رفض الطلب" };
}
