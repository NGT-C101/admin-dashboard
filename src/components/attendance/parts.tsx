// مكونات قسم الحضور والانصراف المشتركة
import type { AttRequestStatus } from "@prisma/client";
import { Briefcase, Fingerprint, Laptop, Timer, X } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import { cancelAttRequest, decideAttRequest, submitCorrection, submitMission, submitOvertime } from "@/app/(dashboard)/attendance/actions";
import { ATT_STATUS_LABELS, ATT_STATUS_STYLES } from "@/lib/attendance-requests";
import { MISSION_LABELS, STATE_STYLE, type DayState } from "@/lib/attendance";
import { formatDate, formatDateTime } from "@/lib/format";
import { dateKey, minutesText, riyadhHM } from "@/lib/time";

export const SOURCE_LABELS: Record<string, string> = { SELF: "المنصة", MANUAL: "تعديل يدوي", CORRECTION: "تصحيح معتمد", DEVICE: "جهاز البصمة" };

export function StateBadge({ st }: { st: DayState }) {
  const extra = st.kind === "present" && st.mission ? ` · ${MISSION_LABELS[st.mission.kind]}` : "";
  return <Badge className={STATE_STYLE[st.kind]}>{st.label}{extra}</Badge>;
}

// ===== نماذج الطلبات (للموظف نفسه، أو نيابةً عنه لمسؤول الحضور) =====
function EmployeeSelect({ employees }: { employees?: { id: string; fullName: string }[] }) {
  if (!employees) return null;
  return (
    <Field label="الموظف *">
      <select name="employeeId" required defaultValue="" className="input">
        <option value="" disabled>اختر الموظف</option>
        {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
      </select>
    </Field>
  );
}

export function CorrectionForm({ employees, today }: { employees?: { id: string; fullName: string }[]; today: string }) {
  return (
    <ActionForm action={submitCorrection} submitLabel="إرسال طلب التصحيح">
      <FieldGrid>
        <EmployeeSelect employees={employees} />
        <Field label="اليوم *"><DateField name="date" defaultValue={today} required /></Field>
        <Field label="وقت الحضور الصحيح"><input type="time" name="checkIn" className="input" /></Field>
        <Field label="وقت الانصراف الصحيح"><input type="time" name="checkOut" className="input" /></Field>
        <Field label="السبب *" wide><input name="reason" required placeholder="مثال: نسيت تسجيل الانصراف" className="input" /></Field>
      </FieldGrid>
      <p className="text-xs text-neutral-500">اترك الحقل فارغاً إذا كان مسجّلاً بشكل صحيح. يعتمد الطلب المدير المباشر أو مسؤول الحضور.</p>
    </ActionForm>
  );
}

export function MissionForm({ employees, today }: { employees?: { id: string; fullName: string }[]; today: string }) {
  return (
    <ActionForm action={submitMission} submitLabel="إرسال الطلب">
      <FieldGrid>
        <EmployeeSelect employees={employees} />
        <Field label="النوع *">
          <select name="kind" defaultValue="MISSION" className="input">
            <option value="MISSION">مأمورية / عمل ميداني (مراجعة جهة، زيارة عميل)</option>
            <option value="REMOTE">عمل عن بُعد</option>
          </select>
        </Field>
        <Field label="من *"><DateField name="startDate" defaultValue={today} required /></Field>
        <Field label="إلى *"><DateField name="endDate" defaultValue={today} required /></Field>
        <Field label="من الساعة (لجزء من اليوم)"><input type="time" name="startTime" className="input" /></Field>
        <Field label="إلى الساعة"><input type="time" name="endTime" className="input" /></Field>
        <Field label="الجهة أو المكان"><input name="place" placeholder="مثال: مكتب العمل — فرع الرياض" className="input" /></Field>
        <Field label="الغرض *"><input name="purpose" required placeholder="مثال: مراجعة نقل كفالة لعميل" className="input" /></Field>
      </FieldGrid>
      <p className="text-xs text-neutral-500">أيام المأمورية المعتمدة لا تُحتسب غياباً. وإذا حُدِّد وقت لجزء من اليوم يُعفى الموظف من التأخير أو الانصراف المبكر الذي تغطيه.</p>
    </ActionForm>
  );
}

export function OvertimeForm({ employees, today }: { employees?: { id: string; fullName: string }[]; today: string }) {
  return (
    <ActionForm action={submitOvertime} submitLabel="إرسال طلب العمل الإضافي">
      <FieldGrid>
        <EmployeeSelect employees={employees} />
        <Field label="اليوم *"><DateField name="date" defaultValue={today} required /></Field>
        <Field label="المدة *">
          <div className="flex items-center gap-2">
            <input type="number" name="hours" min={0} max={16} defaultValue={1} className="input w-20" aria-label="الساعات" /> ساعة
            <input type="number" name="mins" min={0} max={59} defaultValue={0} className="input w-20" aria-label="الدقائق" /> دقيقة
          </div>
        </Field>
        <Field label="السبب *"><input name="reason" required placeholder="مثال: إنهاء ملفات عميل قبل موعد الجهة" className="input" /></Field>
      </FieldGrid>
    </ActionForm>
  );
}

// ===== عرض الطلبات =====
export type ReqRow = {
  kind: "correction" | "mission" | "overtime";
  id: string; number: number; status: AttRequestStatus; createdAt: Date;
  employee: { id: string; fullName: string };
  title: string; details: string; reason: string;
  decidedBy?: { name: string } | null; decisionNote?: string | null; decidedAt?: Date | null;
  minutes?: number; canDecide?: boolean; canCancel?: boolean;
};
const KIND_META = {
  correction: { label: "تصحيح بصمة", icon: Fingerprint, cls: "bg-indigo-50 text-indigo-700" },
  mission: { label: "مأمورية", icon: Briefcase, cls: "bg-amber-50 text-amber-700" },
  overtime: { label: "عمل إضافي", icon: Timer, cls: "bg-emerald-50 text-emerald-700" },
} as const;

export function RequestCard({ r, showEmployee = true }: { r: ReqRow; showEmployee?: boolean }) {
  const meta = KIND_META[r.kind];
  const Icon = r.title.startsWith("عمل عن بُعد") ? Laptop : meta.icon;
  return (
    <li className="p-4">
      <div className="flex flex-wrap items-start gap-3">
        <span className={`size-10 shrink-0 rounded-xl flex items-center justify-center ${meta.cls}`} aria-hidden="true"><Icon size={18} /></span>
        <div className="flex-1 min-w-48">
          <div className="flex flex-wrap items-center gap-2">
            {showEmployee && <b className="text-navy-900">{r.employee.fullName}</b>}
            <span className="text-sm font-semibold">{r.title}</span>
            <Badge className={ATT_STATUS_STYLES[r.status]}>{ATT_STATUS_LABELS[r.status]}</Badge>
          </div>
          <p className="mt-1 text-sm text-neutral-700">{r.details}</p>
          <p className="text-sm text-neutral-600">السبب: {r.reason}</p>
          <p className="mt-1 text-xs text-neutral-400">طلب رقم {r.number} · {formatDateTime(r.createdAt)}
            {r.decidedBy && ` · ${r.status === "APPROVED" ? "اعتمده" : "رفضه"} ${r.decidedBy.name}`}{r.decisionNote ? `: ${r.decisionNote}` : ""}</p>
        </div>
        {r.canCancel && r.status === "PENDING" && (
          <form action={cancelAttRequest}>
            <input type="hidden" name="kind" value={r.kind} /><input type="hidden" name="id" value={r.id} />
            <button className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-rose-600 hover:bg-rose-50"><X size={13} /> إلغاء الطلب</button>
          </form>
        )}
      </div>
      {r.canDecide && r.status === "PENDING" && (
        <ActionForm action={decideAttRequest} submitLabel="تنفيذ القرار" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-neutral-50 p-3">
          <input type="hidden" name="kind" value={r.kind} /><input type="hidden" name="id" value={r.id} />
          <select name="decision" defaultValue="APPROVED" className="input w-auto" aria-label="القرار">
            <option value="APPROVED">اعتماد</option>
            <option value="REJECTED">رفض</option>
          </select>
          {r.kind === "overtime" && r.minutes !== undefined && (
            <span className="flex items-center gap-1 text-sm">المعتمد:
              <input type="number" name="hours" min={0} max={16} defaultValue={Math.floor(r.minutes / 60)} className="input w-16 !py-1.5" aria-label="ساعات" /> س
              <input type="number" name="mins" min={0} max={59} defaultValue={r.minutes % 60} className="input w-16 !py-1.5" aria-label="دقائق" /> د
            </span>
          )}
          <input name="note" placeholder="ملاحظة (إلزامية عند الرفض)" className="input flex-1 min-w-48" />
        </ActionForm>
      )}
    </li>
  );
}

// تحويل سجلات قاعدة البيانات لصفوف العرض
type Base = { id: string; number: number; status: AttRequestStatus; createdAt: Date; reason?: string; purpose?: string; decisionNote: string | null;
  decidedAt: Date | null; decidedBy: { name: string } | null; employee: { id: string; fullName: string } };
export function correctionRow(c: Base & { date: Date; checkIn: Date | null; checkOut: Date | null; reason: string }): ReqRow {
  return {
    ...c, kind: "correction", title: `تصحيح بصمة — ${formatDate(c.date)}`, reason: c.reason,
    details: [c.checkIn && `الحضور ${riyadhHM(c.checkIn)}`, c.checkOut && `الانصراف ${riyadhHM(c.checkOut)}`].filter(Boolean).join(" · "),
  };
}
export function missionRow(m: Base & { kind: "MISSION" | "REMOTE"; startDate: Date; endDate: Date; startTime: string | null; endTime: string | null; place: string | null; purpose: string }): ReqRow {
  const range = dateKey(m.startDate) === dateKey(m.endDate) ? formatDate(m.startDate) : `${formatDate(m.startDate)} – ${formatDate(m.endDate)}`;
  return {
    ...m, kind: "mission", title: `${MISSION_LABELS[m.kind]} — ${range}`, reason: m.purpose,
    details: [m.startTime && `من ${m.startTime} إلى ${m.endTime ?? "نهاية الدوام"}`, m.place].filter(Boolean).join(" · ") || "يوم كامل",
  };
}
export function overtimeRow(o: Base & { date: Date; minutes: number; approvedMinutes: number | null; reason: string }): ReqRow {
  return {
    ...o, kind: "overtime", title: `عمل إضافي — ${formatDate(o.date)}`, reason: o.reason, minutes: o.minutes,
    details: `المطلوب ${minutesText(o.minutes)}${o.approvedMinutes !== null && o.approvedMinutes !== o.minutes ? ` · المعتمد ${minutesText(o.approvedMinutes)}` : ""}`,
  };
}

// ===== رسم توزيع أوقات الوصول (كل 15 دقيقة) =====
export function ArrivalChart({ times, start, grace }: { times: string[]; start: string; grace: number }) {
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const s = toMin(start);
  const from = s - 60, to = s + 120, step = 15;
  const buckets = Array.from({ length: (to - from) / step }, (_, i) => ({ at: from + i * step, n: 0 }));
  let before = 0, after = 0;
  for (const t of times) {
    const m = toMin(t);
    if (m < from) before++;
    else if (m >= to) after++;
    else buckets[Math.floor((m - from) / step)].n++;
  }
  const max = Math.max(1, ...buckets.map((b) => b.n));
  const W = 560, H = 150, pb = 22, bw = W / buckets.length;
  const x = (min: number) => W - ((min - from) / (to - from)) * W; // الأقدم يميناً
  const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return (
    <figure className="card p-4">
      <figcaption className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">توزيع أوقات الوصول اليوم</span>
        <span className="flex items-center gap-3 text-xs text-neutral-500">
          <span className="flex items-center gap-1"><span className="inline-block size-2.5 rounded-sm bg-emerald-500" /> في الموعد</span>
          <span className="flex items-center gap-1"><span className="inline-block size-2.5 rounded-sm bg-amber-500" /> متأخر</span>
          {before > 0 && <span>قبل {hm(from)}: {before}</span>}{after > 0 && <span>بعد {hm(to)}: {after}</span>}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" direction="ltr" role="img" aria-label="توزيع أوقات الوصول">
        <rect x={x(s + grace)} y={0} width={x(s) - x(s + grace)} height={H - pb} className="fill-amber-100/60" />
        {buckets.map((b, i) => {
          const h = (b.n / max) * (H - pb - 14);
          const late = b.at >= s + grace;
          return (
            <g key={i}>
              <rect style={{ animationDelay: `${i * 25}ms` }} x={W - (i + 1) * bw + 3} y={H - pb - h} width={bw - 6} height={h} rx={3} className={`fx-bar ${late ? "fill-amber-500" : "fill-emerald-500"}`}>
                <title>{`${hm(b.at)}–${hm(b.at + step)}: ${b.n}`}</title>
              </rect>
              {b.n > 0 && <text x={W - (i + 0.5) * bw} y={H - pb - h - 3} textAnchor="middle" className="fill-neutral-600 text-[10px]">{b.n}</text>}
              {i % 2 === 0 && i > 0 && <text x={W - i * bw} y={H - 6} textAnchor="middle" className="fill-neutral-400 text-[10px]">{hm(b.at)}</text>}
            </g>
          );
        })}
        <line x1={x(s)} x2={x(s)} y1={0} y2={H - pb} className="stroke-navy-800" strokeWidth={1.5} strokeDasharray="4 3" />
        <text x={x(s) - 4} y={11} textAnchor="end" className="fill-navy-800 text-[10px] font-semibold">بداية الدوام {start}</text>
        <line x1={0} x2={W} y1={H - pb} y2={H - pb} className="stroke-neutral-200" />
      </svg>
      {times.length === 0 && <p className="text-center text-sm text-neutral-500">لا توجد تسجيلات حضور بعد.</p>}
    </figure>
  );
}

// حلقة نسبة الحضور
export function Ring({ value, label }: { value: number | null; label: string }) {
  const r = 34, c = 2 * Math.PI * r, v = value ?? 0;
  const color = v >= 95 ? "#10B981" : v >= 85 ? "#D4A548" : "#E11D48";
  return (
    <div className="flex items-center gap-3">
      <svg viewBox="0 0 84 84" className="size-20 -rotate-90" aria-hidden="true">
        <circle cx="42" cy="42" r={r} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="8" />
        <circle className="fx-ring" cx="42" cy="42" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} />
      </svg>
      <div><div className="stat-value text-3xl text-white">{value === null ? "—" : `${value}%`}</div><div className="text-xs text-navy-200">{label}</div></div>
    </div>
  );
}

export const kpiTile = (label: string, value: React.ReactNode, cls = "text-white", hint?: string) => (
  <div key={label} className="card-dark p-4">
    <div className={`stat-value text-2xl ${cls}`}>{value}</div>
    <div className="text-xs text-navy-200">{label}</div>
    {hint && <div className="text-[11px] text-navy-300 mt-0.5">{hint}</div>}
  </div>
);

