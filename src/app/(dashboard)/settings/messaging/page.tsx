// التواصل مع العملاء: حالة الإيميل والواتساب والـ SMS، وتشغيل الرسائل الأوتوماتيكية، ورسائل التجربة، وسجل آخر الرسائل
import { headers } from "next/headers";
import { CheckCircle2, CircleDashed, Mail, MessageCircle, MessageSquareText, Send } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import PageHeader from "@/components/ui/PageHeader";
import { requireAdmin } from "@/lib/auth";
import { baseDb } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { CHANNEL_LABELS, KIND_LABELS, WA_TEMPLATES, type Channel, type MsgKind, appUrl, emailReady, msgSettings, rememberAppUrl, smsProvider, whatsappReady } from "@/lib/messaging";
import { saveMessaging, sendTestMessage } from "./actions";

export const metadata = { title: "التواصل مع العملاء" };
export const dynamic = "force-dynamic";

function Status({ on }: { on: boolean }) {
  return on
    ? <span className="msg-st is-on"><CheckCircle2 size={14} aria-hidden="true" /> مفعّل</span>
    : <span className="msg-st"><CircleDashed size={14} aria-hidden="true" /> غير مفعّل</span>;
}

function Env({ names }: { names: string[] }) {
  return <ul className="msg-env">{names.map((n) => <li key={n}><bdi dir="ltr">{n}=…</bdi></li>)}</ul>;
}

export default async function MessagingPage() {
  const user = await requireAdmin();
  const h = await headers();
  await rememberAppUrl(h.get("x-forwarded-host") ?? h.get("host"), h.get("x-forwarded-proto") ?? "https");
  const [s, base, recent] = await Promise.all([
    msgSettings(), appUrl(),
    baseDb.outboundMessage.findMany({ where: { channel: { not: "INTERNAL" } }, orderBy: { createdAt: "desc" }, take: 25 }),
  ]);
  const mail = emailReady(), wa = whatsappReady(), sms = smsProvider();
  const clientOn = wa || !!sms;

  return (
    <div className="space-y-6">
      <PageHeader title="التواصل مع العملاء" crumbs={[{ label: "الإعدادات", href: "/settings" }, { label: "التواصل مع العملاء" }]}
        subtitle="المنصة ترسل للعملاء والإدارة لوحدها: إيميل، واتساب رسمي، ورسائل نصية. كل قناة تعمل بعد وضع مفاتيحها في ملف الإعدادات على السيرفر." />

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-5 space-y-3">
          <h2 className="flex items-center gap-2 font-semibold"><Mail size={18} className="text-navy-700" aria-hidden="true" /> الإيميل <span className="ms-auto"><Status on={mail} /></span></h2>
          <p className="text-sm text-neutral-700">إرسال الفواتير وكشوف الحساب للعملاء، والتقرير الشهري للإدارة — باسم شركتك.</p>
          {!mail && <><p className="text-xs text-neutral-600">لتفعيله أضف في ملف <bdi dir="ltr">.env</bdi> على السيرفر (من مزوّد إيميل شركتك مثل Google Workspace أو Zoho):</p><Env names={["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM"]} /></>}
        </section>
        <section className="card p-5 space-y-3">
          <h2 className="flex items-center gap-2 font-semibold"><MessageCircle size={18} className="text-emerald-700" aria-hidden="true" /> واتساب رسمي <span className="ms-auto"><Status on={wa} /></span></h2>
          <p className="text-sm text-neutral-700">رسائل أوتوماتيكية من رقم الشركة الموثّق (WhatsApp Business من Meta) — بدون ما الموظف يبعت بإيده.</p>
          {!wa && <><p className="text-xs text-neutral-600">لتفعيله أضف في <bdi dir="ltr">.env</bdi>:</p><Env names={["WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID"]} /></>}
        </section>
        <section className="card p-5 space-y-3">
          <h2 className="flex items-center gap-2 font-semibold"><MessageSquareText size={18} className="text-sky-700" aria-hidden="true" /> رسائل نصية SMS <span className="ms-auto"><Status on={!!sms} /></span></h2>
          <p className="text-sm text-neutral-700">بديل أو إضافة للواتساب، عبر مزوّد سعودي (تقنيات أو يونيفونك).{sms ? ` المزوّد: ${sms === "taqnyat" ? "تقنيات" : "يونيفونك"}.` : ""}</p>
          {!sms && <><p className="text-xs text-neutral-600">لتفعيلها أضف في <bdi dir="ltr">.env</bdi> (المزوّد taqnyat أو unifonic):</p><Env names={["SMS_PROVIDER", "SMS_TOKEN", "SMS_SENDER"]} /></>}
        </section>
      </div>

      <section className="card p-5 space-y-4">
        <h2 className="font-semibold">الرسائل الأوتوماتيكية</h2>
        {!base && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">لم يُعرف رابط المنصة بعد — افتح هذه الصفحة من رابط المنصة الحقيقي مرة واحدة، أو أضف <bdi dir="ltr">APP_URL</bdi> في ملف الإعدادات.</p>}
        <ActionForm action={saveMessaging} submitLabel="حفظ الإعدادات" resetOnSuccess={false}>
          <fieldset className="space-y-3" disabled={!clientOn && !mail}>
            <legend className="mb-2 text-sm font-semibold text-neutral-700">للعملاء (تُرسل على {clientOn ? "القناة المختارة" : "واتساب أو SMS بعد التفعيل"} — فقط لمن له رابط بوابة ورقم جوال):</legend>
            <label className="msg-opt"><input type="checkbox" name="txDone" defaultChecked={s.txDone} disabled={!clientOn} /> <span><b>اكتمال المعاملة</b> — «نفيدكم باكتمال معاملتكم رقم … للاطلاع: رابط البوابة»</span></label>
            <label className="msg-opt"><input type="checkbox" name="invoiceDue" defaultChecked={s.invoiceDue} disabled={!clientOn} /> <span><b>تذكير الفاتورة المستحقة</b> — بعد يوم من الاستحقاق، ثم بعد 7 أيام لو لم تُسدَّد</span></label>
            <label className="msg-opt"><input type="checkbox" name="renewal" defaultChecked={s.renewal} disabled={!clientOn} /> <span><b>تذكير التجديد</b> — قبل 30 يوماً من انتهاء السجل أو الإقامة أو الرخصة (مرة لكل بند، ولا يُرسل لو فيه معاملة تجديد مفتوحة)</span></label>
            {wa && sms && (
              <div className="flex flex-wrap items-center gap-4 text-sm">
                <span className="font-semibold text-neutral-700">القناة:</span>
                <label className="flex items-center gap-1.5"><input type="radio" name="clientChannel" value="WHATSAPP" defaultChecked={s.clientChannel !== "SMS"} /> واتساب</label>
                <label className="flex items-center gap-1.5"><input type="radio" name="clientChannel" value="SMS" defaultChecked={s.clientChannel === "SMS"} /> رسالة نصية</label>
              </div>
            )}
            <p className="pt-2 text-sm font-semibold text-neutral-700">للإدارة:</p>
            <label className="msg-opt"><input type="checkbox" name="monthlyEmail" defaultChecked={s.monthlyEmail} disabled={!mail} /> <span><b>التقرير الشهري على الإيميل</b> — أول كل شهر لكل مدير: الإيرادات، المحصّل، المصروفات، الربح، المعاملات والعملاء الجدد مع المقارنة</span></label>
          </fieldset>
          <p className="text-xs text-neutral-500">الرسائل لا تحتوي أسماء موظفين ولا مبالغ — فقط رقم المرجع ورابط البوابة، والتفاصيل داخل البوابة. لا تُرسل في ساعات الهدوء ليلاً.</p>
        </ActionForm>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5 space-y-3">
          <h2 className="flex items-center gap-2 font-semibold"><Send size={17} className="text-navy-700" aria-hidden="true" /> رسالة تجربة</h2>
          {mail || wa || sms ? (
            <ActionForm action={sendTestMessage} submitLabel="أرسل التجربة" resetOnSuccess={false}>
              <div className="grid gap-3 sm:grid-cols-[150px_1fr]">
                <select name="channel" aria-label="القناة" className="input" defaultValue={mail ? "EMAIL" : wa ? "WHATSAPP" : "SMS"}>
                  {mail && <option value="EMAIL">إيميل</option>}
                  {wa && <option value="WHATSAPP">واتساب</option>}
                  {sms && <option value="SMS">رسالة نصية</option>}
                </select>
                <input name="to" className="input" dir="ltr" aria-label="الإيميل أو رقم الجوال" placeholder={user.email ?? "05xxxxxxxx"} />
              </div>
            </ActionForm>
          ) : <p className="text-sm text-neutral-600">فعّل قناة واحدة على الأقل لتجربة الإرسال.</p>}
        </section>

        <section className="card p-5 space-y-3">
          <h2 className="font-semibold">قوالب واتساب المطلوبة من Meta</h2>
          <p className="text-sm text-neutral-700">واتساب الرسمي لا يرسل إلا قوالب معتمدة. أنشئها في حساب WhatsApp Business باللغة العربية <b>بنفس الأسماء</b>:</p>
          <ul className="space-y-2 text-sm">
            {(["TX_DONE", "INVOICE_DUE", "RENEWAL"] as const).map((k) => (
              <li key={k} className="rounded-xl bg-neutral-50 p-3">
                <bdi dir="ltr" className="font-mono text-[12.5px] font-bold">{WA_TEMPLATES[k].name}</bdi>
                <p className="mt-1 text-neutral-700">{WA_TEMPLATES[k].text}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card p-5 space-y-3">
        <h2 className="font-semibold">آخر الرسائل المرسلة</h2>
        {recent.length === 0 ? <p className="text-sm text-neutral-600">لم تُرسل رسائل بعد.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-right text-neutral-600"><th className="py-2 font-semibold">الوقت</th><th className="font-semibold">القناة</th><th className="font-semibold">النوع</th><th className="font-semibold">إلى</th><th className="font-semibold">الحالة</th></tr></thead>
              <tbody className="divide-y divide-neutral-200/70">
                {recent.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 whitespace-nowrap">{formatDateTime(m.createdAt)}</td>
                    <td>{CHANNEL_LABELS[m.channel as Channel] ?? m.channel}</td>
                    <td>{KIND_LABELS[m.kind as MsgKind] ?? m.kind}</td>
                    <td><bdi dir="ltr" className="font-mono text-xs">{m.to}</bdi></td>
                    <td>{m.status === "SENT" ? <span className="font-semibold text-emerald-700">أُرسلت</span> : <span className="font-semibold text-rose-700" title={m.error ?? ""}>فشلت{m.error ? `: ${m.error.slice(0, 60)}` : ""}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
