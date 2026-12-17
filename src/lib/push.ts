// إشعارات الجوال (Web Push) لتطبيق NGT المثبّت.
// الخصوصية: النص المرسل إلى الجوال عام دائماً (نوع الإشعار فقط) ولا يحوي اسم عميل أو مبلغاً،
// لأنه يظهر على شاشة القفل ويمر عبر خوادم Apple/Google. التفاصيل تُفتح داخل المنصة بعد الدخول.
import "server-only";
import { createHash } from "node:crypto";
import webpush from "web-push";
import type { NotificationKind } from "@prisma/client";
import { db } from "./db";

const KEYS_META = "push_vapid";
const ORIGIN_META = "push_origin";

export const PUSH_KIND_TEXT: Record<NotificationKind, string> = {
  TRANSACTION: "لديك تحديث جديد في المعاملات",
  LETTER: "لديك تحديث جديد في الصادر والوارد",
  PURCHASE: "لديك تحديث جديد في المشتريات",
  CUSTODY: "لديك تحديث جديد في الأصول والعُهد",
  LEAVE: "لديك تحديث جديد في الإجازات والأذونات",
  ATTENDANCE: "لديك تحديث جديد في الحضور والانصراف",
  HR: "لديك تحديث جديد في الموارد البشرية",
  CLIENT: "لديك تحديث جديد في العملاء",
  ANNOUNCEMENT: "إعلان داخلي جديد",
  PR: "لديك تحديث جديد في العلاقات العامة",
  ACCOUNTS: "لديك تحديث جديد في الحسابات",
  SECURITY: "تنبيه أمني على حسابك",
  OFFICE: "لديك تحديث جديد في القاعات والمستلزمات",
  MANAGEMENT: "لديك تحديث جديد في الإدارة التنفيذية",
  TASK: "لديك تحديث جديد في مهامك",
  KNOWLEDGE: "لديك تحديث جديد في قاعدة المعرفة",
  CHAT: "رسالة جديدة من زميل",
};

type Keys = { publicKey: string; privateKey: string };
let cached: Keys | null = null;

// مفاتيح VAPID: من متغيرات البيئة إن وُجدت، وإلا تُولَّد مرة واحدة وتُحفظ في قاعدة البيانات (على الخادم فقط)
export async function vapidKeys(): Promise<Keys> {
  if (cached) return cached;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    cached = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    return cached;
  }
  const row = await db.appMeta.findUnique({ where: { key: KEYS_META } });
  if (row) { cached = JSON.parse(row.value) as Keys; return cached; }
  const k = webpush.generateVAPIDKeys();
  await db.appMeta.upsert({ where: { key: KEYS_META }, update: {}, create: { key: KEYS_META, value: JSON.stringify(k) } });
  const saved = await db.appMeta.findUnique({ where: { key: KEYS_META } }); // عند تزامن طلبين يُعتمد المحفوظ
  cached = JSON.parse(saved!.value) as Keys;
  return cached;
}

// عنوان المنصة يُستخدم معرّفاً لمرسل الإشعارات (يُحفظ من أول اشتراك)
export async function rememberOrigin(origin: string) {
  if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin)) return;
  await db.appMeta.upsert({ where: { key: ORIGIN_META }, update: { value: origin }, create: { key: ORIGIN_META, value: origin } });
}

function quietNow(at = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Riyadh" }).format(at));
  return h >= 22 || h < 7;
}

// خدمات الإشعارات المعروفة فقط (الخادم يرسل طلباً إلى عنوان الاشتراك، فلا يُقبل أي عنوان آخر)
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /(^|\.)push\.apple\.com$/, /\.notify\.windows\.com$/];
export function isPushEndpoint(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.port && PUSH_HOSTS.some((r) => r.test(u.hostname));
  } catch { return false; }
}

export type PushResult = { sent: number; failed: number; removed: number };

type Sub = { id: string; endpoint: string; p256dh: string; auth: string };
type Delivery<S extends Sub> = { subs: S[]; payload: (s: S) => object; urgent?: boolean; sent: (s: S) => Promise<unknown>; gone: (s: S) => Promise<unknown> };

// الإرسال الفعلي لمجموعة اشتراكات (للموظفين أو للعملاء)، وحذف ما انتهى منها
async function deliver<S extends Sub>({ subs, payload, urgent, sent, gone }: Delivery<S>): Promise<PushResult> {
  const res: PushResult = { sent: 0, failed: 0, removed: 0 };
  if (subs.length === 0) return res;
  const [keys, origin] = await Promise.all([vapidKeys(), db.appMeta.findUnique({ where: { key: ORIGIN_META } })]);
  const subject = origin?.value ?? "mailto:no-reply@example.com";
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload(s)), {
        vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey },
        TTL: 60 * 60 * 24, urgency: urgent ? "high" : "normal", timeout: 10_000,
      });
      res.sent++;
      await sent(s).catch(() => {});
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { // الاشتراك انتهى (حُذف التطبيق أو أُلغي الإذن)
        await gone(s).catch(() => {});
        res.removed++;
      } else {
        res.failed++;
        console.error("push failed", code ?? (e as Error).message);
      }
    }
  }));
  return res;
}

// يرسل إشعار جوال عاماً لكل جهاز مشترك للمستخدمين المعنيين، مع احترام تفضيلاتهم.
export async function sendPush(userIds: string[], kind: NotificationKind, href: string, opts: { force?: boolean; text?: string } = {}): Promise<PushResult> {
  if (userIds.length === 0) return { sent: 0, failed: 0, removed: 0 };
  const quiet = !opts.force && kind !== "SECURITY" && quietNow();
  const subs = await db.pushSubscription.findMany({
    where: {
      userId: { in: userIds },
      OR: [{ sessionId: null }, { session: { revokedAt: null } }], // الأجهزة التي خرج منها صاحبها لا تستقبل
      user: { active: true, ...(opts.force ? {} : { NOT: { pushMuted: { has: kind } } }), ...(quiet ? { pushQuiet: false } : {}) },
    },
  });
  const unread = new Map<string, number>();
  for (const uid of new Set(subs.map((s) => s.userId))) unread.set(uid, await db.notification.count({ where: { userId: uid, readAt: null } }));
  return deliver({
    subs,
    urgent: kind === "SECURITY",
    payload: (s) => ({ title: "NGT", body: opts.text ?? PUSH_KIND_TEXT[kind], href: href.startsWith("/") ? href : "/notifications", tag: kind, badge: unread.get(s.userId) ?? 0 }),
    sent: (s) => db.pushSubscription.update({ where: { id: s.id }, data: { lastSentAt: new Date() } }),
    gone: (s) => db.pushSubscription.delete({ where: { id: s.id } }),
  });
}

// ===================== تطبيق العملاء (بوابة العميل المثبّتة) =====================

export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
/** ساعات الهدوء (10 مساءً – 7 صباحاً بتوقيت الرياض) */
export const isQuietHours = (at?: Date) => quietNow(at);

/** إشعار عام لأجهزة العميل. يصل فقط للأجهزة المفعّلة من رابط البوابة الحالي (إيقاف الرابط أو تجديده يوقفها). */
export async function sendClientPush(clientId: string, text: string, path = ""): Promise<PushResult> {
  const client = await db.client.findUnique({ where: { id: clientId }, select: { portalToken: true, archivedAt: true } });
  if (!client?.portalToken || client.archivedAt) return { sent: 0, failed: 0, removed: 0 };
  const token = client.portalToken;
  const subs = await db.clientPushSubscription.findMany({ where: { clientId, tokenHash: tokenHash(token) } });
  return deliver({
    subs,
    payload: () => ({ title: "NGT", icon: "/app/client-192.png", body: text, href: `/portal/${token}${path.startsWith("/") ? path : ""}`, tag: `client-${path.split("/")[1] || "home"}` }),
    sent: (s) => db.clientPushSubscription.update({ where: { id: s.id }, data: { lastSentAt: new Date() } }),
    gone: (s) => db.clientPushSubscription.delete({ where: { id: s.id } }),
  });
}
