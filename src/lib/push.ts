// إشعارات الجوال (Web Push) لتطبيق NGT المثبّت.
// الخصوصية: النص المرسل إلى الجوال عام دائماً (نوع الإشعار فقط) ولا يحوي اسم عميل أو مبلغاً،
// لأنه يظهر على شاشة القفل ويمر عبر خوادم Apple/Google. التفاصيل تُفتح داخل المنصة بعد الدخول.
import "server-only";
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

function quietNow() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Riyadh" }).format(new Date()));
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

// يرسل إشعار جوال عاماً لكل جهاز مشترك للمستخدمين المعنيين، مع احترام تفضيلاتهم.
export async function sendPush(userIds: string[], kind: NotificationKind, href: string, opts: { force?: boolean; text?: string } = {}): Promise<PushResult> {
  const res: PushResult = { sent: 0, failed: 0, removed: 0 };
  if (userIds.length === 0) return res;
  const quiet = !opts.force && kind !== "SECURITY" && quietNow();
  const subs = await db.pushSubscription.findMany({
    where: {
      userId: { in: userIds },
      OR: [{ sessionId: null }, { session: { revokedAt: null } }], // الأجهزة التي خرج منها صاحبها لا تستقبل
      user: { active: true, ...(opts.force ? {} : { NOT: { pushMuted: { has: kind } } }), ...(quiet ? { pushQuiet: false } : {}) },
    },
  });
  if (subs.length === 0) return res;
  const [keys, origin] = await Promise.all([vapidKeys(), db.appMeta.findUnique({ where: { key: ORIGIN_META } })]);
  const subject = origin?.value ?? "mailto:no-reply@example.com";
  const unread = new Map<string, number>();
  for (const uid of new Set(subs.map((s) => s.userId))) unread.set(uid, await db.notification.count({ where: { userId: uid, readAt: null } }));

  await Promise.all(subs.map(async (s) => {
    const payload = JSON.stringify({ title: "NGT", body: opts.text ?? PUSH_KIND_TEXT[kind], href: href.startsWith("/") ? href : "/notifications", tag: kind, badge: unread.get(s.userId) ?? 0 });
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
        vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey },
        TTL: 60 * 60 * 24, urgency: kind === "SECURITY" ? "high" : "normal", timeout: 10_000,
      });
      res.sent++;
      await db.pushSubscription.update({ where: { id: s.id }, data: { lastSentAt: new Date() } }).catch(() => {});
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { // الاشتراك انتهى (حُذف التطبيق أو أُلغي الإذن)
        await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
        res.removed++;
      } else {
        res.failed++;
        console.error("push failed", code ?? (e as Error).message);
      }
    }
  }));
  return res;
}
