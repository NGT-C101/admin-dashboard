"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { saveExecutiveViewers } from "@/lib/executive";
import type { FormState } from "@/lib/forms";

// مدير النظام يحدد من يرى لوحة الإدارة التنفيذية
export async function saveViewers(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  await saveExecutiveViewers(fd.getAll("viewer").map(String).filter(Boolean));
  revalidatePath("/executive");
  return { success: "حُفظت قائمة المطّلعين" };
}
