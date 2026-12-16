"use server";

// حوافز الموظفين: الإعدادات، واعتماد حافز الشهر لكل موظف (يُضاف لمسير ذلك الشهر)
import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { type IncentiveSettings, computeIncentives, saveIncentiveSettings, snapshot } from "@/lib/incentives";
import { notify } from "@/lib/notifications";
import { formatSAR } from "@/lib/format";

const toNum = (v: FormDataEntryValue | null, def = 0) => {
  const s = String(v ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[,\s]/g, "");
  if (!s) return def;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};
const reval = () => { revalidatePath("/employees/incentives"); revalidatePath("/employees/payroll"); revalidatePath("/me"); };

/** المسير المعتمد يقفل حوافز شهره */
async function locked(month: string) {
  const run = await db.payrollRun.findUnique({ where: { month }, select: { status: true } });
  return !!run && run.status !== "DRAFT";
}

export async function saveIncentiveSettingsAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("employees", "MANAGE");
  const services: Record<string, number> = {};
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith("svc:")) continue;
    const n = toNum(v, NaN);
    if (String(v).trim() === "") continue;
    if (!Number.isFinite(n) || n < 0) return { error: "مبالغ الخدمات أرقام موجبة" };
    services[k.slice(4)] = n;
  }
  const s: IncentiveSettings = {
    enabled: fd.get("enabled") === "on",
    txFlat: toNum(fd.get("txFlat")), txPercent: toNum(fd.get("txPercent")), services,
    lateFactor: toNum(fd.get("lateFactor"), 50), collectionPercent: toNum(fd.get("collectionPercent")),
    ratingBonus: toNum(fd.get("ratingBonus")), ratingMin: toNum(fd.get("ratingMin"), 4.5), ratingCount: Math.round(toNum(fd.get("ratingCount"), 3)), cap: toNum(fd.get("cap")),
    complaintHold: fd.get("complaintHold") === "on",
    surveyBonus: toNum(fd.get("surveyBonus")), surveyMin: toNum(fd.get("surveyMin"), 4.5), surveyCount: Math.round(toNum(fd.get("surveyCount"), 2)),
  };
  const nums = [s.txFlat, s.txPercent, s.lateFactor, s.collectionPercent, s.ratingBonus, s.ratingMin, s.ratingCount, s.cap, s.surveyBonus, s.surveyMin, s.surveyCount];
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return { error: "كل القيم أرقام موجبة" };
  if (s.txPercent > 100 || s.collectionPercent > 100 || s.lateFactor > 100) return { error: "النسب لا تتجاوز 100%" };
  if (s.ratingMin > 5 || s.surveyMin > 5) return { error: "متوسط التقييم والرضا من 5" };
  await saveIncentiveSettings(s);
  reval();
  return { success: "حُفظت قواعد الحوافز" };
}

/** اعتماد حافز موظف (بالمبلغ المحسوب أو مبلغ معدَّل مع السبب) */
export async function approveIncentive(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("employees", "MANAGE");
  const month = String(fd.get("month") ?? ""), employeeId = String(fd.get("employeeId") ?? "");
  if (!/^\d{4}-\d{2}$/.test(month)) return { error: "الشهر غير صحيح" };
  if (await locked(month)) return { error: "مسير هذا الشهر معتمد — أرجعه لمسودة أولاً" };
  const row = (await computeIncentives(month)).find((r) => r.employeeId === employeeId);
  if (!row) return { error: "الموظف غير مستحق في هذا الشهر" };
  const amount = toNum(fd.get("amount"), row.total);
  if (!Number.isFinite(amount) || amount < 0) return { error: "المبلغ رقم موجب" };
  const note = String(fd.get("note") ?? "").trim() || null;
  if (Math.abs(amount - row.total) >= 0.01 && (!note || note.length < 3)) return { error: "اكتب سبب تعديل المبلغ عن المحسوب" };
  const data = { computed: row.total, amount, details: snapshot(row), note, approvedById: user.id, approvedAt: new Date() };
  await db.incentiveAward.upsert({ where: { month_employeeId: { month, employeeId } }, update: data, create: { month, employeeId, ...data } });
  if (row.userId && amount > 0) await notify({ to: [row.userId], kind: "HR", title: `اعتُمد حافز ${month}: ${formatSAR(amount)}`, body: "يُضاف إلى مسير رواتب الشهر.", href: "/me" }).catch(() => {});
  reval();
  return { success: `اعتُمد حافز ${row.name}: ${formatSAR(amount)}` };
}

/** اعتماد كل الحوافز المحسوبة (> 0) غير المعتمدة بعد */
export async function approveAllIncentives(fd: FormData) {
  const user = await requireSection("employees", "MANAGE");
  const month = String(fd.get("month") ?? "");
  if (!/^\d{4}-\d{2}$/.test(month) || (await locked(month))) return;
  const [rows, done] = await Promise.all([computeIncentives(month), db.incentiveAward.findMany({ where: { month }, select: { employeeId: true } })]);
  const have = new Set(done.map((d) => d.employeeId));
  for (const r of rows.filter((x) => x.total > 0 && !have.has(x.employeeId))) {
    await db.incentiveAward.create({ data: { month, employeeId: r.employeeId, computed: r.total, amount: r.total, details: snapshot(r), approvedById: user.id } });
    if (r.userId) await notify({ to: [r.userId], kind: "HR", title: `اعتُمد حافز ${month}: ${formatSAR(r.total)}`, body: "يُضاف إلى مسير رواتب الشهر.", href: "/me" }).catch(() => {});
  }
  reval();
}

export async function cancelIncentive(fd: FormData) {
  await requireSection("employees", "MANAGE");
  const id = String(fd.get("id") ?? "");
  const a = await db.incentiveAward.findUnique({ where: { id } });
  if (!a || (await locked(a.month))) return;
  await db.incentiveAward.delete({ where: { id } });
  reval();
}
