import type { CandidateStage, JobOpening } from "@prisma/client";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import { EMPLOYMENT_TYPES, SOURCE_LABELS, STAGE } from "@/lib/recruitment";
import { dateKey } from "@/lib/time";

type Opt = { id: string; name: string };
export type UnitOpt = { id: string; name: string; section: { name: string } };

export function StageChip({ s }: { s: CandidateStage }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs ${STAGE[s].cls}`}>{STAGE[s].label}</span>;
}

export function JobFields({ job, units, users }: { job?: JobOpening | null; units: UnitOpt[]; users: Opt[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {job && <input type="hidden" name="id" value={job.id} />}
      <Field label="المسمى الوظيفي *"><input name="title" required minLength={3} maxLength={120} defaultValue={job?.title} className="input" /></Field>
      <Field label="الإدارة">
        <select name="orgUnitId" defaultValue={job?.orgUnitId ?? ""} className="input">
          <option value="">— غير محددة —</option>
          {units.map((u) => <option key={u.id} value={u.id}>{u.section.name} — {u.name}</option>)}
        </select>
      </Field>
      <Field label="مدير التوظيف">
        <select name="hiringManagerId" defaultValue={job?.hiringManagerId ?? ""} className="input">
          <option value="">— الموارد البشرية —</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </Field>
      <Field label="نوع التوظيف">
        <select name="employmentType" defaultValue={job?.employmentType ?? "FULL_TIME"} className="input">
          {Object.entries(EMPLOYMENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <Field label="عدد الشواغر"><input name="headcount" type="number" min={1} max={50} defaultValue={job?.headcount ?? 1} className="input" /></Field>
      <Field label="الموقع"><input name="location" maxLength={120} defaultValue={job?.location ?? ""} placeholder="الرياض — مقر الشركة" className="input" /></Field>
      <Field label="الموعد المستهدف لشغلها"><DateField name="targetDate" defaultValue={job?.targetDate ? dateKey(job.targetDate) : ""} /></Field>
      <Field label="وصف الوظيفة والمهام *" wide><textarea name="description" required minLength={20} maxLength={5000} rows={4} defaultValue={job?.description} className="input" /></Field>
      <Field label="المتطلبات والمؤهلات" wide><textarea name="requirements" maxLength={5000} rows={3} defaultValue={job?.requirements ?? ""} className="input" /></Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-3">
        <input type="checkbox" name="published" defaultChecked={job?.published ?? false} className="size-4 accent-brand-600" />
        <span><b>نشر في صفحة الوظائف العامة</b> — يتقدّم المرشحون مباشرة ويُرفقون سيرهم الذاتية</span>
      </label>
    </div>
  );
}

export function CandidateFields({ jobId, users }: { jobId: string; users: Opt[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <input type="hidden" name="jobId" value={jobId} />
      <Field label="الاسم الكامل *"><input name="fullName" required minLength={3} maxLength={100} className="input" /></Field>
      <Field label="الجوال *"><input name="phone" required dir="ltr" inputMode="tel" maxLength={20} placeholder="05xxxxxxxx" className="input" /></Field>
      <Field label="البريد الإلكتروني"><input name="email" type="email" dir="ltr" maxLength={120} className="input" /></Field>
      <Field label="المسمى الحالي"><input name="currentTitle" maxLength={120} className="input" /></Field>
      <Field label="سنوات الخبرة"><input name="yearsExp" type="number" min={0} max={60} className="input" /></Field>
      <Field label="مدة الإشعار (أيام)"><input name="noticeDays" type="number" min={0} max={365} className="input" /></Field>
      <Field label="الجنسية"><input name="nationality" maxLength={60} className="input" /></Field>
      <Field label="المدينة"><input name="city" maxLength={60} className="input" /></Field>
      <Field label="المصدر">
        <select name="source" defaultValue="OTHER" className="input">{Object.entries(SOURCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </Field>
      <Field label="رشّحه (عند ترشيح موظف)">
        <select name="referredById" defaultValue="" className="input"><option value="">—</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
      </Field>
      <Field label="السيرة الذاتية (PDF أو صورة)"><input type="file" name="files" multiple accept="application/pdf,image/jpeg,image/png,image/webp" className="input" /></Field>
      <Field label="نبذة / ملاحظات" wide><textarea name="coverNote" rows={2} maxLength={2000} className="input" /></Field>
    </div>
  );
}
