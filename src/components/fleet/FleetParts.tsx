// أجزاء أسطول السيارات المشتركة: حقول السيارة، شارات الوثائق، نماذج الرحلة والسجل
import type { Vehicle } from "@prisma/client";
import DateField from "@/components/ui/DateField";
import FilePicker from "@/components/ui/FilePicker";
import { Field } from "@/components/ui/Field";
import { DOCS, DOC_STYLES, FUEL_LABELS, LOG_LABELS, daysTo, docState } from "@/lib/fleet";
import { formatDate } from "@/lib/format";
import { dateKey } from "@/lib/time";

const dk = (d: Date | null | undefined) => (d ? dateKey(d) : undefined);

export function VehicleFields({ v }: { v?: Vehicle }) {
  return (
    <div className="space-y-4">
      {v && <input type="hidden" name="id" value={v.id} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="رقم اللوحة"><input name="plate" defaultValue={v?.plate} required maxLength={20} placeholder="أ ب ج 1234" className="input" /></Field>
        <Field label="الشركة المصنعة"><input name="make" defaultValue={v?.make} required maxLength={60} placeholder="تويوتا" className="input" /></Field>
        <Field label="الطراز"><input name="model" defaultValue={v?.model} required maxLength={60} placeholder="كامري" className="input" /></Field>
        <Field label="سنة الصنع"><input name="year" type="number" min={1980} max={2100} defaultValue={v?.year ?? ""} className="input" /></Field>
        <Field label="اللون"><input name="color" defaultValue={v?.color ?? ""} maxLength={30} className="input" /></Field>
        <Field label="رقم الهيكل"><input name="vin" defaultValue={v?.vin ?? ""} maxLength={30} dir="ltr" className="input" /></Field>
        <Field label="الوقود">
          <select name="fuelType" defaultValue={v?.fuelType ?? "PETROL91"} className="input">
            {Object.entries(FUEL_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="قراءة العداد (كم)"><input name="odometer" type="number" min={0} defaultValue={v?.odometer ?? ""} className="input" /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="انتهاء الاستمارة"><DateField name="registrationExpiry" defaultValue={dk(v?.registrationExpiry)} /></Field>
        <Field label="انتهاء التأمين"><DateField name="insuranceExpiry" defaultValue={dk(v?.insuranceExpiry)} /></Field>
        <Field label="شركة التأمين"><input name="insurer" defaultValue={v?.insurer ?? ""} maxLength={80} className="input" /></Field>
        <Field label="رقم الوثيقة"><input name="policyNo" defaultValue={v?.policyNo ?? ""} maxLength={60} dir="ltr" className="input" /></Field>
        <Field label="انتهاء الفحص الدوري"><DateField name="inspectionExpiry" defaultValue={dk(v?.inspectionExpiry)} /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="صيانة كل (كم)"><input name="serviceEveryKm" type="number" min={0} defaultValue={v ? (v.serviceEveryKm ?? "") : 5000} className="input" /></Field>
        <Field label="أو كل (أشهر)"><input name="serviceEveryMonths" type="number" min={0} max={24} defaultValue={v ? (v.serviceEveryMonths ?? "") : 6} className="input" /></Field>
        <Field label="آخر صيانة (كم)"><input name="lastServiceKm" type="number" min={0} defaultValue={v?.lastServiceKm ?? ""} className="input" /></Field>
        <Field label="تاريخ آخر صيانة"><DateField name="lastServiceDate" defaultValue={dk(v?.lastServiceDate)} /></Field>
      </div>
    </div>
  );
}

export function DocChips({ v, today }: { v: Pick<Vehicle, "registrationExpiry" | "insuranceExpiry" | "inspectionExpiry">; today: Date }) {
  return (
    <div className="flex flex-wrap gap-1">
      {DOCS.map((d) => {
        const exp = v[d.key];
        const st = docState(exp, today);
        return (
          <span key={d.key} className={`rounded-full px-2 py-0.5 text-[11px] ${DOC_STYLES[st]}`} title={exp ? formatDate(exp) : "غير مسجّل"}>
            {d.label}{st === "expired" ? " منتهية" : st === "soon" ? ` بعد ${daysTo(exp!, today)} يوماً` : st === "missing" ? " —" : ""}
          </span>
        );
      })}
    </div>
  );
}

export function TripFields({ vehicleId, odometer, drivers }: { vehicleId: string; odometer: number; drivers?: { id: string; fullName: string }[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <input type="hidden" name="vehicleId" value={vehicleId} />
      <Field label="التاريخ"><DateField name="date" defaultValue={dateKey(new Date())} /></Field>
      <Field label="العداد عند الانطلاق"><input name="startKm" type="number" min={0} required defaultValue={odometer || ""} className="input" /></Field>
      <Field label="العداد عند العودة"><input name="endKm" type="number" min={0} required className="input" /></Field>
      <Field label="الغرض" wide><input name="purpose" required maxLength={200} placeholder="مراجعة وزارة الموارد البشرية" className="input" /></Field>
      <Field label="رقم المعاملة (اختياري)"><input name="transactionNo" maxLength={30} placeholder="NGT2026-00001" dir="ltr" className="input" /></Field>
      {drivers && (
        <Field label="السائق">
          <select name="driverId" defaultValue="" className="input">
            <option value="">صاحب العهدة الحالي</option>
            {drivers.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
          </select>
        </Field>
      )}
    </div>
  );
}

export function LogFields({ vehicleId }: { vehicleId: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <input type="hidden" name="vehicleId" value={vehicleId} />
      <Field label="النوع">
        <select name="kind" defaultValue="FUEL" className="input">
          {Object.entries(LOG_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Field>
      <Field label="التاريخ"><DateField name="date" defaultValue={dateKey(new Date())} /></Field>
      <Field label="المبلغ (ر.س)"><input name="amount" inputMode="decimal" required className="input" /></Field>
      <Field label="اللترات (للوقود)"><input name="liters" inputMode="decimal" className="input" /></Field>
      <Field label="قراءة العداد"><input name="odometer" type="number" min={0} className="input" /></Field>
      <Field label="المحطة / الورشة"><input name="vendor" maxLength={100} className="input" /></Field>
      <Field label="ملاحظات"><input name="notes" maxLength={300} className="input" /></Field>
      <Field label="الإيصال (اختياري)"><FilePicker name="receipt" accept="application/pdf,image/jpeg,image/png,image/webp" label="إرفاق الإيصال" /></Field>
    </div>
  );
}
