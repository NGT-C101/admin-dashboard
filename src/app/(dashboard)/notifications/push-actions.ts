"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { NotificationKind } from "@prisma/client";
import type { FormState } from "@/lib/forms";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { KIND_LABELS } from "@/lib/notifications";
import { isPushEndpoint, rememberOrigin, sendPush, vapidKeys } from "@/lib/push";

const MAX_DEVICES = 10;

export async function pushPublicKey() {
  await requireUser();
  return (await vapidKeys()).publicKey;
}

const Sub = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
  device: z.string().max(120).optional(),
});

// حفظ اشتراك هذا الجهاز (لو كان الجهاز مسجلاً لمستخدم آخر يُنقل لصاحب الجلسة الحالية)
export async function savePushSubscription(input: unknown): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser();
  const p = Sub.safeParse(input);
  if (!p.success || !isPushEndpoint(p.data.endpoint)) return { ok: false, error: "تعذّر تفعيل الإشعارات على هذا الجهاز" };
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (host) await rememberOrigin(`https://${host}`);
  const { endpoint, keys, device } = p.data;
  await db.pushSubscription.upsert({
    where: { endpoint },
    update: { userId: user.id, sessionId: user.sid ?? null, p256dh: keys.p256dh, auth: keys.auth, device: device ?? null },
    create: { userId: user.id, sessionId: user.sid ?? null, endpoint, p256dh: keys.p256dh, auth: keys.auth, device: device ?? null },
  });
  // حد أقصى للأجهزة: يُحذف الأقدم
  const extra = await db.pushSubscription.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, skip: MAX_DEVICES, select: { id: true } });
  if (extra.length) await db.pushSubscription.deleteMany({ where: { id: { in: extra.map((e) => e.id) } } });
  revalidatePath("/notifications/mobile");
  return { ok: true };
}

export async function removePushSubscription(endpoint: string) {
  const user = await requireUser({ allowPasswordChange: true });
  await db.pushSubscription.deleteMany({ where: { endpoint: String(endpoint).slice(0, 1000), userId: user.id } });
  revalidatePath("/notifications/mobile");
}

export async function removePushDevice(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const r = await db.pushSubscription.deleteMany({ where: { id: String(fd.get("id") ?? ""), userId: user.id } });
  revalidatePath("/notifications/mobile");
  return r.count ? { success: "أُوقفت الإشعارات على هذا الجهاز" } : { error: "الجهاز غير موجود" };
}

export async function sendTestPush(): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  const r = await sendPush([user.id], "ANNOUNCEMENT", "/notifications/mobile", { force: true, text: "هذا إشعار تجريبي — إشعارات الجوال تعمل على جهازك." });
  if (r.sent > 0) return { ok: true, message: `أُرسل الإشعار التجريبي إلى ${r.sent === 1 ? "جهازك" : `${r.sent} أجهزة`}.` };
  return { ok: false, message: "لا يوجد جهاز مفعّل لاستقبال الإشعارات. فعّلها من هذا الجهاز أولاً." };
}

// تفضيلات الإشعارات: الأنواع المكتومة ووقت الهدوء الليلي
export async function savePushPrefs(_p: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const all = Object.keys(KIND_LABELS) as NotificationKind[];
  const on = new Set(fd.getAll("kind").map(String));
  const muted = all.filter((k) => k !== "SECURITY" && !on.has(k)); // تنبيهات الأمان لا تُكتم
  await db.user.update({ where: { id: user.id }, data: { pushMuted: muted, pushQuiet: fd.get("quiet") === "on" } });
  revalidatePath("/notifications/mobile");
  return { success: "حُفظت التفضيلات" };
}
