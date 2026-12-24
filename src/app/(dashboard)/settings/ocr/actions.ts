"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import type { FormState } from "@/lib/forms";
import { saveOcrSettings } from "@/lib/ocr";

// التفعيل يحتاج تأكيداً صريحاً بالموافقة على الاستثناء، ويُسجَّل من وافق ومتى
export async function saveOcr(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const enable = fd.get("enabled") === "on";
  if (enable && fd.get("approve") !== "on") return { error: "يرجى تأكيد الموافقة على الاستثناء أولاً" };
  await saveOcrSettings(enable ? { enabled: true, approvedBy: user.name, approvedAt: new Date().toISOString() } : { enabled: false });
  revalidatePath("/settings/ocr");
  return { success: enable ? "تم تفعيل قراءة المستندات" : "تم إيقاف قراءة المستندات" };
}
