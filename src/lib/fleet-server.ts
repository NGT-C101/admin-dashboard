import "server-only";
// أسطول السيارات على الخادم: السائق الحالي (صاحب العهدة)، ومن كان يقود في يوم معيّن، وسيارات الموظف
import { type CurrentUser, can } from "./auth";
import { db } from "./db";
import { DAY_MS } from "./time";

const OPEN = ["PENDING", "ACTIVE"] as const;

export async function currentDriver(assetId: string) {
  const c = await db.custody.findFirst({ where: { assetId, status: { in: [...OPEN] } }, orderBy: { assignedAt: "desc" }, select: { employee: { select: { id: true, fullName: true, userId: true } } } });
  return c?.employee ?? null;
}

// السائق المرجّح في يوم: من سجّل رحلة ذلك اليوم، وإلا صاحب العهدة في ذلك التاريخ
export async function driverOn(vehicleId: string, assetId: string, day: Date) {
  const trip = await db.vehicleTrip.findFirst({ where: { vehicleId, date: day }, orderBy: { createdAt: "desc" }, select: { driver: { select: { id: true, fullName: true } } } });
  if (trip) return { ...trip.driver, source: "trip" as const };
  const end = new Date(day.getTime() + DAY_MS);
  const c = await db.custody.findFirst({
    where: { assetId, assignedAt: { lt: end }, OR: [{ returnedAt: null }, { returnedAt: { gte: day } }] },
    orderBy: { assignedAt: "desc" }, select: { employee: { select: { id: true, fullName: true } } },
  });
  return c ? { ...c.employee, source: "custody" as const } : null;
}

// السيارات التي في عهدة المستخدم الآن
export async function myVehicles(user: CurrentUser) {
  if (!user.employeeId) return [];
  return db.vehicle.findMany({
    where: { asset: { custodies: { some: { employeeId: user.employeeId, status: { in: [...OPEN] } } } } },
    select: { id: true, plate: true, make: true, model: true, odometer: true, assetId: true },
  });
}

// من يسجّل على السيارة: الشؤون الإدارية (تعديل)، أو صاحب عهدتها الحالي
export async function canLogVehicle(user: CurrentUser, assetId: string) {
  if (can(user, "admin-affairs", "EDIT")) return true;
  const d = await currentDriver(assetId);
  return !!d && d.userId === user.id;
}
