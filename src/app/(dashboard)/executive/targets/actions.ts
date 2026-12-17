"use server";

import type { UnitMetric } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { METRICS } from "@/lib/unit-targets";

const MONTH = /^\d{4}-\d{2}$/;

// حفظ مستهدفات الشهر: الخانة الفارغة تحذف المستهدف
export async function saveTargets(_prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const month = String(fd.get("month") ?? "");
  if (!MONTH.test(month)) return { error: "الشهر غير صالح" };
  const units = await db.orgUnit.findMany({ select: { id: true } });
  const ops = [];
  let set = 0;
  for (const u of units) for (const m of METRICS) {
    const raw = String(fd.get(`t_${u.id}_${m}`) ?? "").trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/,/g, "");
    const key = { unitId_month_metric: { unitId: u.id, month, metric: m as UnitMetric } };
    if (!raw) { ops.push(db.unitTarget.deleteMany({ where: { unitId: u.id, month, metric: m } })); continue; }
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(raw) || Number(raw) <= 0) return { error: "المستهدف رقم موجب" };
    if (m !== "REVENUE" && !Number.isInteger(Number(raw))) return { error: "مستهدف المعاملات عدد صحيح" };
    set++;
    ops.push(db.unitTarget.upsert({ where: key, create: { ...key.unitId_month_metric, target: raw, setById: admin.id }, update: { target: raw, setById: admin.id } }));
  }
  await db.$transaction(ops);
  await audit({ action: "حفظ مستهدفات الإدارات", userId: admin.id, userName: admin.name, model: "UnitTarget", note: `${month} · ${set} مستهدف` });
  revalidatePath("/executive/targets");
  return { success: `حُفظت ${set} مستهدفات لشهر ${month}` };
}

// نسخ مستهدفات الشهر السابق للأشهر التي لا مستهدف لها
export async function copyPrevTargets(fd: FormData) {
  const admin = await requireAdmin();
  const month = String(fd.get("month") ?? "");
  if (!MONTH.test(month)) return;
  const [y, m] = month.split("-").map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const rows = await db.unitTarget.findMany({ where: { month: prev }, select: { unitId: true, metric: true, target: true } });
  if (rows.length) await db.unitTarget.createMany({ data: rows.map((r) => ({ ...r, month, setById: admin.id })), skipDuplicates: true });
  revalidatePath("/executive/targets");
}
