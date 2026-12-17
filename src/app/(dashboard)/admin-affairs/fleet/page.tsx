// أسطول السيارات: كل سيارة بسائقها وعدادها وحالة وثائقها وموعد صيانتها، وتكلفة الشهر
import Link from "next/link";
import { AlertTriangle, Car, Fuel, Wrench } from "lucide-react";
import { DocChips } from "@/components/fleet/FleetParts";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { DOCS, docState, serviceDue } from "@/lib/fleet";
import { formatSAR } from "@/lib/format";
import { riyadhToday } from "@/lib/time";

export const metadata = { title: "أسطول السيارات" };

export default async function FleetPage() {
  const user = await requireSection("admin-affairs");
  const today = riyadhToday();
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const vehicles = await db.vehicle.findMany({
    orderBy: { plate: "asc" },
    include: {
      asset: { select: { id: true, status: true, custodies: { where: { status: { in: ["PENDING", "ACTIVE"] } }, select: { employee: { select: { fullName: true } } }, take: 1 } } },
      incidents: { where: { status: "OPEN" }, select: { id: true } },
    },
  });
  const monthLogs = await db.vehicleLog.groupBy({ by: ["vehicleId"], where: { date: { gte: monthStart } }, _sum: { amount: true } });
  const fuelMonth = await db.vehicleLog.aggregate({ where: { date: { gte: monthStart }, kind: "FUEL" }, _sum: { amount: true } });
  const monthCost = new Map(monthLogs.map((m) => [m.vehicleId, Number(m._sum.amount ?? 0)]));
  const docAlerts = vehicles.filter((v) => DOCS.some((d) => ["expired", "soon"].includes(docState(v[d.key], today)))).length;
  const svcDue = vehicles.filter((v) => { const s = serviceDue(v, today); return s.overdue || s.soon; }).length;
  const active = vehicles.filter((v) => v.asset.status !== "RETIRED");

  return (
    <div className="space-y-6">
      <PageHeader title="أسطول السيارات" subtitle="الوثائق والصيانة والوقود والمشاوير والمخالفات — السائق هو صاحب عهدة السيارة"
        crumbs={[{ label: "الشؤون الإدارية" }, { label: "أسطول السيارات" }]}
        actions={can(user, "admin-affairs", "EDIT") ? <Link href="/admin-affairs/fleet/new" prefetch={false} className="btn-primary">سيارة جديدة</Link> : undefined} />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Kpi label="السيارات" value={active.length} icon={Car} />
        <Kpi label="وثائق منتهية أو قريبة" value={docAlerts} hint="خلال 30 يوماً" tone={docAlerts ? "text-rose-300" : "text-white"} icon={AlertTriangle} />
        <Kpi label="صيانة مستحقة" value={svcDue} tone={svcDue ? "text-gold-300" : "text-white"} icon={Wrench} />
        <Kpi label="وقود هذا الشهر" value={formatSAR(Number(fuelMonth._sum.amount ?? 0))} icon={Fuel} />
      </div>
      <section className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>السيارة</th><th>السائق</th><th>العداد</th><th>الوثائق</th><th>الصيانة</th><th>تكلفة الشهر</th></tr></thead>
          <tbody>
            {vehicles.map((v) => {
              const s = serviceDue(v, today);
              const driver = v.asset.custodies[0]?.employee.fullName;
              return (
                <tr key={v.id} className={v.asset.status === "RETIRED" ? "opacity-50" : ""}>
                  <td><Link href={`/admin-affairs/fleet/${v.id}`} prefetch={false} className="link font-semibold">{v.plate}</Link><span className="block text-xs text-neutral-500">{v.make} {v.model}{v.year ? ` ${v.year}` : ""}</span></td>
                  <td className="text-sm">{driver ?? <span className="text-neutral-400">بلا سائق</span>}</td>
                  <td className="tabular-nums text-sm">{v.odometer.toLocaleString("en")} كم</td>
                  <td><DocChips v={v} today={today} />{v.incidents.length > 0 && <span className="mt-1 inline-block rounded-full bg-rose-50 px-2 py-0.5 text-[11px] text-rose-700">{v.incidents.length} مخالفة/حادث مفتوح</span>}</td>
                  <td className="text-xs">{s.unknown ? <span className="text-neutral-400">—</span> : <span className={s.overdue ? "font-semibold text-red-700" : s.soon ? "font-semibold text-amber-700" : "text-neutral-600"}>{s.overdue ? "متأخرة" : s.soon ? "قريبة" : "منتظمة"}{s.kmLeft !== null ? ` · ${s.kmLeft.toLocaleString("en")} كم` : ""}</span>}</td>
                  <td className="tabular-nums text-sm">{formatSAR(monthCost.get(v.id) ?? 0)}</td>
                </tr>
              );
            })}
            {vehicles.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-neutral-500">لا توجد سيارات مسجلة بعد.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
