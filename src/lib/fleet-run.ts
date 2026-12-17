import "server-only";
// تذكيرات الأسطول: وثائق تنتهي (30 و7 أيام وعند الانتهاء)، صيانة دورية مستحقة، مخالفات مفتوحة منذ أسبوعين
import { db } from "./db";
import { DOCS, daysTo, serviceDue } from "./fleet";
import { formatDate } from "./format";
import { notify, sectionUsers } from "./notifications";
import { DAY_MS, dateKey } from "./time";

export async function fleetAlerts(today: Date, once: (key: string) => Promise<boolean>) {
  let sent = 0;
  const vehicles = await db.vehicle.findMany({
    where: { asset: { status: { notIn: ["RETIRED", "LOST"] } } },
    include: { asset: { select: { custodies: { where: { status: { in: ["PENDING", "ACTIVE"] } }, select: { employee: { select: { userId: true } } }, take: 1 } } } },
  });
  if (!vehicles.length) return 0;
  const staff = await sectionUsers("admin-affairs", "EDIT");
  for (const v of vehicles) {
    const driver = v.asset.custodies[0]?.employee.userId ?? null;
    const href = `/admin-affairs/fleet/${v.id}`;
    // 1) الوثائق: مرحلة واحدة لكل تاريخ انتهاء
    for (const d of DOCS) {
      const exp = v[d.key];
      if (!exp) continue;
      const left = daysTo(exp, today);
      const stage = left < 0 ? "expired" : left <= 7 ? "7" : left <= 30 ? "30" : null;
      if (!stage || !(await once(`fleet-doc:${v.id}:${d.key}:${dateKey(exp)}:${stage}`))) continue;
      const title = left < 0 ? `انتهاء ${d.label} — السيارة ${v.plate}` : `${d.label} — السيارة ${v.plate}: ينتهي في ${formatDate(exp)}`;
      await notify({ to: [...new Set([...staff, ...(driver && stage !== "30" ? [driver] : [])])], kind: "CUSTODY", href, title, body: left < 0 ? "يُمنع استخدام السيارة حتى التجديد" : "يرجى التجديد قبل الانتهاء" });
      sent++;
    }
    // 2) الصيانة الدورية
    const s = serviceDue(v, today);
    if ((s.overdue || s.soon) && (await once(`fleet-svc:${v.id}:${v.lastServiceKm ?? 0}:${v.lastServiceDate ? dateKey(v.lastServiceDate) : "-"}:${s.overdue ? "over" : "soon"}`))) {
      await notify({ to: [...new Set([...staff, ...(driver ? [driver] : [])])], kind: "CUSTODY", href, title: s.overdue ? `الصيانة الدورية للسيارة ${v.plate} متأخرة` : `اقترب موعد الصيانة الدورية للسيارة ${v.plate}` });
      sent++;
    }
  }
  // 3) مخالفات وحوادث مفتوحة منذ 14 يوماً
  const old = await db.vehicleIncident.findMany({ where: { status: "OPEN", createdAt: { lt: new Date(today.getTime() - 14 * DAY_MS) } }, select: { id: true, vehicleId: true, vehicle: { select: { plate: true } } } });
  for (const i of old) {
    if (!(await once(`fleet-inc:${i.id}`))) continue;
    await notify({ to: staff, kind: "CUSTODY", href: `/admin-affairs/fleet/${i.vehicleId}`, title: `مخالفة/حادث مفتوح منذ أسبوعين على السيارة ${i.vehicle.plate}` });
    sent++;
  }
  return sent;
}
