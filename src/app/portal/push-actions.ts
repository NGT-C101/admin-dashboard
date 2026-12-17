"use server";

// تطبيق العملاء: تفعيل إشعارات الجوال من بوابة العميل (بالرمز السري، بلا تسجيل دخول)
import { z } from "zod";
import { portalClient } from "@/lib/client-portal";
import { db } from "@/lib/db";
import { isPushEndpoint, tokenHash, vapidKeys } from "@/lib/push";
import { portalLang } from "@/lib/portal-i18n";

const MAX_DEVICES = 5;
const Sub = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
  device: z.string().max(60).optional(),
});

export async function portalPushKey(token: string): Promise<string | null> {
  if (!(await portalClient(token))) return null;
  return (await vapidKeys()).publicKey;
}

export async function portalSavePush(token: string, raw: unknown): Promise<{ ok: boolean; error?: string }> {
  const en = (await portalLang()) === "en";
  const client = await portalClient(token);
  if (!client) return { ok: false, error: en ? "This link is invalid or has been deactivated." : "الرابط غير صالح أو أُوقف." };
  const p = Sub.safeParse(raw);
  if (!p.success || !isPushEndpoint(p.data.endpoint)) return { ok: false, error: en ? "Could not enable notifications on this device." : "تعذّر تفعيل الإشعارات على هذا الجهاز." };
  const hash = tokenHash(token);
  const existing = await db.clientPushSubscription.findUnique({ where: { endpoint: p.data.endpoint } });
  if (!existing) {
    const count = await db.clientPushSubscription.count({ where: { clientId: client.id, tokenHash: hash } });
    if (count >= MAX_DEVICES) return { ok: false, error: en ? `Maximum ${MAX_DEVICES} devices. Our team can remove earlier devices if needed.` : `الحد الأقصى ${MAX_DEVICES} أجهزة. يمكن لفريقنا إلغاء الأجهزة السابقة عند الحاجة.` };
  }
  const data = { clientId: client.id, tokenHash: hash, p256dh: p.data.keys.p256dh, auth: p.data.keys.auth, device: p.data.device ?? null };
  await db.clientPushSubscription.upsert({ where: { endpoint: p.data.endpoint }, create: { endpoint: p.data.endpoint, ...data }, update: data });
  return { ok: true };
}

export async function portalRemovePush(token: string, endpoint: string): Promise<void> {
  const client = await portalClient(token);
  if (!client || typeof endpoint !== "string") return;
  await db.clientPushSubscription.deleteMany({ where: { clientId: client.id, endpoint } });
}
