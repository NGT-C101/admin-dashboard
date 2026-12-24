// الإرسال الأوتوماتيكي (من المؤقت الداخلي كل 10 دقائق) — كل نوع يعمل فقط لو فعّله المدير وكانت قناته مفعّلة:
// - اكتمال معاملة: رسالة للعميل (واتساب أو SMS) برقم المعاملة ورابط البوابة
// - فاتورة مستحقة: تذكير بعد يوم من الاستحقاق ثم بعد 7 أيام (مرة يومياً بعد العاشرة صباحاً)
// - تجديد: تنبيه قبل 30 يوماً من انتهاء أي بند (مرة واحدة لكل بند)
// - التقرير الشهري: إيميل للمدراء أول كل شهر
// لا تُرسل أسماء موظفين ولا مبالغ في رسائل الجوال — فقط رقم المرجع والرابط.
import "server-only";
import { db } from "./db";
import { DAY_MS, riyadhToday } from "./time";
import { txNumber } from "./format";
import { balanceOf, invoiceNumber } from "./invoices";
import { isQuietHours } from "./push";
import { appUrl, emailReady, msgSettings, sendClientAuto, sendEmail, smsProvider, whatsappReady } from "./messaging";

const CURSOR = "client_msg_cursor";
const riyadh = (d: Date) => new Date(d.getTime() + 3 * 3600_000);

export async function runClientMessaging(now = new Date()) {
  const s = await msgSettings();
  const any = whatsappReady() || !!smsProvider();
  if (!any || !(s.txDone || s.invoiceDue || s.renewal) || isQuietHours(now)) return { held: true };
  const base = await appUrl();
  if (!base) return { held: true, reason: "no-app-url" };
  const out = { txDone: 0, invoiceDue: 0, renewal: 0 };

  // 1) المعاملات التي اكتملت منذ آخر جولة
  const meta = await db.appMeta.findUnique({ where: { key: CURSOR } });
  await db.appMeta.upsert({ where: { key: CURSOR }, update: { value: now.toISOString() }, create: { key: CURSOR, value: now.toISOString() } });
  if (s.txDone && meta) {
    const done = await db.transactionEvent.findMany({
      where: { createdAt: { gt: new Date(meta.value), lte: now }, stage: { kind: "DONE" }, transaction: { confidential: false, stage: { kind: "DONE" } } },
      select: { transaction: { select: { id: true, number: true, company: { select: { client: { select: { id: true, phone: true, portalToken: true, archivedAt: true } } } } } } },
    });
    for (const e of done) {
      const t = e.transaction, c = t.company.client;
      if (!c.phone || !c.portalToken || c.archivedAt) continue;
      const r = await sendClientAuto(c.phone, "TX_DONE", [txNumber(t.number), `${base}/portal/${c.portalToken}/transactions`], { kind: "TX_DONE", clientId: c.id, refId: t.id, dedupeKey: `TX_DONE:${t.id}` }, s.clientChannel);
      if (r.ok) out.txDone++;
    }
  }

  // 2) و 3): مرة يومياً بعد العاشرة صباحاً بتوقيت السعودية
  const r = riyadh(now);
  const dayKey = r.toISOString().slice(0, 10);
  if (r.getUTCHours() >= 10) {
    const today = riyadhToday(now);
    if (s.invoiceDue && !(await db.appMeta.findUnique({ where: { key: `msg-invoice-due:${dayKey}` } }))) {
      await db.appMeta.create({ data: { key: `msg-invoice-due:${dayKey}`, value: now.toISOString() } }).catch(() => null);
      const due = await db.invoice.findMany({
        where: { status: "ISSUED", kind: "INVOICE", dueDate: { in: [new Date(today.getTime() - DAY_MS), new Date(today.getTime() - 7 * DAY_MS)] } },
        select: { id: true, kind: true, number: true, dueDate: true, total: true, paid: true, credited: true, debited: true, client: { select: { id: true, phone: true, portalToken: true, archivedAt: true } } },
      });
      for (const i of due) {
        if (balanceOf(i) <= 0.009 || !i.client.phone || !i.client.portalToken || i.client.archivedAt) continue;
        const stage = Math.round((today.getTime() - i.dueDate!.getTime()) / DAY_MS);
        const res = await sendClientAuto(i.client.phone, "INVOICE_DUE", [invoiceNumber(i.kind, i.number), `${base}/portal/${i.client.portalToken}/invoices`], { kind: "INVOICE_DUE", clientId: i.client.id, refId: i.id, dedupeKey: `INVOICE_DUE:${i.id}:${stage}` }, s.clientChannel);
        if (res.ok) out.invoiceDue++;
      }
    }
    if (s.renewal && !(await db.appMeta.findUnique({ where: { key: `msg-renewal:${dayKey}` } }))) {
      await db.appMeta.create({ data: { key: `msg-renewal:${dayKey}`, value: now.toISOString() } }).catch(() => null);
      const { renewalPlan } = await import("./renewals");
      const items = (await renewalPlan({ months: 2, pastDays: 0 })).filter((x) => !x.openTx && x.due.getTime() - today.getTime() <= 30 * DAY_MS && x.due >= today);
      // رسالة واحدة لكل عميل بعدد البنود الجديدة (البند الذي سبق التنبيه عنه لا يُحسب)
      const byClient = new Map<string, string[]>();
      for (const x of items) {
        const key = `RENEWAL:${x.key}:${x.due.toISOString().slice(0, 10)}`;
        if (await db.outboundMessage.findUnique({ where: { dedupeKey: key }, select: { id: true } })) continue;
        byClient.set(x.clientId, [...(byClient.get(x.clientId) ?? []), key]);
      }
      if (byClient.size) {
        const clients = await db.client.findMany({ where: { id: { in: [...byClient.keys()] }, archivedAt: null }, select: { id: true, phone: true, portalToken: true } });
        for (const c of clients) {
          const keys = byClient.get(c.id)!;
          if (!c.phone || !c.portalToken) continue;
          const what = keys.length === 1 ? "بند واحد" : keys.length === 2 ? "بندان" : `${keys.length} بنود`;
          const res = await sendClientAuto(c.phone, "RENEWAL", [what, `${base}/portal/${c.portalToken}/licenses`], { kind: "RENEWAL", clientId: c.id, dedupeKey: keys[0] }, s.clientChannel);
          if (res.ok) {
            out.renewal++;
            // باقي البنود تُعلَّم كمُبلَّغ عنها حتى لا تتكرر
            for (const k of keys.slice(1)) await db.outboundMessage.create({ data: { channel: "INTERNAL", kind: "RENEWAL", to: "-", status: "SENT", clientId: c.id, dedupeKey: k } }).catch(() => null);
          }
        }
      }
    }
  }
  return out;
}

// التقرير الشهري للإدارة على الإيميل: أول الشهر بعد التاسعة صباحاً، مرة واحدة
export async function runMonthlyEmail(now = new Date()) {
  const s = await msgSettings();
  if (!s.monthlyEmail || !emailReady()) return 0;
  const r = riyadh(now);
  if (r.getUTCDate() > 3 || r.getUTCHours() < 9) return 0;
  const prev = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() - 1, 1));
  const ym = `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}`;
  const { monthNumbers, monthLabel, shiftMonth } = await import("./executive");
  const { formatSAR } = await import("./format");
  const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true, email: true } });
  if (!admins.length) return 0;
  const [a, b] = await Promise.all([monthNumbers(ym), monthNumbers(shiftMonth(ym, -1))]);
  const pct = (x: number, y: number) => (y ? ` (${x >= y ? "▲" : "▼"} ${Math.abs(Math.round(((x - y) / Math.abs(y)) * 100))}% عن الشهر السابق)` : "");
  const base = await appUrl();
  let sent = 0;
  for (const u of admins) {
    const res = await sendEmail(u.email, `التقرير الشهري — ${monthLabel(ym)}`, {
      title: `ملخص شهر ${monthLabel(ym)}`,
      lines: [
        `الإيرادات: ${formatSAR(a.revenue)}${pct(a.revenue, b.revenue)}`,
        `المحصّل: ${formatSAR(a.collected)}${pct(a.collected, b.collected)}`,
        `المصروفات: ${formatSAR(a.expenses)}`,
        `صافي الربح: ${formatSAR(a.profit)}`,
        `معاملات جديدة: ${a.txNew} — مكتملة: ${a.txDone}`,
        `عملاء جدد: ${a.clientsNew}`,
      ],
      button: base ? { label: "فتح التقرير الكامل", href: `${base}/executive/monthly?m=${ym}` } : undefined,
      note: "يصلك هذا الملخص أول كل شهر — يمكن إيقافه من الإعدادات ← التواصل مع العملاء.",
    }, { kind: "MONTHLY", actorId: null, refId: ym, dedupeKey: `MONTHLY:${ym}:${u.id}` });
    if (res.ok) sent++;
  }
  return sent;
}
