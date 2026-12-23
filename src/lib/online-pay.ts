// الدفع الإلكتروني من بوابة العميل عبر «ميسّر» (صفحة دفع مستضافة لدى المزوّد: مدى، فيزا/ماستركارد، Apple Pay).
// المفتاح السري في .env على الخادم فقط (MOYASAR_SECRET_KEY) — بدونه يختفي زر الدفع.
// لا تمر بيانات البطاقة على خوادمنا إطلاقاً، ولا نثق بما يصلنا من المتصفح أو الإشعار: كل دفعة تُؤكَّد بسؤال المزوّد مباشرة
import "server-only";
import { db } from "./db";
import { formatSAR } from "./format";
import { recalcInvoice } from "./invoice-data";
import { balanceOf, invoiceNumber } from "./invoices";
import { notify, sectionUsers } from "./notifications";
import { riyadhToday } from "./time";

const DEFAULT_API = "https://api.moyasar.com/v1";
const REUSE_MS = 30 * 60_000; // رابط الدفع نفسه يُعاد استخدامه نصف ساعة
const EXPIRE_MS = 24 * 3600_000; // صلاحية رابط الدفع
const DAILY_LIMIT = 10; // محاولات الدفع لكل عميل في اليوم

export const onlinePayEnabled = () => !!process.env.MOYASAR_SECRET_KEY;

function apiBase() {
  const b = (process.env.MOYASAR_API_BASE || DEFAULT_API).replace(/\/+$/, "");
  // https فقط، إلا للاختبار المحلي
  if (!/^https:\/\//.test(b) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(b + "/")) throw new Error("MOYASAR_API_BASE غير صالح");
  return b;
}

type MoyasarInvoice = {
  id: string; status: string; amount: number; currency: string; url?: string;
  metadata?: Record<string, string> | null;
  payments?: { id: string; status: string; amount: number }[];
};

async function moyasar(path: string, init?: { method?: string; body?: unknown }): Promise<MoyasarInvoice> {
  const key = process.env.MOYASAR_SECRET_KEY;
  if (!key) throw new Error("الدفع الإلكتروني غير مفعّل");
  const res = await fetch(apiBase() + path, {
    method: init?.method ?? "GET",
    headers: { Authorization: "Basic " + Buffer.from(key + ":").toString("base64"), "Content-Type": "application/json", Accept: "application/json" },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`moyasar ${res.status}`);
  return res.json();
}

const cents = (v: number) => Math.round(v * 100);

/** إنشاء رابط دفع لفاتورة العميل (أو إعادة الرابط القائم) */
export async function startOnlinePayment(clientId: string, invoiceId: string, origin: string, token: string, urls?: { success: (opId: string) => string; back: string }): Promise<{ url: string } | { error: string }> {
  if (!onlinePayEnabled()) return { error: "الدفع الإلكتروني غير متاح حالياً" };
  const inv = await db.invoice.findFirst({
    where: { id: invoiceId, clientId, status: "ISSUED", kind: "INVOICE" },
    select: { id: true, kind: true, number: true, total: true, paid: true, credited: true, debited: true },
  });
  if (!inv) return { error: "الفاتورة غير متاحة للدفع" };
  const bal = Math.round(balanceOf(inv) * 100) / 100;
  if (bal <= 0) return { error: "هذه الفاتورة مسددة بالكامل" };

  const reuse = await db.onlinePayment.findFirst({
    where: { invoiceId: inv.id, status: "INITIATED", amount: bal, url: { not: null }, createdAt: { gt: new Date(Date.now() - REUSE_MS) } },
    select: { url: true }, orderBy: { createdAt: "desc" },
  });
  if (reuse?.url) return { url: reuse.url };

  const today = await db.onlinePayment.count({ where: { clientId, createdAt: { gt: new Date(Date.now() - 24 * 3600_000) } } });
  if (today >= DAILY_LIMIT) return { error: "تجاوزتم عدد محاولات الدفع اليوم. يُرجى المحاولة غداً أو التواصل معنا" };

  const op = await db.onlinePayment.create({ data: { invoiceId: inv.id, clientId, amount: bal } });
  const no = invoiceNumber(inv.kind, inv.number);
  try {
    const m = await moyasar("/invoices", {
      method: "POST",
      body: {
        amount: cents(bal), currency: "SAR", description: `سداد الفاتورة ${no}`,
        success_url: urls ? urls.success(op.id) : `${origin}/portal/${token}/pay/${op.id}`, back_url: urls ? urls.back : `${origin}/portal/${token}/invoices`,
        expired_at: new Date(Date.now() + EXPIRE_MS).toISOString(),
        metadata: { op: op.id, invoice: no },
      },
    });
    if (!m.id || !m.url || m.amount !== cents(bal)) throw new Error("bad response");
    await db.onlinePayment.update({ where: { id: op.id }, data: { providerId: m.id, url: m.url } });
    return { url: m.url };
  } catch (e) {
    console.error("moyasar create failed", e instanceof Error ? e.message : e);
    await db.onlinePayment.update({ where: { id: op.id }, data: { status: "FAILED", note: "تعذّر إنشاء رابط الدفع" } });
    return { error: "تعذّر فتح صفحة الدفع حالياً. يُرجى المحاولة بعد قليل" };
  }
}

const FAILED = new Set(["failed", "canceled", "cancelled", "voided"]);

/** التحقق من حالة الدفع لدى المزوّد وتسجيله على الفاتورة مرة واحدة فقط */
export async function syncOnlinePayment(id: string) {
  const op = await db.onlinePayment.findUnique({
    where: { id },
    select: { id: true, status: true, providerId: true, amount: true, invoiceId: true, clientId: true, createdAt: true },
  });
  if (!op || op.status !== "INITIATED" || !op.providerId) return op?.status ?? null;
  let m: MoyasarInvoice;
  try {
    m = await moyasar(`/invoices/${encodeURIComponent(op.providerId)}`);
  } catch (e) {
    console.error("moyasar fetch failed", e instanceof Error ? e.message : e);
    await db.onlinePayment.update({ where: { id: op.id }, data: { checkedAt: new Date() } });
    return op.status;
  }
  const amount = Number(op.amount);
  const matches = m.id === op.providerId && m.currency === "SAR" && m.amount === cents(amount) && (!m.metadata?.op || m.metadata.op === op.id);
  if (!matches) {
    await db.onlinePayment.update({ where: { id: op.id }, data: { status: "FAILED", checkedAt: new Date(), note: "بيانات الدفع لدى المزوّد لا تطابق الطلب — تحتاج مراجعة" } });
    await alertAccounts(op.invoiceId, "دفعة إلكترونية تحتاج مراجعة", "بيانات الدفع لدى المزوّد لا تطابق الطلب");
    return "FAILED";
  }
  if (m.status === "paid") return recordPaid(op.id, m);
  if (m.status === "expired" || (Date.now() - op.createdAt.getTime() > EXPIRE_MS + 3600_000 && m.status === "initiated")) {
    await db.onlinePayment.update({ where: { id: op.id }, data: { status: "EXPIRED", checkedAt: new Date() } });
    return "EXPIRED";
  }
  if (FAILED.has(m.status)) {
    await db.onlinePayment.update({ where: { id: op.id }, data: { status: "FAILED", checkedAt: new Date(), note: "لم تكتمل عملية الدفع" } });
    return "FAILED";
  }
  await db.onlinePayment.update({ where: { id: op.id }, data: { checkedAt: new Date() } });
  return "INITIATED";
}

async function recordPaid(opId: string, m: MoyasarInvoice) {
  const ref = m.payments?.find((p) => p.status === "paid")?.id ?? m.id;
  const result = await db.$transaction(async (tx) => {
    // القفل: لا تُسجَّل الدفعة إلا مرة واحدة حتى لو وصل الإشعار والعودة معاً
    const won = await tx.onlinePayment.updateMany({ where: { id: opId, status: "INITIATED" }, data: { status: "PAID", paidAt: new Date(), checkedAt: new Date(), providerRef: ref.slice(0, 80) } });
    if (!won.count) return null;
    const op = await tx.onlinePayment.findUniqueOrThrow({ where: { id: opId }, select: { amount: true, invoiceId: true } });
    const inv = await tx.invoice.findUniqueOrThrow({
      where: { id: op.invoiceId },
      select: { id: true, kind: true, number: true, total: true, paid: true, credited: true, debited: true, issuedById: true, createdById: true, transaction: { select: { assigneeId: true } }, client: { select: { name: true, accountManagerId: true } } },
    });
    const paidAmt = Number(op.amount);
    const bal = Math.round(balanceOf(inv) * 100) / 100;
    const apply = Math.min(paidAmt, Math.max(0, bal));
    const extra = Math.round((paidAmt - apply) * 100) / 100;
    if (apply > 0) {
      const pay = await tx.invoicePayment.create({
        data: {
          invoiceId: inv.id, amount: apply, paidOn: riyadhToday(), method: "CARD", reference: `ميسّر ${ref}`.slice(0, 100),
          notes: "دفع إلكتروني من بوابة العميل", receivedById: inv.issuedById ?? inv.createdById,
        },
      });
      await tx.onlinePayment.update({ where: { id: opId }, data: { paymentId: pay.id, ...(extra > 0 && { note: `مبلغ زائد ${formatSAR(extra)} عن المتبقي — يحتاج مراجعة أو استرداد` }) } });
      await recalcInvoice(tx, inv.id);
    } else {
      await tx.onlinePayment.update({ where: { id: opId }, data: { note: "الفاتورة كانت مسددة قبل وصول الدفعة — يحتاج مراجعة أو استرداد" } });
    }
    return { inv, apply, extra, full: apply > 0 && Math.abs(apply - bal) < 0.005 };
  });
  if (!result) return "PAID";
  const { inv, apply, extra, full } = result;
  const no = invoiceNumber(inv.kind, inv.number);
  const to = [inv.client.accountManagerId, inv.transaction?.assigneeId, ...(await sectionUsers("accounts", "EDIT"))];
  await notify({
    to, kind: "ACCOUNTS", href: `/accounts/invoices/${inv.id}`,
    title: extra > 0 ? `دفعة إلكترونية على ${no} تحتاج مراجعة` : full ? `سُدِّدت الفاتورة ${no} إلكترونياً بالكامل` : `دفعة إلكترونية على الفاتورة ${no}`,
    body: `${inv.client.name} — ${formatSAR(apply)}${extra > 0 ? ` (زائد ${formatSAR(extra)})` : ""}`,
  }).catch((e) => console.error("notify failed", e));
  return "PAID";
}

async function alertAccounts(invoiceId: string, title: string, body: string) {
  await notify({ to: await sectionUsers("accounts", "MANAGE"), kind: "ACCOUNTS", href: `/accounts/invoices/${invoiceId}`, title, body }).catch(() => {});
}

/** جولة المؤقت: التحقق من الروابط المعلّقة (لو فات إشعار المزوّد) */
export async function runOnlinePaySweep(now = new Date()) {
  if (!onlinePayEnabled()) return { checked: 0 };
  const due = await db.onlinePayment.findMany({
    where: {
      status: "INITIATED", providerId: { not: null }, createdAt: { gt: new Date(now.getTime() - 3 * 24 * 3600_000) },
      OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(now.getTime() - 10 * 60_000) } }],
    },
    select: { id: true }, orderBy: { createdAt: "asc" }, take: 20,
  });
  for (const d of due) await syncOnlinePayment(d.id);
  // ما تجاوز 3 أيام بلا دفع
  await db.onlinePayment.updateMany({ where: { status: "INITIATED", createdAt: { lt: new Date(now.getTime() - 3 * 24 * 3600_000) } }, data: { status: "EXPIRED" } });
  return { checked: due.length };
}
