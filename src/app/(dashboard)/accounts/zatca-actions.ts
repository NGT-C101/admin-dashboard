"use server";

// الربط مع منصة «فاتورة» (المرحلة الثانية): الإعدادات، ربط الجهاز، إعادة إرسال المعلّق
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSection } from "@/lib/auth";
import { type FormState, firstError } from "@/lib/forms";
import { activeDevice, getZatcaSettings, onboardDevice, retryPending, saveZatcaSettings } from "@/lib/zatca";

const PAGE = "/accounts/invoices/zatca";

const schema = z.object({
  env: z.enum(["sandbox", "simulation", "production"]),
  branchName: z.string().trim().min(1, "يرجى إدخال اسم الفرع").max(100),
  industry: z.string().trim().min(1, "يرجى إدخال النشاط").max(100),
  street: z.string().trim().min(1, "يرجى إدخال اسم الشارع").max(100),
  building: z.string().trim().regex(/^\d{4}$/, "رقم المبنى 4 أرقام"),
  district: z.string().trim().min(1, "يرجى إدخال الحي").max(100),
  city: z.string().trim().min(1, "يرجى إدخال المدينة").max(60),
  postal: z.string().trim().regex(/^\d{5}$/, "الرمز البريدي 5 أرقام"),
  additional: z.string().trim().max(10),
});

export async function saveZatcaSettingsAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireSection("accounts", "MANAGE");
  const parsed = schema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const enabled = fd.get("enabled") === "on";
  if (enabled && !(await activeDevice(parsed.data.env))) return { error: "اربط جهاز الفوترة في هذه البيئة أولاً، ثم فعّل الاعتماد عند الإصدار" };
  await saveZatcaSettings({ ...parsed.data, enabled });
  revalidatePath(PAGE);
  return { success: enabled ? "تم الحفظ — كل فاتورة وإشعار دائن يصدر من الآن يُرسل لمنصة «فاتورة» للاعتماد" : "تم حفظ الإعدادات" };
}

export async function onboardAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireSection("accounts", "MANAGE");
  const otp = String(fd.get("otp") ?? "").trim();
  const r = await onboardDevice(otp, user.id);
  revalidatePath(PAGE);
  const steps = r.steps.length ? ` (${r.steps.join(" ← ")})` : "";
  return r.ok ? { success: r.message + steps } : { error: r.message + steps };
}

export async function retryAllAction(): Promise<FormState> {
  await requireSection("accounts", "MANAGE");
  if (!(await getZatcaSettings()).enabled) return { error: "الاعتماد عند الإصدار غير مفعّل" };
  const r = await retryPending();
  revalidatePath(PAGE);
  revalidatePath("/accounts/invoices");
  if (!r.tried) return { success: "لا توجد مستندات بانتظار الاعتماد" };
  return { success: `أُعيد إرسال ${r.tried}: اعتُمد ${r.cleared}${r.rejected ? `، ورُفض ${r.rejected}` : ""}${r.tried - r.cleared - r.rejected ? `، وبقي ${r.tried - r.cleared - r.rejected} معلّقاً` : ""}` };
}
