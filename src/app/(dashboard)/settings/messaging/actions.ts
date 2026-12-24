"use server";

// إعدادات التواصل مع العملاء (مدير النظام فقط): تشغيل الرسائل الأوتوماتيكية + رسالة تجربة لكل قناة
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import type { FormState } from "@/lib/forms";
import { msgSettings, saveMsgSettings, sendEmail, sendSms, sendWhatsApp } from "@/lib/messaging";

export async function saveMessaging(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const cur = await msgSettings();
  await saveMsgSettings({
    ...cur,
    txDone: fd.get("txDone") === "on",
    invoiceDue: fd.get("invoiceDue") === "on",
    renewal: fd.get("renewal") === "on",
    monthlyEmail: fd.get("monthlyEmail") === "on",
    clientChannel: fd.get("clientChannel") === "SMS" ? "SMS" : "WHATSAPP",
  });
  revalidatePath("/settings/messaging");
  return { success: "تم حفظ الإعدادات" };
}

export async function sendTestMessage(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const channel = String(fd.get("channel") ?? ""), to = String(fd.get("to") ?? "").trim();
  if (!to) return { error: channel === "EMAIL" ? "اكتب الإيميل" : "اكتب رقم الجوال" };
  const m = { kind: "TEST" as const, actorId: user.id };
  const r = channel === "EMAIL"
    ? await sendEmail(to, "رسالة تجربة من المنصة", { title: "الإيميل يعمل ✓", lines: ["هذه رسالة تجربة من المنصة للتأكد من إعدادات الإيميل.", "لو وصلتك، فكل شيء جاهز لإرسال الفواتير وكشوف الحساب والتقرير الشهري."] }, m)
    : channel === "WHATSAPP" ? await sendWhatsApp(to, "TEST", [], m)
    : channel === "SMS" ? await sendSms(to, "رسالة تجربة من المنصة — الرسائل النصية تعمل.", m)
    : { ok: false as const, error: "قناة غير معروفة" };
  revalidatePath("/settings/messaging");
  return r.ok ? { success: "تم الإرسال — تأكد من وصولها" } : { error: `لم تُرسل: ${r.error}` };
}
