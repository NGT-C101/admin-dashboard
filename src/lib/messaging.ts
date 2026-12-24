// الرسائل الصادرة من المنصة: إيميل (SMTP) + واتساب رسمي (WhatsApp Cloud API) + SMS (تقنيات أو يونيفونك)
// كل قناة مقفولة حتى توضع مفاتيحها في ملف .env على السيرفر — المفاتيح لا تُعرض ولا تُحفظ في قاعدة البيانات.
// كل رسالة تُسجَّل في OutboundMessage، والرسائل الأوتوماتيكية لها dedupeKey حتى لا تتكرر.
import "server-only";
import { baseDb } from "./db";
import { BRAND } from "./brand";

export type Channel = "EMAIL" | "WHATSAPP" | "SMS";
export type MsgKind = "TEST" | "INVOICE" | "STATEMENT" | "MONTHLY" | "TX_DONE" | "INVOICE_DUE" | "RENEWAL";

export const KIND_LABELS: Record<MsgKind, string> = {
  TEST: "رسالة تجربة", INVOICE: "فاتورة", STATEMENT: "كشف حساب", MONTHLY: "التقرير الشهري",
  TX_DONE: "اكتمال معاملة", INVOICE_DUE: "تذكير فاتورة مستحقة", RENEWAL: "تذكير تجديد",
};
export const CHANNEL_LABELS: Record<Channel, string> = { EMAIL: "إيميل", WHATSAPP: "واتساب", SMS: "رسالة نصية" };

const env = (k: string) => (process.env[k] ?? "").trim();

// ===== جاهزية القنوات (من وجود المفاتيح فقط) =====
export const emailReady = () => !!(env("SMTP_HOST") && env("SMTP_USER") && env("SMTP_PASS") && env("SMTP_FROM"));
export const whatsappReady = () => !!(env("WHATSAPP_TOKEN") && env("WHATSAPP_PHONE_ID"));
export const smsProvider = (): "taqnyat" | "unifonic" | null => {
  const p = env("SMS_PROVIDER").toLowerCase();
  if (p === "taqnyat" && env("SMS_TOKEN") && env("SMS_SENDER")) return "taqnyat";
  if (p === "unifonic" && env("SMS_TOKEN") && env("SMS_SENDER")) return "unifonic";
  return null;
};

// ===== إعدادات الإرسال الأوتوماتيكي (يختارها المدير من صفحة «التواصل مع العملاء») =====
export type MsgSettings = { txDone: boolean; invoiceDue: boolean; renewal: boolean; monthlyEmail: boolean; clientChannel: "WHATSAPP" | "SMS" };
const DEFAULTS: MsgSettings = { txDone: false, invoiceDue: false, renewal: false, monthlyEmail: false, clientChannel: "WHATSAPP" };
const SETTINGS_KEY = "messaging-settings";

export async function msgSettings(): Promise<MsgSettings> {
  const m = await baseDb.appMeta.findUnique({ where: { key: SETTINGS_KEY } });
  try { return { ...DEFAULTS, ...(m ? JSON.parse(m.value) : {}) }; } catch { return DEFAULTS; }
}
export async function saveMsgSettings(s: MsgSettings) {
  const value = JSON.stringify(s);
  await baseDb.appMeta.upsert({ where: { key: SETTINGS_KEY }, update: { value }, create: { key: SETTINGS_KEY, value } });
}

// ===== رابط المنصة الكامل (للروابط داخل الرسائل) =====
// APP_URL في .env، وإلا آخر عنوان فُتحت منه المنصة (يُحفظ تلقائياً عند فتح صفحة الإعدادات)
export async function appUrl() {
  const e = env("APP_URL").replace(/\/+$/, "");
  if (e) return e;
  const m = await baseDb.appMeta.findUnique({ where: { key: "app-url" } });
  return m?.value ?? null;
}
export async function rememberAppUrl(host: string | null, proto = "https") {
  if (!host || /^(localhost|127\.|0\.0\.0\.0)/.test(host)) return;
  const value = `${proto}://${host}`;
  await baseDb.appMeta.upsert({ where: { key: "app-url" }, update: { value }, create: { key: "app-url", value } }).catch(() => null);
}

// ===== أدوات =====
// رقم سعودي بالصيغة الدولية بدون + (9665xxxxxxxx)
export function intlPhone(phone?: string | null) {
  if (!phone) return null;
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("05") && d.length === 10) d = "966" + d.slice(1);
  if (d.startsWith("5") && d.length === 9) d = "966" + d;
  return /^\d{10,15}$/.test(d) ? d : null;
}
export const validEmail = (e?: string | null) => !!e && /^[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]{2,}$/.test(e.trim());
// العرض في السجل: إخفاء جزء من الرقم/الإيميل
export function maskTo(to: string) {
  if (to.includes("@")) { const [u, d] = to.split("@"); return `${u.slice(0, 2)}***@${d}`; }
  return to.length > 6 ? `${to.slice(0, 5)}****${to.slice(-2)}` : "****";
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Meta = { kind: MsgKind; clientId?: string | null; refId?: string | null; actorId?: string | null; dedupeKey?: string | null };
export type SendResult = { ok: true } | { ok: false; error: string; skipped?: boolean };

// يحجز مفتاح عدم التكرار قبل الإرسال؛ لو موجود يرجع false
async function reserve(key: string) {
  const hit = await baseDb.outboundMessage.findUnique({ where: { dedupeKey: key }, select: { id: true } });
  return !hit;
}
async function log(channel: Channel, to: string, subject: string | null, m: Meta, res: SendResult) {
  await baseDb.outboundMessage.create({
    data: {
      channel, kind: m.kind, to: maskTo(to), subject, status: res.ok ? "SENT" : "FAILED", error: res.ok ? null : res.error.slice(0, 300),
      clientId: m.clientId ?? null, refId: m.refId ?? null, actorId: m.actorId ?? null,
      // الفاشلة لا تحجز المفتاح حتى تُعاد المحاولة لاحقاً
      dedupeKey: res.ok ? m.dedupeKey ?? null : null,
    },
  }).catch((e) => console.error("outbound log failed", e));
}

// ===== الإيميل =====
export type EmailBody = { title: string; lines: string[]; button?: { label: string; href: string }; note?: string };

export function emailHtml(b: EmailBody, logoUrl: string | null) {
  const lines = b.lines.map((l) => `<p style="margin:0 0 10px;font-size:15px;line-height:1.8;color:#1f2a44">${esc(l)}</p>`).join("");
  const btn = b.button
    ? `<p style="margin:22px 0 8px"><a href="${esc(b.button.href)}" style="display:inline-block;background:#b8862f;color:#0e1a33;text-decoration:none;font-weight:700;font-size:15px;padding:12px 26px;border-radius:10px">${esc(b.button.label)}</a></p>`
    : "";
  const logo = logoUrl ? `<img src="${esc(logoUrl)}" alt="${esc(BRAND.short)}" height="40" style="height:40px;display:block;margin:0 auto 6px">` : `<div style="font-size:24px;font-weight:800;color:#e9c46a">${esc(BRAND.short)}</div>`;
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#eef1f6;font-family:Tahoma,Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eef1f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#0e1a33;padding:22px;text-align:center;border-bottom:3px solid #b8862f">${logo}<div style="color:#c9d2e3;font-size:12px">${esc(BRAND.tagline)}</div></td></tr>
<tr><td dir="rtl" style="padding:28px 26px;text-align:right">
<h1 style="margin:0 0 16px;font-size:20px;color:#0e1a33">${esc(b.title)}</h1>${lines}${btn}
${b.note ? `<p style="margin:18px 0 0;font-size:12.5px;color:#6b7590">${esc(b.note)}</p>` : ""}
</td></tr>
<tr><td style="background:#f6f7fa;padding:14px 26px;text-align:center;font-size:12px;color:#6b7590">${esc(BRAND.company)} — ${esc(BRAND.slogan)}<br>هذه رسالة آلية، يمكنكم الرد عليها للتواصل معنا.</td></tr>
</table></td></tr></table></body></html>`;
}

export async function sendEmail(to: string, subject: string, body: EmailBody, m: Meta): Promise<SendResult> {
  if (!emailReady()) return { ok: false, error: "الإيميل غير مفعّل", skipped: true };
  if (!validEmail(to)) return { ok: false, error: "عنوان الإيميل غير صحيح", skipped: true };
  if (m.dedupeKey && !(await reserve(m.dedupeKey))) return { ok: false, error: "أُرسلت سابقاً", skipped: true };
  const base = await appUrl();
  let res: SendResult;
  try {
    const nodemailer = (await import("nodemailer")).default;
    const port = Number(env("SMTP_PORT") || 587);
    const t = nodemailer.createTransport({ host: env("SMTP_HOST"), port, secure: port === 465, auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS") } });
    const text = [body.title, "", ...body.lines, ...(body.button ? ["", `${body.button.label}: ${body.button.href}`] : []), ...(body.note ? ["", body.note] : [])].join("\n");
    await t.sendMail({ from: env("SMTP_FROM"), to: to.trim(), subject, text, html: emailHtml(body, base ? `${base}${BRAND.logoOnDark}` : null), ...(env("SMTP_REPLY_TO") ? { replyTo: env("SMTP_REPLY_TO") } : {}) });
    res = { ok: true };
  } catch (e) {
    res = { ok: false, error: (e as Error).message || "تعذّر الإرسال" };
  }
  await log("EMAIL", to, subject, m, res);
  return res;
}

// ===== واتساب الرسمي =====
// القوالب لازم تكون معتمدة من Meta بنفس الأسماء والمتغيرات (موضّحة في صفحة «التواصل مع العملاء»)
export const WA_TEMPLATES = {
  TX_DONE: { name: "ngt_tx_done", text: "مرحباً، نفيدكم باكتمال معاملتكم رقم {{1}}. للاطلاع على التفاصيل: {{2}}" },
  INVOICE_DUE: { name: "ngt_invoice_due", text: "تذكير: الفاتورة رقم {{1}} مستحقة السداد. للاطلاع والسداد: {{2}}" },
  RENEWAL: { name: "ngt_renewal", text: "تنبيه: لديكم {{1}} يقترب موعد تجديده خلال 30 يوماً. للتفاصيل: {{2}}" },
  TEST: { name: "hello_world", text: "رسالة تجربة (قالب Meta الافتراضي hello_world)" },
} as const;
export type WaTemplate = keyof typeof WA_TEMPLATES;
export const fillTemplate = (t: WaTemplate, params: string[]) => WA_TEMPLATES[t].text.replace(/\{\{(\d)\}\}/g, (_, i) => params[Number(i) - 1] ?? "");

export async function sendWhatsApp(phone: string, tpl: WaTemplate, params: string[], m: Meta): Promise<SendResult> {
  if (!whatsappReady()) return { ok: false, error: "واتساب غير مفعّل", skipped: true };
  const to = intlPhone(phone);
  if (!to) return { ok: false, error: "رقم الجوال غير صحيح", skipped: true };
  if (m.dedupeKey && !(await reserve(m.dedupeKey))) return { ok: false, error: "أُرسلت سابقاً", skipped: true };
  const t = WA_TEMPLATES[tpl];
  let res: SendResult;
  try {
    const r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(env("WHATSAPP_PHONE_ID"))}/messages`, {
      method: "POST",
      headers: { authorization: `Bearer ${env("WHATSAPP_TOKEN")}`, "content-type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp", to, type: "template",
        template: {
          name: t.name, language: { code: tpl === "TEST" ? "en_US" : env("WHATSAPP_LANG") || "ar" },
          ...(params.length ? { components: [{ type: "body", parameters: params.map((p) => ({ type: "text", text: p })) }] } : {}),
        },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (r.ok) res = { ok: true };
    else {
      const j = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
      res = { ok: false, error: j?.error?.message ?? `HTTP ${r.status}` };
    }
  } catch (e) {
    res = { ok: false, error: (e as Error).message || "تعذّر الإرسال" };
  }
  await log("WHATSAPP", to, t.name, m, res);
  return res;
}

// ===== الرسائل النصية SMS =====
export async function sendSms(phone: string, text: string, m: Meta): Promise<SendResult> {
  const p = smsProvider();
  if (!p) return { ok: false, error: "الرسائل النصية غير مفعّلة", skipped: true };
  const to = intlPhone(phone);
  if (!to) return { ok: false, error: "رقم الجوال غير صحيح", skipped: true };
  if (m.dedupeKey && !(await reserve(m.dedupeKey))) return { ok: false, error: "أُرسلت سابقاً", skipped: true };
  let res: SendResult;
  try {
    const r = p === "taqnyat"
      ? await fetch("https://api.taqnyat.sa/v1/messages", {
        method: "POST", headers: { authorization: `Bearer ${env("SMS_TOKEN")}`, "content-type": "application/json" },
        body: JSON.stringify({ recipients: [to], body: text, sender: env("SMS_SENDER") }), signal: AbortSignal.timeout(15_000),
      })
      : await fetch("https://el.cloud.unifonic.com/rest/SMS/messages", {
        method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ AppSid: env("SMS_TOKEN"), SenderID: env("SMS_SENDER"), Body: text, Recipient: to }), signal: AbortSignal.timeout(15_000),
      });
    res = r.ok ? { ok: true } : { ok: false, error: `HTTP ${r.status} ${(await r.text().catch(() => "")).slice(0, 150)}` };
  } catch (e) {
    res = { ok: false, error: (e as Error).message || "تعذّر الإرسال" };
  }
  await log("SMS", to, null, m, res);
  return res;
}

// رسالة أوتوماتيكية للعميل على القناة المختارة (واتساب، أو SMS، مع الرجوع للأخرى لو المختارة غير مفعّلة)
export async function sendClientAuto(phone: string, tpl: Exclude<WaTemplate, "TEST">, params: string[], m: Meta, pref: "WHATSAPP" | "SMS") {
  const useWa = whatsappReady() && (pref === "WHATSAPP" || !smsProvider());
  if (useWa) return sendWhatsApp(phone, tpl, params, m);
  if (smsProvider()) return sendSms(phone, fillTemplate(tpl, params), m);
  return { ok: false, error: "لا توجد قناة مفعّلة", skipped: true } as SendResult;
}
