// تطبيق العملاء: إشعارات الجوال للعميل. النص عام دائماً (لا اسم معاملة ولا مبلغ)، والتفاصيل داخل البوابة.
// تُجمع الأحداث كل 10 دقائق (من المؤقت الداخلي) فيصل العميلَ إشعار واحد بالأهم، وتُؤجَّل في ساعات الهدوء إلى الصباح.
import "server-only";
import { db } from "@/lib/db";
import { isQuietHours, sendClientPush } from "@/lib/push";

export const CLIENT_PUSH_TEXT = {
  waiting: { text: "معاملتكم بحاجة إلى إجراء منكم", path: "/transactions" },
  message: { text: "رسالة جديدة من فريقنا", path: "/messages" },
  done: { text: "اكتملت إحدى معاملاتكم", path: "/transactions" },
  invoice: { text: "فاتورة جديدة في بوابتكم", path: "/invoices" },
  update: { text: "تحديث على إحدى معاملاتكم", path: "/transactions" },
  booking: { text: "تحديث على موعدكم", path: "/booking" },
  report: { text: "تقريركم الشهري جاهز", path: "/report" },
  sign: { text: "مستند بانتظار اعتمادكم", path: "/agreements" },
} as const;
type Ev = keyof typeof CLIENT_PUSH_TEXT;
const RANK: Ev[] = ["waiting", "message", "done", "invoice", "update"]; // الأهم أولاً

const CURSOR = "client_push_cursor";

/** رد فريقنا على العميل: إشعار فوري، إلا في ساعات الهدوء فيُرسَل مع جولة الصباح */
export async function pushClientReply(clientId: string) {
  if (isQuietHours()) return;
  const t = CLIENT_PUSH_TEXT.message;
  await sendClientPush(clientId, t.text, t.path);
}

/** عرض سعر أُرسل أو عقد طُلب توقيعه: إشعار فوري عام (بلا عنوان ولا مبلغ) */
export async function pushClientSign(clientId: string) {
  if (isQuietHours()) return;
  const t = CLIENT_PUSH_TEXT.sign;
  await sendClientPush(clientId, t.text, t.path).catch(() => {});
}

/** تأكيد موعد العميل أو الاعتذار عنه: إشعار فوري عام (يظهر التفصيل داخل البوابة) */
export async function pushClientBooking(clientId: string) {
  if (isQuietHours()) return;
  const t = CLIENT_PUSH_TEXT.booking;
  await sendClientPush(clientId, t.text, t.path);
}

export async function runClientPushSweep(now = new Date()): Promise<{ held?: boolean; clients: number; sent: number }> {
  if (isQuietHours(now)) return { held: true, clients: 0, sent: 0 }; // المؤشر لا يتقدم، فتُرسل أحداث الليل صباحاً
  const meta = await db.appMeta.findUnique({ where: { key: CURSOR } });
  await db.appMeta.upsert({ where: { key: CURSOR }, update: { value: now.toISOString() }, create: { key: CURSOR, value: now.toISOString() } });
  if (!meta) return { clients: 0, sent: 0 }; // أول تشغيل: لا تُرسل أحداث قديمة
  const since = new Date(meta.value);
  if (!(since < now)) return { clients: 0, sent: 0 };

  const subs = await db.clientPushSubscription.findMany({ where: { client: { portalToken: { not: null }, archivedAt: null } }, select: { clientId: true }, distinct: ["clientId"] });
  const ids = subs.map((s) => s.clientId);
  if (ids.length === 0) return { clients: 0, sent: 0 };
  const win = { gt: since, lte: now };
  const tx = { confidential: false, company: { clientId: { in: ids } } };

  const [events, waiting, invoices, messages] = await Promise.all([
    db.transactionEvent.findMany({
      where: { createdAt: win, byClient: false, OR: [{ stageId: { not: null } }, { external: true }], transaction: tx },
      select: { stage: { select: { kind: true } }, transaction: { select: { company: { select: { clientId: true } } } } },
    }),
    db.transaction.findMany({ where: { ...tx, waitingSince: win }, select: { company: { select: { clientId: true } } } }),
    db.invoice.findMany({ where: { clientId: { in: ids }, kind: "INVOICE", status: { not: "DRAFT" }, issuedAt: win }, select: { clientId: true } }),
    db.clientMessage.findMany({ where: { clientId: { in: ids }, byClient: false, createdAt: win }, select: { clientId: true, createdAt: true } }),
  ]);

  const best = new Map<string, Ev>();
  const add = (clientId: string, ev: Ev) => {
    const cur = best.get(clientId);
    if (!cur || RANK.indexOf(ev) < RANK.indexOf(cur)) best.set(clientId, ev);
  };
  for (const e of events) add(e.transaction.company.clientId, e.stage?.kind === "DONE" ? "done" : "update");
  for (const t of waiting) add(t.company.clientId, "waiting");
  for (const i of invoices) add(i.clientId, "invoice");
  for (const m of messages) if (isQuietHours(m.createdAt)) add(m.clientId, "message"); // ما كُتب نهاراً أُرسل فوراً

  let sent = 0;
  for (const [clientId, ev] of best) {
    const t = CLIENT_PUSH_TEXT[ev];
    sent += (await sendClientPush(clientId, t.text, t.path).catch(() => ({ sent: 0 }))).sent;
  }
  return { clients: best.size, sent };
}

const REPORT_KEY = "client_report_push";
/** أول الشهر صباحاً: «تقريركم الشهري جاهز» مرة واحدة لكل شهر لمن فعّل الإشعارات */
export async function runClientReportPush(now = new Date()): Promise<{ month?: string; sent: number }> {
  if (isQuietHours(now)) return { sent: 0 };
  const r = new Date(now.getTime() + 3 * 3600_000); // توقيت السعودية
  if (r.getUTCDate() > 3 || r.getUTCHours() < 10) return { sent: 0 }; // من العاشرة صباح أول الشهر (يتدارك ثلاثة أيام إن تعطل المؤقت)
  const month = r.toISOString().slice(0, 7);
  const meta = await db.appMeta.findUnique({ where: { key: REPORT_KEY } });
  if (meta?.value === month) return { month, sent: 0 };
  await db.appMeta.upsert({ where: { key: REPORT_KEY }, update: { value: month }, create: { key: REPORT_KEY, value: month } });
  const subs = await db.clientPushSubscription.findMany({ where: { client: { portalToken: { not: null }, archivedAt: null } }, select: { clientId: true }, distinct: ["clientId"] });
  const t = CLIENT_PUSH_TEXT.report;
  let sent = 0;
  for (const { clientId } of subs) sent += (await sendClientPush(clientId, t.text, t.path).catch(() => ({ sent: 0 }))).sent;
  return { month, sent };
}
