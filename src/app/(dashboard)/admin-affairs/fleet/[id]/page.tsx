// صفحة السيارة: السائق والعداد والوثائق والصيانة، والمشاوير، والوقود والصيانة (وترحيلها للحسابات)، والمخالفات والحوادث
import Link from "next/link";
import { notFound } from "next/navigation";
import { DocChips, LogFields, TripFields, VehicleFields } from "@/components/fleet/FleetParts";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { FUEL_LABELS, INCIDENT_LABELS, LOG_LABELS, costPerKm, fuelEconomy, serviceDue } from "@/lib/fleet";
import { currentDriver } from "@/lib/fleet-server";
import { formatDate, formatSAR, txNumber } from "@/lib/format";

import { DAY_MS, riyadhToday } from "@/lib/time";
import { addIncident, addLog, addTrip, deleteLog, postLogExpense, settleIncident, updateVehicle } from "../actions";

export default async function VehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireSection("admin-affairs");
  const { id } = await params;
  const v = await db.vehicle.findUnique({
    where: { id },
    include: {
      asset: { select: { id: true, status: true, number: true } },
      logs: { orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 60, include: { driver: { select: { fullName: true } }, receipts: { select: { id: true, fileName: true } } } },
      trips: { orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 40, include: { driver: { select: { fullName: true } }, transaction: { select: { id: true, number: true } } } },
      incidents: { orderBy: { date: "desc" }, include: { driver: { select: { fullName: true } } } },
    },
  });
  if (!v) notFound();
  const today = riyadhToday();
  const since = new Date(today.getTime() - 90 * DAY_MS);
  const edit = can(user, "admin-affairs", "EDIT");
  const accounts = can(user, "accounts", "EDIT");
  const [driver, drivers, otherExp] = await Promise.all([
    currentDriver(v.assetId),
    edit ? db.employee.findMany({ where: { status: { not: "TERMINATED" } }, select: { id: true, fullName: true }, orderBy: { fullName: "asc" } }) : [],
    db.expense.aggregate({ where: { assetId: v.assetId, date: { gte: since }, vehicleLog: null }, _sum: { amount: true } }),
  ]);
  const s = serviceDue(v, today);
  const recentLogs = v.logs.filter((l) => l.date >= since);
  const cost90 = recentLogs.reduce((a, l) => a + Number(l.amount), 0) + Number(otherExp._sum.amount ?? 0);
  const km90 = v.trips.filter((t) => t.date >= since).reduce((a, t) => a + (t.endKm - t.startKm), 0);
  const economy = fuelEconomy(v.logs.filter((l) => l.kind === "FUEL").map((l) => ({ odometer: l.odometer, liters: l.liters ? Number(l.liters) : null })));
  const unposted = v.logs.filter((l) => !l.expenseId);

  return (
    <div className="space-y-6">
      <PageHeader title={`${v.plate} — ${v.make} ${v.model}${v.year ? ` ${v.year}` : ""}`} subtitle={`${FUEL_LABELS[v.fuelType]}${v.color ? ` · ${v.color}` : ""}`}
        crumbs={[{ label: "الشؤون الإدارية" }, { label: "أسطول السيارات", href: "/admin-affairs/fleet" }, { label: v.plate }]}
        actions={<Link href={`/admin-affairs/assets/${v.asset.id}`} prefetch={false} className="btn-secondary">العهدة والأصل</Link>} />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4"><p className="text-xs text-neutral-500">السائق (صاحب العهدة)</p><p className="mt-1 font-semibold">{driver?.fullName ?? "بلا سائق"}</p>{!driver && edit && <Link href={`/admin-affairs/assets/${v.asset.id}`} className="text-xs link">تسليم السيارة لسائق</Link>}</div>
        <div className="card p-4"><p className="text-xs text-neutral-500">العداد</p><p className="mt-1 text-xl font-bold tabular-nums">{v.odometer.toLocaleString("en")} كم</p></div>
        <div className="card p-4">
          <p className="text-xs text-neutral-500">الصيانة الدورية</p>
          {s.unknown ? <p className="mt-1 text-sm text-neutral-500">سجّل آخر صيانة لحساب الموعد</p> : (
            <p className={`mt-1 text-sm font-semibold ${s.overdue ? "text-red-700" : s.soon ? "text-amber-700" : "text-emerald-700"}`}>
              {s.overdue ? "متأخرة" : s.soon ? "قريبة" : "منتظمة"}
              <span className="block text-xs font-normal text-neutral-600">{[s.dueKm !== null ? `عند ${s.dueKm.toLocaleString("en")} كم` : "", s.dueDate ? `أو ${formatDate(s.dueDate)}` : ""].filter(Boolean).join(" ")}</span>
            </p>
          )}
        </div>
        <div className="card p-4"><p className="text-xs text-neutral-500">الوثائق</p><div className="mt-1"><DocChips v={v} today={today} /></div>{v.insurer && <p className="mt-1 text-xs text-neutral-500">التأمين: {v.insurer}{v.policyNo ? ` — ${v.policyNo}` : ""}</p>}</div>
      </div>
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <div className="card p-4"><p className="text-xs text-neutral-500">التكلفة (90 يوماً)</p><p className="mt-1 font-bold tabular-nums">{formatSAR(cost90)}</p></div>
        <div className="card p-4"><p className="text-xs text-neutral-500">المسافة بالمشاوير (90 يوماً)</p><p className="mt-1 font-bold tabular-nums">{km90.toLocaleString("en")} كم</p></div>
        <div className="card p-4"><p className="text-xs text-neutral-500">تكلفة الكيلومتر</p><p className="mt-1 font-bold tabular-nums">{costPerKm(cost90, km90) ?? "—"}{costPerKm(cost90, km90) !== null ? " ر.س" : ""}</p></div>
        <div className="card p-4"><p className="text-xs text-neutral-500">استهلاك الوقود</p><p className="mt-1 font-bold tabular-nums">{economy ? `${economy} كم/لتر` : "—"}</p></div>
      </div>

      {(edit || driver?.userId === user.id) && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Collapsible label="تسجيل مشوار"><ActionForm action={addTrip} submitLabel="حفظ المشوار"><TripFields vehicleId={v.id} odometer={v.odometer} drivers={edit ? drivers : undefined} /></ActionForm></Collapsible>
          <Collapsible label="تسجيل وقود أو صيانة"><ActionForm action={addLog} submitLabel="حفظ"><LogFields vehicleId={v.id} /></ActionForm></Collapsible>
        </div>
      )}

      <section className="card p-0">
        <h2 className="flex items-center justify-between p-4 text-base font-bold">الوقود والصيانة {unposted.length > 0 && <span className="rounded-full bg-gold-100 px-2.5 py-0.5 text-xs font-normal text-navy-900">{unposted.length} غير مرحّل للحسابات</span>}</h2>
        <ul className="divide-y divide-neutral-100">
          {v.logs.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span className="w-24 text-xs text-neutral-500">{formatDate(l.date)}</span>
              <span className="w-24 font-semibold">{LOG_LABELS[l.kind]}</span>
              <span className="min-w-0 flex-1 text-xs text-neutral-600">{[l.liters ? `${Number(l.liters)} لتر` : "", l.odometer ? `${l.odometer.toLocaleString("en")} كم` : "", l.vendor, l.driver?.fullName, l.notes].filter(Boolean).join(" · ")}
                {l.receipts.map((r) => <a key={r.id} href={`/api/files/${r.id}`} target="_blank" className="ms-2 link">الإيصال</a>)}
              </span>
              <span className="tabular-nums font-semibold">{formatSAR(Number(l.amount))}</span>
              {l.expenseId ? <Link href={`/accounts/expenses/${l.expenseId}`} prefetch={false} className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-800">مرحّل</Link>
                : accounts ? (
                  <ActionForm action={postLogExpense} submitLabel="ترحيل للمصروفات" resetOnSuccess={false} className="flex items-center gap-1">
                    <input type="hidden" name="id" value={l.id} />
                    <select name="method" aria-label="طريقة الدفع" defaultValue="CASH" className="input !w-28 !py-1 text-xs">
                      <option value="CASH">نقداً</option><option value="CARD">بطاقة</option><option value="BANK_TRANSFER">تحويل</option><option value="OTHER">أخرى</option>
                    </select>
                  </ActionForm>
                ) : <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-600">غير مرحّل</span>}
              {!l.expenseId && edit && <form action={deleteLog}><input type="hidden" name="id" value={l.id} /><button className="text-xs text-red-700 hover:underline">حذف</button></form>}
            </li>
          ))}
          {v.logs.length === 0 && <li className="p-6 text-center text-sm text-neutral-500">لا توجد سجلات بعد.</li>}
        </ul>
      </section>

      <section className="card p-0">
        <h2 className="p-4 text-base font-bold">المشاوير</h2>
        <ul className="divide-y divide-neutral-100">
          {v.trips.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span className="w-24 text-xs text-neutral-500">{formatDate(t.date)}</span>
              <span className="min-w-0 flex-1">{t.purpose}{t.transaction && <Link href={`/requests/all/${t.transaction.id}`} prefetch={false} className="ms-2 text-xs link"><span dir="ltr">{txNumber(t.transaction.number)}</span></Link>}</span>
              <span className="text-xs text-neutral-600">{t.driver.fullName}</span>
              <span className="tabular-nums text-xs">{t.startKm.toLocaleString("en")} ← {t.endKm.toLocaleString("en")} <b>({(t.endKm - t.startKm).toLocaleString("en")} كم)</b></span>
            </li>
          ))}
          {v.trips.length === 0 && <li className="p-6 text-center text-sm text-neutral-500">لا توجد مشاوير مسجلة.</li>}
        </ul>
      </section>

      <section className="card p-0">
        <h2 className="p-4 text-base font-bold">المخالفات والحوادث</h2>
        <ul className="divide-y divide-neutral-100">
          {v.incidents.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span className="w-24 text-xs text-neutral-500">{formatDate(i.date)}</span>
              <span className="w-28 font-semibold">{INCIDENT_LABELS[i.kind]}</span>
              <span className="min-w-0 flex-1 text-xs text-neutral-700">{i.description}{i.reference ? ` — ${i.reference}` : ""}<span className="block text-neutral-500">{i.driver ? `السائق: ${i.driver.fullName}` : "السائق غير محدد"}{i.settleNote ? ` · ${i.settleNote}` : ""}</span></span>
              {i.amount !== null && <span className="tabular-nums font-semibold">{formatSAR(Number(i.amount))}</span>}
              {i.status === "SETTLED" ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-800">مُقفلة</span>
                : edit ? (
                  <ActionForm action={settleIncident} submitLabel="إقفال" resetOnSuccess={false} className="flex items-center gap-1">
                    <input type="hidden" name="id" value={i.id} />
                    <input name="settleNote" placeholder="مثل: سُددت من السائق" aria-label="ملاحظة الإقفال" className="input !w-48 !py-1 text-xs" />
                  </ActionForm>
                ) : <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] text-rose-700">مفتوحة</span>}
            </li>
          ))}
          {v.incidents.length === 0 && <li className="p-6 text-center text-sm text-neutral-500">لا توجد مخالفات أو حوادث.</li>}
        </ul>
        {edit && (
          <div className="border-t border-neutral-100 p-4">
            <Collapsible label="تسجيل مخالفة أو حادث">
              <ActionForm action={addIncident} submitLabel="تسجيل" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <input type="hidden" name="vehicleId" value={v.id} />
                <Field label="النوع"><select name="kind" className="input" defaultValue="VIOLATION">{Object.entries(INCIDENT_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                <Field label="التاريخ"><DateField name="date" required /></Field>
                <Field label="المبلغ (ر.س)"><input name="amount" inputMode="decimal" className="input" /></Field>
                <Field label="السائق">
                  <select name="driverId" defaultValue="" className="input">
                    <option value="">تلقائي: من كان يقود في ذلك اليوم</option>
                    {drivers.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
                  </select>
                </Field>
                <Field label="رقم المخالفة / تقرير نجم"><input name="reference" maxLength={60} dir="ltr" className="input" /></Field>
                <Field label="الوصف"><input name="description" required maxLength={500} className="input" /></Field>
              </ActionForm>
            </Collapsible>
          </div>
        )}
      </section>

      {edit && (
        <Collapsible label="تعديل بيانات السيارة">
          <ActionForm action={updateVehicle} submitLabel="حفظ" resetOnSuccess={false}><VehicleFields v={v} /></ActionForm>
        </Collapsible>
      )}
    </div>
  );
}
