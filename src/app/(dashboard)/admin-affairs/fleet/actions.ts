"use server";

import type { FuelType, IncidentKind, PaymentMethod, VehicleLogKind } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSection, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { FUEL_LABELS, INCIDENT_LABELS, LOG_EXPENSE_CATEGORY, LOG_LABELS, normalizePlate, tripError } from "@/lib/fleet";
import { canLogVehicle, currentDriver, driverOn } from "@/lib/fleet-server";
import type { FormState } from "@/lib/forms";
import { notify } from "@/lib/notifications";
import { lockError } from "@/lib/period-lock";
import { MAX_FILE_BYTES, deleteStoredFile, detectType, saveFile } from "@/lib/storage";
import { parseDateKey, riyadhToday } from "@/lib/time";
import { txRefWhere } from "@/lib/tx-number";

const SECTION = "admin-affairs";
const refresh = (id?: string) => {
  revalidatePath("/admin-affairs/fleet");
  if (id) revalidatePath(`/admin-affairs/fleet/${id}`);
  revalidatePath("/me");
  revalidatePath("/me/vehicle");
  revalidatePath("/accounts/expenses");
};
const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max) || null;
const dayOf = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? ""); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? parseDateKey(v) : null; };
const intOf = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").trim(); if (v === "") return null; const n = Number(v); return Number.isInteger(n) && n >= 0 ? n : NaN; };
const moneyOf = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").trim(); if (v === "") return null; return /^\d+(\.\d{1,2})?$/.test(v) ? Number(v) : NaN; };

function vehicleData(fd: FormData) {
  const plate = normalizePlate(String(fd.get("plate") ?? ""));
  if (plate.length < 3) return { error: "اكتب رقم اللوحة" };
  const make = str(fd, "make", 60), model = str(fd, "model", 60);
  if (!make || !model) return { error: "اكتب الشركة المصنعة والطراز" };
  const year = intOf(fd, "year");
  if (Number.isNaN(year) || (year !== null && (year < 1980 || year > riyadhToday().getUTCFullYear() + 1))) return { error: "سنة الصنع غير صحيحة" };
  const fuelType = String(fd.get("fuelType") ?? "PETROL91") as FuelType;
  if (!FUEL_LABELS[fuelType]) return { error: "نوع الوقود غير صحيح" };
  const nums = { odometer: intOf(fd, "odometer"), serviceEveryKm: intOf(fd, "serviceEveryKm"), serviceEveryMonths: intOf(fd, "serviceEveryMonths"), lastServiceKm: intOf(fd, "lastServiceKm") };
  if (Object.values(nums).some((n) => Number.isNaN(n))) return { error: "قراءات العداد وفترات الصيانة أرقام صحيحة" };
  if (nums.serviceEveryMonths !== null && nums.serviceEveryMonths > 24) return { error: "فترة الصيانة بالأشهر لا تتجاوز 24" };
  return {
    data: {
      plate, make, model, year, fuelType, color: str(fd, "color", 30), vin: str(fd, "vin", 30),
      registrationExpiry: dayOf(fd, "registrationExpiry"), insuranceExpiry: dayOf(fd, "insuranceExpiry"), inspectionExpiry: dayOf(fd, "inspectionExpiry"),
      insurer: str(fd, "insurer", 80), policyNo: str(fd, "policyNo", 60),
      serviceEveryKm: nums.serviceEveryKm, serviceEveryMonths: nums.serviceEveryMonths, lastServiceKm: nums.lastServiceKm, lastServiceDate: dayOf(fd, "lastServiceDate"),
      ...(nums.odometer !== null ? { odometer: nums.odometer } : {}),
    },
  };
}

export async function createVehicle(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection(SECTION, "EDIT");
  const v = vehicleData(fd);
  if ("error" in v) return { error: v.error };
  if (await db.vehicle.findUnique({ where: { plate: v.data.plate }, select: { id: true } })) return { error: "يوجد سيارة مسجلة بهذه اللوحة" };
  const price = moneyOf(fd, "purchasePrice");
  if (Number.isNaN(price)) return { error: "سعر الشراء غير صحيح" };
  const cat = await db.assetCategory.upsert({ where: { name: "السيارات" }, update: {}, create: { name: "السيارات" } });
  const id = await db.$transaction(async (tx) => {
    const asset = await tx.asset.create({
      data: {
        name: `${v.data.make} ${v.data.model}${v.data.year ? ` ${v.data.year}` : ""}`, categoryId: cat.id, brand: v.data.make, serialNumber: v.data.plate,
        purchaseDate: dayOf(fd, "purchaseDate"), purchasePrice: price, createdById: user.id,
      },
    });
    return (await tx.vehicle.create({ data: { ...v.data, assetId: asset.id, createdById: user.id } })).id;
  });
  refresh();
  redirect(`/admin-affairs/fleet/${id}`);
}

export async function updateVehicle(_p: FormState, fd: FormData): Promise<FormState> {
  await requireSection(SECTION, "EDIT");
  const id = String(fd.get("id"));
  const cur = await db.vehicle.findUnique({ where: { id }, select: { id: true, assetId: true, odometer: true } });
  if (!cur) return { error: "السيارة غير موجودة" };
  const v = vehicleData(fd);
  if ("error" in v) return { error: v.error };
  const dup = await db.vehicle.findFirst({ where: { plate: v.data.plate, id: { not: id } }, select: { id: true } });
  if (dup) return { error: "يوجد سيارة أخرى بهذه اللوحة" };
  await db.$transaction([
    db.vehicle.update({ where: { id }, data: v.data }),
    db.asset.update({ where: { id: cur.assetId }, data: { serialNumber: v.data.plate, brand: v.data.make } }),
  ]);
  refresh(id);
  return { success: "تم حفظ بيانات السيارة" };
}

async function loadVehicle(id: string) {
  return db.vehicle.findUnique({ where: { id }, select: { id: true, assetId: true, plate: true, odometer: true, lastServiceKm: true, lastServiceDate: true } });
}

// ——— رحلة ———
export async function addTrip(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const v = await loadVehicle(String(fd.get("vehicleId")));
  if (!v) return { error: "السيارة غير موجودة" };
  if (!(await canLogVehicle(user, v.assetId))) return { error: "التسجيل للشؤون الإدارية أو لصاحب عهدة السيارة" };
  const date = dayOf(fd, "date") ?? riyadhToday();
  if (date > riyadhToday()) return { error: "التاريخ لا يكون في المستقبل" };
  const startKm = Number(fd.get("startKm")), endKm = Number(fd.get("endKm"));
  const err = tripError(startKm, endKm);
  if (err) return { error: err };
  const purpose = str(fd, "purpose", 200);
  if (!purpose || purpose.length < 3) return { error: "اكتب الغرض من المشوار" };
  let driverId = str(fd, "driverId", 40);
  if (!driverId) driverId = (await currentDriver(v.assetId))?.id ?? user.employeeId;
  if (!driverId) return { error: "حدد السائق" };
  const drv = await db.employee.findUnique({ where: { id: driverId }, select: { id: true, status: true } });
  if (!drv || drv.status === "TERMINATED") return { error: "السائق غير موجود" };
  let transactionId: string | null = null;
  const txNo = str(fd, "transactionNo", 30);
  if (txNo) {
    const w = txRefWhere(txNo);
    const t = w ? await db.transaction.findFirst({ where: w, select: { id: true } }) : null;
    if (!t) return { error: `المعاملة ${txNo} غير موجودة` };
    transactionId = t.id;
  }
  await db.$transaction([
    db.vehicleTrip.create({ data: { vehicleId: v.id, driverId, date, startKm, endKm, purpose, transactionId, createdById: user.id } }),
    ...(endKm > v.odometer ? [db.vehicle.update({ where: { id: v.id }, data: { odometer: endKm } })] : []),
  ]);
  refresh(v.id);
  return { success: `تم تسجيل المشوار (${endKm - startKm} كم)` };
}

// ——— وقود / صيانة ———
export async function addLog(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const v = await loadVehicle(String(fd.get("vehicleId")));
  if (!v) return { error: "السيارة غير موجودة" };
  if (!(await canLogVehicle(user, v.assetId))) return { error: "التسجيل للشؤون الإدارية أو لصاحب عهدة السيارة" };
  const kind = String(fd.get("kind") ?? "FUEL") as VehicleLogKind;
  if (!LOG_LABELS[kind]) return { error: "نوع السجل غير صحيح" };
  const date = dayOf(fd, "date") ?? riyadhToday();
  if (date > riyadhToday()) return { error: "التاريخ لا يكون في المستقبل" };
  const amount = moneyOf(fd, "amount");
  if (amount === null || Number.isNaN(amount) || amount <= 0) return { error: "اكتب المبلغ" };
  const liters = moneyOf(fd, "liters");
  if (Number.isNaN(liters)) return { error: "اللترات رقم" };
  if (kind === "FUEL" && (!liters || liters <= 0)) return { error: "اكتب عدد اللترات" };
  if (liters && liters > 300) return { error: "عدد اللترات غير منطقي" };
  const odometer = intOf(fd, "odometer");
  if (Number.isNaN(odometer)) return { error: "قراءة العداد رقم صحيح" };
  if (odometer !== null && odometer < v.odometer - 5000) return { error: `قراءة العداد أقل كثيراً من آخر قراءة (${v.odometer} كم) — راجعها` };
  // الإيصال اختياري
  const file = fd.get("receipt");
  let up: { buf: Buffer; ext: string; mime: string; name: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_FILE_BYTES) return { error: "حجم الإيصال يتجاوز 10 ميجابايت" };
    const buf = Buffer.from(await file.arrayBuffer());
    const t = detectType(buf);
    if (!t) return { error: "الإيصال يجب أن يكون PDF أو صورة" };
    up = { buf, ext: t.ext, mime: t.mime, name: file.name.slice(0, 200) || `receipt.${t.ext}` };
  }
  const key = up ? await saveFile(up.buf, up.ext) : null;
  const driver = (await currentDriver(v.assetId))?.id ?? user.employeeId ?? null; // صاحب العهدة، وإلا المسجّل
  try {
    await db.$transaction(async (tx) => {
      await tx.vehicleLog.create({
        data: {
          vehicleId: v.id, kind, date, odometer, liters: kind === "FUEL" || liters ? liters : null, amount, vendor: str(fd, "vendor", 100), notes: str(fd, "notes", 300),
          driverId: driver, createdById: user.id,
          ...(up && key ? { receipts: { create: { type: "OTHER", fileName: up.name, mimeType: up.mime, size: up.buf.length, storageKey: key, uploadedById: user.id } } } : {}),
        },
      });
      const data: { odometer?: number; lastServiceKm?: number; lastServiceDate?: Date } = {};
      if (odometer !== null && odometer > v.odometer) data.odometer = odometer;
      if (kind === "SERVICE" && (!v.lastServiceDate || date >= v.lastServiceDate)) { data.lastServiceDate = date; if (odometer !== null) data.lastServiceKm = odometer; }
      if (Object.keys(data).length) await tx.vehicle.update({ where: { id: v.id }, data });
    });
  } catch (e) {
    if (key) await deleteStoredFile(key).catch(() => {});
    throw e;
  }
  refresh(v.id);
  return { success: `تم تسجيل ${LOG_LABELS[kind]}` };
}

export async function deleteLog(fd: FormData) {
  await requireSection(SECTION, "EDIT");
  const l = await db.vehicleLog.findUnique({ where: { id: String(fd.get("id")) }, select: { id: true, vehicleId: true, expenseId: true, receipts: { select: { storageKey: true } } } });
  if (!l || l.expenseId) return; // المرحّل يُصحَّح من الحسابات
  await db.vehicleLog.delete({ where: { id: l.id } });
  for (const r of l.receipts) await deleteStoredFile(r.storageKey).catch(() => {});
  refresh(l.vehicleId);
}

// ——— ترحيل السجل إلى المصروفات (الحسابات) ———
export async function postLogExpense(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "EDIT");
  const l = await db.vehicleLog.findUnique({ where: { id: String(fd.get("id")) }, include: { vehicle: { select: { id: true, plate: true, assetId: true } }, receipts: { select: { id: true } } } });
  if (!l) return { error: "السجل غير موجود" };
  if (l.expenseId) return { error: "رُحّل هذا السجل من قبل" };
  const locked = await lockError(l.date);
  if (locked) return { error: locked };
  const method = String(fd.get("method") ?? "CASH") as PaymentMethod;
  if (!["BANK_TRANSFER", "CASH", "CARD", "CHEQUE", "OTHER"].includes(method)) return { error: "طريقة الدفع غير صحيحة" };
  await db.$transaction(async (tx) => {
    const e = await tx.expense.create({
      data: {
        date: l.date, category: LOG_EXPENSE_CATEGORY[l.kind], description: `${LOG_LABELS[l.kind]} — سيارة ${l.vehicle.plate}${l.liters ? ` (${Number(l.liters)} لتر)` : ""}`,
        payee: l.vendor, amount: l.amount, method, assetId: l.vehicle.assetId, notes: l.notes, createdById: user.id,
      },
    });
    await tx.vehicleLog.update({ where: { id: l.id }, data: { expenseId: e.id } });
    if (l.receipts.length) await tx.document.updateMany({ where: { id: { in: l.receipts.map((r) => r.id) } }, data: { expenseId: e.id } });
  });
  refresh(l.vehicle.id);
  return { success: "رُحّل إلى المصروفات" };
}

// ——— المخالفات والحوادث ———
export async function addIncident(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection(SECTION, "EDIT");
  const v = await loadVehicle(String(fd.get("vehicleId")));
  if (!v) return { error: "السيارة غير موجودة" };
  const kind = String(fd.get("kind") ?? "VIOLATION") as IncidentKind;
  if (!INCIDENT_LABELS[kind]) return { error: "النوع غير صحيح" };
  const date = dayOf(fd, "date");
  if (!date) return { error: "حدد التاريخ" };
  if (date > riyadhToday()) return { error: "التاريخ لا يكون في المستقبل" };
  const description = str(fd, "description", 500);
  if (!description || description.length < 3) return { error: "اكتب وصفاً مختصراً" };
  const amount = moneyOf(fd, "amount");
  if (Number.isNaN(amount)) return { error: "المبلغ غير صحيح" };
  // بلا سائق محدد: من سجّل مشواراً ذلك اليوم، وإلا صاحب العهدة في ذلك التاريخ
  const driverId = str(fd, "driverId", 40) ?? (await driverOn(v.id, v.assetId, date))?.id ?? null;
  const drv = driverId ? await db.employee.findUnique({ where: { id: driverId }, select: { id: true, userId: true } }) : null;
  if (driverId && !drv) return { error: "السائق غير موجود" };
  await db.vehicleIncident.create({ data: { vehicleId: v.id, kind, date, driverId: drv?.id ?? null, amount, reference: str(fd, "reference", 60), description, createdById: user.id } });
  if (drv?.userId && drv.userId !== user.id)
    await notify({ to: [drv.userId], actorId: user.id, kind: "CUSTODY", href: "/me/vehicle", title: `تسجيل ${INCIDENT_LABELS[kind]} على السيارة ${v.plate} في يوم كانت بعهدتك أو قدتها` });
  refresh(v.id);
  return { success: drv ? "تم التسجيل ونُسب إلى السائق" : "تم التسجيل (لم يُحدَّد السائق)" };
}

export async function settleIncident(_p: FormState, fd: FormData): Promise<FormState> {
  await requireSection(SECTION, "EDIT");
  const i = await db.vehicleIncident.findUnique({ where: { id: String(fd.get("id")) }, select: { id: true, vehicleId: true, status: true } });
  if (!i || i.status !== "OPEN") return { error: "غير متاح" };
  await db.vehicleIncident.update({ where: { id: i.id }, data: { status: "SETTLED", settledAt: new Date(), settleNote: str(fd, "settleNote", 300) } });
  refresh(i.vehicleId);
  return { success: "تم إقفالها" };
}
