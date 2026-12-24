"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { baseDb } from "@/lib/db";

// «تم الحل»: تُغلق المجموعة، ولو تكرر الخطأ بعدها تُفتح تلقائياً
export async function resolveError(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (id === "all") await baseDb.errorGroup.updateMany({ where: { resolvedAt: null }, data: { resolvedAt: new Date() } });
  else if (id) await baseDb.errorGroup.update({ where: { id }, data: { resolvedAt: new Date() } }).catch(() => null);
  revalidatePath("/settings/errors");
}
