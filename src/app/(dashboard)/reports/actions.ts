"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { canUseSource, configQuery, parseConfig, sourceOf } from "@/lib/report-builder";

// حفظ التقرير الحالي باسم (لي فقط أو مشترك مع من له صلاحية المصدر)
export async function saveReport(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  if (name.length < 2) return { error: "اكتب اسماً للتقرير" };
  const q = new URLSearchParams(String(fd.get("query") ?? ""));
  const source = sourceOf(q.get("src") ?? "");
  if (!source || !canUseSource(user, source)) return { error: "لا تملك صلاحية هذا المصدر" };
  const cfg = parseConfig(Object.fromEntries(q.entries()), source);
  const mine = await db.savedReport.count({ where: { createdById: user.id } });
  if (mine >= 50) return { error: "بلغت الحد الأقصى للتقارير المحفوظة (50)" };
  const r = await db.savedReport.create({
    data: { name, source: source.key, config: { q: configQuery(cfg) }, shared: fd.get("shared") === "on", createdById: user.id },
  });
  revalidatePath("/reports");
  redirect(`/reports?${configQuery(cfg)}&r=${r.id}`);
}

export async function deleteReport(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  await db.savedReport.deleteMany({ where: { id, ...(user.isAdmin ? {} : { createdById: user.id }) } });
  revalidatePath("/reports");
  redirect("/reports");
}

export async function toggleShareReport(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  const r = await db.savedReport.findFirst({ where: { id, createdById: user.id }, select: { shared: true } });
  if (r) await db.savedReport.update({ where: { id }, data: { shared: !r.shared } });
  revalidatePath("/reports");
}
