"use server";

// تجاهل فرصة بيع تلقائية مؤقتاً
import { revalidatePath } from "next/cache";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";

export async function dismissOpportunity(fd: FormData) {
  const user = await requireSection("clients", "EDIT");
  const key = String(fd.get("key") ?? "").slice(0, 120);
  const days = Math.min(365, Math.max(1, Number(fd.get("days")) || 30));
  if (!key) return;
  const until = new Date(Date.now() + days * 86400000);
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 200) || null;
  await db.opportunityDismissal.upsert({ where: { key }, create: { key, until, reason, byId: user.id }, update: { until, reason, byId: user.id } });
  revalidatePath("/clients/opportunities");
}
