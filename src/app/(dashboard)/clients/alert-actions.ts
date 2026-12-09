"use server";

// التنبيه المثبّت على العميل (يظهر في ملفه وشركاته ومعاملاته)
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FormState, firstError } from "@/lib/forms";

const schema = z.object({
  clientId: z.string().min(1),
  alertNote: z.string().trim().max(500, "التنبيه أطول من المسموح").optional().transform((v) => v || null),
  alertLevel: z.enum(["INFO", "WARNING", "DANGER"]).default("WARNING"),
});

export async function saveClientAlert(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("clients", "EDIT");
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: firstError(p.error) };
  const { clientId, alertNote, alertLevel } = p.data;
  await db.client.update({ where: { id: clientId }, data: { alertNote, alertLevel: alertNote ? alertLevel : null, alertUpdatedAt: alertNote ? new Date() : null } });
  revalidatePath(`/clients/directory/${clientId}`);
  return { success: alertNote ? "تم تثبيت التنبيه" : "تمت إزالة التنبيه" };
}
