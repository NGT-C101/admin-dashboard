// سيارتي: السيارة التي في عهدتي — تسجيل المشاوير والوقود، ومواعيد الوثائق والصيانة، والمخالفات المنسوبة إليّ
import { redirect } from "next/navigation";
import { DocChips, LogFields, TripFields } from "@/components/fleet/FleetParts";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { INCIDENT_LABELS, LOG_LABELS, serviceDue } from "@/lib/fleet";
import { myVehicles } from "@/lib/fleet-server";
import { formatDate, formatSAR } from "@/lib/format";
import { riyadhToday } from "@/lib/time";
import { addLog, addTrip } from "@/app/(dashboard)/admin-affairs/fleet/actions";

export const metadata = { title: "سيارتي" };

export default async function MyVehiclePage() {
  const user = await requireUser();
  if (!user.employeeId) redirect("/");
  const today = riyadhToday();
  const mine = await myVehicles(user);
  const [vehicles, incidents] = await Promise.all([
    db.vehicle.findMany({
      where: { id: { in: mine.map((m) => m.id) } },
      include: { logs: { orderBy: { date: "desc" }, take: 8 }, trips: { where: { driverId: user.employeeId }, orderBy: { date: "desc" }, take: 8 } },
    }),
    db.vehicleIncident.findMany({ where: { driverId: user.employeeId }, orderBy: { date: "desc" }, take: 20, include: { vehicle: { select: { plate: true } } } }),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title="سيارتي" crumbs={[{ label: "الخدمات الذاتية", href: "/me" }, { label: "سيارتي" }]} />
      {vehicles.map((v) => {
        const s = serviceDue(v, today);
        return (
          <section key={v.id} className="card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-lg font-bold">{v.plate}</h2><p className="text-sm text-neutral-600">{v.make} {v.model}{v.year ? ` ${v.year}` : ""} · العداد {v.odometer.toLocaleString("en")} كم</p></div>
              <DocChips v={v} today={today} />
            </div>
            {!s.unknown && (s.overdue || s.soon) && <p className={`rounded-xl p-3 text-sm ${s.overdue ? "bg-rose-50 text-rose-800" : "bg-amber-50 text-amber-900"}`}>{s.overdue ? "الصيانة الدورية متأخرة" : "الصيانة الدورية قريبة"}{s.dueKm !== null ? ` — عند ${s.dueKm.toLocaleString("en")} كم` : ""}. نسّق مع الشؤون الإدارية.</p>}
            <div className="grid gap-4 lg:grid-cols-2">
              <Collapsible label="تسجيل مشوار"><ActionForm action={addTrip} submitLabel="حفظ المشوار"><TripFields vehicleId={v.id} odometer={v.odometer} /></ActionForm></Collapsible>
              <Collapsible label="تسجيل وقود أو صيانة"><ActionForm action={addLog} submitLabel="حفظ"><LogFields vehicleId={v.id} /></ActionForm></Collapsible>
            </div>
            <div className="grid gap-4 lg:grid-cols-2 text-sm">
              <div><h3 className="mb-1 text-xs font-semibold text-neutral-600">آخر مشاويري</h3>
                <ul className="divide-y divide-neutral-100">{v.trips.map((t) => <li key={t.id} className="flex justify-between gap-2 py-1.5"><span>{formatDate(t.date)} — {t.purpose}</span><span className="tabular-nums">{t.endKm - t.startKm} كم</span></li>)}{v.trips.length === 0 && <li className="py-1.5 text-neutral-500">لا يوجد.</li>}</ul>
              </div>
              <div><h3 className="mb-1 text-xs font-semibold text-neutral-600">آخر الوقود والصيانة</h3>
                <ul className="divide-y divide-neutral-100">{v.logs.map((l) => <li key={l.id} className="flex justify-between gap-2 py-1.5"><span>{formatDate(l.date)} — {LOG_LABELS[l.kind]}{l.liters ? ` (${Number(l.liters)} لتر)` : ""}</span><span className="tabular-nums">{formatSAR(Number(l.amount))}</span></li>)}{v.logs.length === 0 && <li className="py-1.5 text-neutral-500">لا يوجد.</li>}</ul>
              </div>
            </div>
          </section>
        );
      })}
      {vehicles.length === 0 && <div className="card p-8 text-center text-neutral-500">لا توجد سيارة في عهدتك حالياً.</div>}
      {incidents.length > 0 && (
        <section className="card p-0">
          <h2 className="p-4 text-base font-bold">المخالفات والحوادث المنسوبة إليك</h2>
          <ul className="divide-y divide-neutral-100">
            {incidents.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="w-24 text-xs text-neutral-500">{formatDate(i.date)}</span>
                <span className="font-semibold">{INCIDENT_LABELS[i.kind]}</span>
                <span className="min-w-0 flex-1 text-xs text-neutral-600">{i.vehicle.plate} — {i.description}</span>
                {i.amount !== null && <span className="tabular-nums">{formatSAR(Number(i.amount))}</span>}
                <span className={`rounded-full px-2 py-0.5 text-[11px] ${i.status === "OPEN" ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-800"}`}>{i.status === "OPEN" ? "مفتوحة" : "مُقفلة"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
