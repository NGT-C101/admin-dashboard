"use server";

// إعدادات «اسأل فوزي» (مدير النظام فقط)
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { MAX_INSTRUCTIONS, saveFawziSettings } from "@/lib/fawzi-settings";
import { type FormState, firstError } from "@/lib/forms";

const schema = z.object({
  enabled: z.literal("on").optional(),
  dataAccess: z.literal("on").optional(),
  morningBrief: z.literal("on").optional(),
  dailyLimit: z.coerce.number().int("يرجى إدخال رقم صحيح").min(1, "أقل حد طلب واحد").max(500, "أقصى حد 500 طلب"),
  monthlyCapSar: z.coerce.number().min(0, "السقف لا يكون سالباً").max(1_000_000, "السقف كبير جداً").default(0),
  instructions: z.string().trim().max(MAX_INSTRUCTIONS, `التعليمات أطول من ${MAX_INSTRUCTIONS} حرف`).default(""),
});

export async function saveFawzi(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin(); // الحفظ في AppMeta يُسجَّل في سجل التدقيق تلقائياً
  const p = schema.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: firstError(p.error) };
  await saveFawziSettings({ enabled: !!p.data.enabled, dataAccess: !!p.data.dataAccess, morningBrief: !!p.data.morningBrief, dailyLimit: p.data.dailyLimit, monthlyCapSar: p.data.monthlyCapSar, instructions: p.data.instructions });
  revalidatePath("/", "layout");
  return { success: "تم حفظ إعدادات فوزي" };
}
