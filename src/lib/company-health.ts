// صحة المنشأة والرادار الحكومي: يُحسب من الالتزامات النظامية للشركة ووثائق عمالتها (بلا ذكاء اصطناعي)
import type { CompanyCompliance } from "@prisma/client";
import { type ItemState, companyItems, complianceScore } from "@/lib/compliance";

export type AxisKey = "licenses" | "tax" | "saudization" | "wages" | "insurance";
export type Level = "green" | "yellow" | "red" | "gray";

export const AXES: { key: AxisKey; label: string; hint: string }[] = [
  { key: "licenses", label: "التراخيص", hint: "السجل التجاري، البلدية، الدفاع المدني، الغرفة، العنوان الوطني والتراخيص الأخرى" },
  { key: "tax", label: "الالتزام الضريبي", hint: "شهادة الزكاة والتسجيل في ضريبة القيمة المضافة" },
  { key: "saudization", label: "التوطين", hint: "شهادة السعودة، رخص العمل وإقامات العمالة" },
  { key: "wages", label: "حماية الأجور", hint: "آخر رفع لملف الرواتب على مُدد (شهرياً)" },
  { key: "insurance", label: "التأمينات", hint: "شهادة التأمينات الاجتماعية والتأمين الطبي للعمالة" },
];

const AXIS_OF: Record<string, AxisKey> = {
  CR: "licenses", MUNICIPAL: "licenses", CIVIL_DEFENSE: "licenses", CHAMBER: "licenses", NATIONAL_ADDRESS: "licenses", OTHER: "licenses",
  ZAKAT: "tax", VAT: "tax", SAUDIZATION: "saudization", WAGE_PROTECTION: "wages", GOSI: "insurance",
};

/** أحمر: منتهٍ أو أقل من 30 يوماً · أصفر: أقل من 90 يوماً · أخضر: سليم · رمادي: غير مسجّل */
export const RED_DAYS = 30;
export const YELLOW_DAYS = 90;
/** حماية الأجور: الرفع شهري — بعد 35 يوماً من آخر رفع يصبح متأخراً، وبعد 60 مخالفة */
const WAGE_LATE = 35;
const WAGE_VIOLATION = 60;

export const LEVEL_LABELS: Record<Level, string> = { green: "سليم", yellow: "يحتاج متابعة", red: "عاجل", gray: "غير مسجّل" };
export const LEVEL_COLORS: Record<Level, string> = { green: "#34d399", yellow: "#fbbf24", red: "#fb7185", gray: "#94a3b8" };

export type HealthItem = {
  key: string; axis: AxisKey; title: string; state: ItemState; level: Level;
  days: number | null; expiryDate: Date | null; note: string | null;
  /** مفتاح تعديل البند في الالتزامات النظامية، أو null لوثائق العمالة */
  editKey: string | null; recordId: string | null; number: string | null;
  workers?: { total: number; expired: number; soon: number };
  violations: number;
};

type Worker = { iqamaExpiry: Date | null; workPermitExpiry: Date | null; insuranceExpiry: Date | null };
const DAY = 86400000;
const daysTo = (d: Date, today: Date) => Math.round((d.getTime() - today.getTime()) / DAY);

export function levelOf(state: ItemState, days: number | null): Level | null {
  if (state === "na") return null;
  if (state === "missing") return "gray";
  if (state === "expired") return "red";
  if (days == null) return state === "soon" ? "yellow" : "green";
  return days < RED_DAYS ? "red" : days < YELLOW_DAYS ? "yellow" : "green";
}
const RANK: Record<Level, number> = { red: 3, yellow: 2, gray: 1, green: 0 };
export const worst = (ls: Level[]): Level | null => (ls.length ? ls.reduce((a, b) => (RANK[b] > RANK[a] ? b : a)) : null);

function workerItem(key: string, axis: AxisKey, title: string, dates: (Date | null)[], today: Date): HealthItem | null {
  const ds = dates.filter((d): d is Date => !!d);
  if (!ds.length) return null;
  const days = ds.map((d) => daysTo(d, today));
  const expired = days.filter((n) => n < 0).length;
  const soon = days.filter((n) => n >= 0 && n < YELLOW_DAYS).length;
  const min = Math.min(...days);
  const state: ItemState = expired ? "expired" : min <= 30 ? "soon" : "ok";
  const note = expired ? `${expired} من ${ds.length} منتهية` : soon ? `${soon} من ${ds.length} تنتهي خلال 90 يوماً` : `${ds.length} سارية`;
  return {
    key, axis, title, state, level: levelOf(state, min)!, days: min, expiryDate: new Date(today.getTime() + min * DAY), note,
    editKey: null, recordId: null, number: null, workers: { total: ds.length, expired, soon }, violations: expired,
  };
}

export function companyHealth(company: { crExpiry: Date | null; crNumber: string | null }, records: CompanyCompliance[], workers: Worker[], today: Date) {
  const items: HealthItem[] = [];
  for (const it of companyItems(company, records, today)) {
    const axis = AXIS_OF[it.kind ?? "CR"] ?? "licenses";
    let state = it.state;
    let days = it.view?.expiryDate ? daysTo(it.view.expiryDate, today) : null;
    let note: string | null = null;
    let level = levelOf(state, days);
    if (it.key === "WAGE_PROTECTION" && it.record && !it.record.notApplicable) {
      if (it.record.issueDate) {
        const since = -daysTo(it.record.issueDate, today);
        state = since > WAGE_VIOLATION ? "expired" : since > WAGE_LATE ? "soon" : "ok";
        level = state === "expired" ? "red" : state === "soon" ? "yellow" : "green";
        days = null;
        note = `آخر رفع للرواتب منذ ${since} ${since === 1 ? "يوم" : since <= 10 ? "أيام" : "يوماً"}`;
      } else note = "سجّل تاريخ آخر رفع للرواتب";
    }
    if (!level) continue;
    items.push({
      key: it.key, axis, title: it.title, state, level, days, expiryDate: it.view?.expiryDate ?? null, note,
      editKey: it.key, recordId: it.record?.id ?? null, number: it.view?.number ?? null, violations: state === "expired" ? 1 : 0,
    });
  }
  const w = [
    workerItem("W_PERMIT", "saudization", "رخص العمل للعمالة", workers.map((x) => x.workPermitExpiry), today),
    workerItem("W_IQAMA", "saudization", "إقامات العمالة", workers.map((x) => x.iqamaExpiry), today),
    workerItem("W_INS", "insurance", "التأمين الطبي للعمالة", workers.map((x) => x.insuranceExpiry), today),
  ].filter((x): x is HealthItem => !!x);
  items.push(...w);

  const axes = AXES.map((a) => {
    const its = items.filter((i) => i.axis === a.key);
    return { ...a, items: its, score: complianceScore(its.map((i) => i.state)), level: worst(its.map((i) => i.level)) ?? ("gray" as Level) };
  });

  // التقويم: كل تاريخ انتهاء في الاثني عشر شهراً القادمة (بنود الشركة + كل وثيقة عامل على حدة)
  const dates: { d: Date; level: Level }[] = [];
  for (const i of items) if (i.expiryDate && !i.workers) dates.push({ d: i.expiryDate, level: i.level });
  for (const x of workers) for (const d of [x.iqamaExpiry, x.workPermitExpiry, x.insuranceExpiry]) if (d) dates.push({ d, level: levelOf(daysTo(d, today) < 0 ? "expired" : "ok", daysTo(d, today))! });
  const months = Array.from({ length: 12 }, (_, k) => {
    const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + k, 1));
    const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + k + 1, 1));
    const ds = dates.filter((x) => x.d >= (k === 0 ? today : start) && x.d < end);
    return { start, count: ds.length, level: worst(ds.map((x) => x.level)) };
  });

  const counted = items.filter((i) => i.state !== "na");
  return {
    items,
    axes,
    months,
    score: complianceScore(counted.map((i) => i.state)),
    upcoming: items.filter((i) => i.days != null && i.days >= 0 && i.days < YELLOW_DAYS).length,
    alerts: items.filter((i) => i.level !== "green").length,
    high: items.filter((i) => i.level === "red").length,
    violations: items.reduce((n, i) => n + i.violations, 0),
    actions: items.filter((i) => i.level !== "green").sort((a, b) => RANK[b.level] - RANK[a.level] || (a.days ?? 1e9) - (b.days ?? 1e9)),
  };
}
