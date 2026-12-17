// تبويب «البوابة والرسائل»: رابط بوابة العميل (إنشاء/تجديد/إيقاف/واتساب) وآخر زيارة، ومحادثة العميل مع الرد عليه
import Link from "next/link";
import { CalendarClock, Globe, MessageCircle, MessagesSquare } from "lucide-react";
import { Glass, SectionHead } from "@/components/clients/v2/ui";
import CopyLink from "@/components/pr/CopyLink";
import ActionForm from "@/components/ui/ActionForm";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { setPortalLink } from "@/app/(dashboard)/accounts/portal-actions";
import { markClientMessagesRead, replyClientMessage } from "@/app/(dashboard)/clients/portal-actions";
import { can, type CurrentUser } from "@/lib/auth";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { formatDate, formatDateTime } from "@/lib/format";
import { portalUrl, portalWhatsapp } from "@/lib/portal";
import { BOOKING_KIND_LABELS, BOOKING_STATUS_LABELS, BOOKING_STATUS_TONE } from "@/lib/booking";
import { riyadhHM } from "@/lib/time";

export default async function PortalTab({ clientId, user }: { clientId: string; user: CurrentUser }) {
  const [client, messages, profile, appDevices, bookings] = await Promise.all([
    db.client.findUniqueOrThrow({ where: { id: clientId }, select: { id: true, name: true, phone: true, portalToken: true, portalSince: true, portalSeenAt: true } }),
    db.clientMessage.findMany({ where: { clientId }, orderBy: { createdAt: "desc" }, take: 100, include: { user: { select: { name: true } } } }),
    getCompanyProfile(),
    db.clientPushSubscription.count({ where: { clientId } }),
    db.clientBooking.findMany({ where: { clientId }, orderBy: { startsAt: "desc" }, take: 5, select: { id: true, kind: true, startsAt: true, topic: true, status: true, handledBy: { select: { name: true } } } }),
  ]);
  const edit = can(user, "clients", "EDIT") || can(user, "accounts", "EDIT");
  const reply = can(user, "clients", "EDIT");
  const url = client.portalToken ? await portalUrl(client.portalToken) : null;
  const wa = url ? portalWhatsapp(client.phone, client.name, url, profile.legalName) : null;
  const unread = messages.filter((m) => m.byClient && !m.readAt).length;
  const thread = [...messages].reverse();

  return (
    <div className="space-y-5">
      <Glass className="space-y-3 p-5">
        <SectionHead icon={Globe} title="بوابة العميل" sub="صفحة خاصة بالعميل بلا تسجيل دخول: معاملاته (غير السرية) والموافقات ورفع المستندات، والفواتير وإثبات التحويل، ومحفظة التراخيص، وطلب خدمة، ومراسلة الفريق." />
        {url ? (
          <div className="space-y-2">
            <CopyLink url={url} />
            <div className="flex flex-wrap items-center gap-4 text-sm">
              {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn-secondary"><MessageCircle size={16} aria-hidden="true" /> إرسال الرابط واتساب</a>}
              <a href={url} target="_blank" rel="noopener noreferrer" className="link">معاينة</a>
              {edit && <ConfirmForm action={setPortalLink} fields={{ clientId, op: "renew" }} confirm="تجديد الرابط؟ يتوقف الرابط الحالي." label="تجديد الرابط" className="text-xs text-sky-700 hover:underline" />}
              {edit && <ConfirmForm action={setPortalLink} fields={{ clientId, op: "stop" }} confirm="إيقاف رابط بوابة العميل؟" label="إيقاف الرابط" className="text-xs text-rose-700 hover:underline" />}
            </div>
            <p className="text-xs text-[var(--cl-sub)]">
              {client.portalSince && <>فُعّل في {formatDate(client.portalSince)} · </>}
              {client.portalSeenAt ? <>آخر زيارة للعميل: {formatDateTime(client.portalSeenAt)}</> : "لم يزر العميل البوابة بعد"}
              {" · "}{appDevices ? `إشعارات تطبيق العملاء مفعّلة على ${appDevices} ${appDevices === 1 ? "جهاز" : appDevices === 2 ? "جهازين" : "أجهزة"}` : "لم يفعّل العميل إشعارات التطبيق"}
            </p>
            <p className="text-xs"><a href={`${url}/report`} target="_blank" rel="noopener noreferrer" className="link">معاينة التقرير الشهري للعميل</a></p>
            <p className="text-xs text-[var(--cl-sub)]">يمكن للعميل تثبيت البوابة كتطبيق على جواله وتفعيل الإشعارات منها؛ يصله تنبيه عام (دون أسماء أو مبالغ) عند تحديث معاملة أو صدور فاتورة أو رد الفريق. تجديد الرابط أو إيقافه يوقف إشعارات أجهزته.</p>
          </div>
        ) : edit ? (
          <ConfirmForm action={setPortalLink} fields={{ clientId, op: "new" }} confirm="إنشاء رابط بوابة لهذا العميل؟" label="إنشاء رابط البوابة" className="btn-primary" />
        ) : <p className="text-sm text-[var(--cl-sub)]">لا يوجد رابط بوابة لهذا العميل.</p>}
      </Glass>

      {bookings.length > 0 && (
        <Glass className="space-y-3 p-5">
          <SectionHead icon={CalendarClock} title="مواعيد العميل" sub="المحجوزة من البوابة — تُؤكَّد من صفحة «مواعيد العملاء»" actions={<Link href="/clients/bookings" className="text-xs text-sky-700 hover:underline">مواعيد العملاء</Link>} />
          <ul className="divide-y divide-neutral-100 text-sm">
            {bookings.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">{BOOKING_KIND_LABELS[b.kind]} · {formatDate(b.startsAt)} <span dir="ltr">{riyadhHM(b.startsAt)}</span> — <span className="text-[var(--cl-sub)]">{b.topic}</span>{b.handledBy && <span className="text-[var(--cl-sub)]"> · {b.handledBy.name}</span>}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs ring-1 ${BOOKING_STATUS_TONE[b.status]}`}>{BOOKING_STATUS_LABELS[b.status]}</span>
              </li>
            ))}
          </ul>
        </Glass>
      )}

      <Glass className="space-y-4 p-5">
        <SectionHead icon={MessagesSquare} title="رسائل العميل" sub={unread ? `${unread} رسالة لم تُقرأ` : "رسائل العميل عبر البوابة وردود الفريق"}
          actions={reply && unread > 0 ? <ConfirmForm action={markClientMessagesRead} fields={{ clientId }} confirm="تعليم كل رسائل العميل كمقروءة؟" label="تعليم الكل كمقروء" className="text-xs text-sky-700 hover:underline" /> : undefined} />
        {thread.length === 0 ? <p className="text-sm text-[var(--cl-sub)]">لا توجد رسائل بعد.</p> : (
          <ol className="max-h-[32rem] space-y-3 overflow-y-auto rounded-xl bg-neutral-50 p-3">
            {thread.map((m) => (
              <li key={m.id} className={`flex ${m.byClient ? "justify-start" : "justify-end"}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${m.byClient ? `bg-white ring-1 ${m.readAt ? "ring-neutral-200" : "ring-[#d4a548]"}` : "bg-[#0d1a3d] !text-white"}`}>
                  <div className={`mb-1 text-[11px] ${m.byClient ? "text-neutral-500" : "!text-white/75"}`}>
                    {m.byClient ? `العميل${m.contactName ? ` — ${m.contactName}` : ""}` : m.user?.name ?? "الفريق"} · {formatDateTime(m.createdAt)}
                    {m.byClient && !m.readAt && <b className="ms-1 text-[#b8862b]">· جديدة</b>}
                    {!m.byClient && <span> · {m.readAt ? "قرأها العميل" : "لم يقرأها بعد"}</span>}
                  </div>
                  <p className={`whitespace-pre-line ${m.byClient ? "text-neutral-900" : "!text-white"}`}>{m.body}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
        {reply && (
          <ActionForm action={replyClientMessage} submitLabel="إرسال الرد">
            <input type="hidden" name="clientId" value={clientId} />
            <label className="block text-sm font-medium" htmlFor="portal-reply">الرد على العميل</label>
            <textarea id="portal-reply" name="body" rows={3} maxLength={2000} required className="input" placeholder="يظهر الرد للعميل في بوابته — لا تكتب كلمات مرور أو بيانات دخول" />
          </ActionForm>
        )}
      </Glass>
    </div>
  );
}
