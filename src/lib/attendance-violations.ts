import "server-only";
// مقترحات المخالفات من سجل الحضور: تأخر متكرر أو غياب دون إذن خلال الشهر الجاري.
// مجرد اقتراح للمدير أو الموارد البشرية: لا تُسجَّل مخالفة ولا يُخصم شيء إلا بتسجيلها يدوياً ثم قرار مستقل.
import { attendanceData } from "@/lib/attendance";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { DAY_MS } from "@/lib/time";

export const LATE_SUGGEST_COUNT = 3;
export type AttSuggestion = {
  employeeId: string; name: string; kind: "late" | "absent"; days: { date: Date; minutes: number }[];
  typeId: string | null; reported: boolean;
};

const lateBucket = (m: number) => (m <= 15 ? 0 : m <= 30 ? 1 : m <= 60 ? 2 : 3);

export async function attendanceSuggestions(employees: { id: string; fullName: string; hireDate: Date }[], today: Date): Promise<AttSuggestion[]> {
  if (!employees.length) return [];
  const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const until = new Date(today.getTime() - DAY_MS); // حتى أمس: اليوم لم يكتمل
  if (until < from) return [];
  const [data, types, existing] = await Promise.all([
    attendanceData(employees.map((e) => e.id), from, until),
    db.violationType.findMany({ where: { category: "ATTENDANCE", active: true }, orderBy: { order: "asc" }, select: { id: true, name: true } }),
    db.violation.findMany({
      where: { employeeId: { in: employees.map((e) => e.id) }, occurredAt: { gte: from }, status: { not: "CANCELLED" }, type: { category: "ATTENDANCE" } },
      select: { employeeId: true, type: { select: { name: true } } },
    }),
  ]);
  const lateTypes = types.filter((t) => t.name.startsWith("التأخر عن موعد الحضور"));
  const absentType = types.find((t) => t.name.startsWith("الغياب")) ?? null;
  const out: AttSuggestion[] = [];
  for (const e of employees) {
    const late: AttSuggestion["days"] = [], absent: AttSuggestion["days"] = [];
    let present = 0;
    for (let t = from.getTime(); t <= until.getTime(); t += DAY_MS) {
      const st = data.state(e, new Date(t));
      if (st.kind === "present") present++;
      if (st.kind === "present" && st.late > 0) late.push({ date: new Date(t), minutes: st.late });
      else if (st.kind === "absent") absent.push({ date: new Date(t), minutes: 0 });
    }
    const mine = existing.filter((v) => v.employeeId === e.id);
    if (late.length >= LATE_SUGGEST_COUNT) {
      const worst = Math.max(...late.map((d) => d.minutes));
      out.push({ employeeId: e.id, name: e.fullName, kind: "late", days: late, typeId: lateTypes[lateBucket(worst)]?.id ?? lateTypes[0]?.id ?? null, reported: mine.some((v) => v.type.name.startsWith("التأخر")) });
    }
    // الغياب يُقترح فقط لمن يبصم فعلاً هذا الشهر (من لا سجل له غالباً غير مشمول بالبصمة)
    if (absent.length && present > 0) out.push({ employeeId: e.id, name: e.fullName, kind: "absent", days: absent, typeId: absentType?.id ?? null, reported: mine.some((v) => v.type.name.startsWith("الغياب")) });
  }
  return out.sort((a, b) => Number(a.reported) - Number(b.reported) || b.days.length - a.days.length);
}

export function suggestionText(s: AttSuggestion) {
  const list = s.days.map((d) => (s.kind === "late" ? `${formatDate(d.date)} (${d.minutes} دقيقة)` : formatDate(d.date))).join("، ");
  return s.kind === "late"
    ? `تأخر عن موعد الحضور ${s.days.length} ${s.days.length <= 10 ? "مرات" : "مرة"} خلال الشهر دون إذن مسجَّل: ${list}. (من سجل الحضور والانصراف)`
    : `غياب دون إذن أو إجازة معتمدة ${s.days.length === 1 ? "يوماً واحداً" : `${s.days.length} ${s.days.length <= 10 ? "أيام" : "يوماً"}`}: ${list}. (من سجل الحضور والانصراف)`;
}
