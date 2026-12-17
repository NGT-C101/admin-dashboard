// مواعيد العملاء المحجوزة من البوابة: تأكيد الطلبات وإسنادها، والمواعيد القادمة والسابقة
import Link from "next/link";
import { CalendarCheck2, CalendarClock, Hourglass, MapPin, Phone, Video } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import ConfirmForm from "@/components/ui/ConfirmForm";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { BOOKING, BOOKING_KIND_LABELS, BOOKING_STATUS_LABELS, BOOKING_STATUS_TONE } from "@/lib/booking";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { DAY_MS, riyadhHM } from "@/lib/time";
import { confirmBooking, declineBooking, markBookingDone } from "../booking-actions";

export const metadata = { title: "مواعيد العملاء" };
const KIND_ICON = { OFFICE: MapPin, VIDEO: Video, CALL: Phone } as const;
const DAY = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Riyadh" });

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ mine?: string }> }) {
  const user = await requireSection("clients");
  const sp = await searchParams;
  const edit = can(user, "clients", "EDIT");
  const mine = sp.mine === "1";
  const now = new Date();
  const include = { client: { select: { id: true, name: true } }, handledBy: { select: { name: true } } } as const;
  const [requested, upcoming, past, staff] = await Promise.all([
    db.clientBooking.findMany({ where: { status: "REQUESTED", startsAt: { gte: now } }, orderBy: { startsAt: "asc" }, include }),
    db.clientBooking.findMany({ where: { status: "CONFIRMED", startsAt: { gte: new Date(now.getTime() - BOOKING.minutes * 60_000) }, ...(mine ? { handledById: user.id } : {}) }, orderBy: { startsAt: "asc" }, include }),
    db.clientBooking.findMany({
      where: { OR: [{ startsAt: { lt: new Date(now.getTime() - BOOKING.minutes * 60_000) } }, { status: { in: ["DECLINED", "CANCELLED"] } }], startsAt: { gte: new Date(now.getTime() - 60 * DAY_MS) }, ...(mine ? { handledById: user.id } : {}) },
      orderBy: { startsAt: "desc" }, take: 40, include,
    }),
    edit ? db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
  ]);
  const pastShown = past.filter((b) => !(b.status === "REQUESTED" && b.startsAt >= now));
  const week = upcoming.filter((b) => b.startsAt.getTime() - now.getTime() < 7 * DAY_MS).length;
  const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-sm border ${on ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`;

  type B = (typeof requested)[number];
  const Head = ({ b }: { b: B }) => {
    const Icon = KIND_ICON[b.kind];
    return (
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/clients/directory/${b.client.id}?tab=portal`} className="font-semibold hover:underline">{b.client.name}</Link>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-neutral-700">
            <Icon size={15} aria-hidden="true" /> {BOOKING_KIND_LABELS[b.kind]} · {DAY.format(b.startsAt)} · <span dir="ltr">{riyadhHM(b.startsAt)}</span>
          </p>
        </div>
        <Badge className={BOOKING_STATUS_TONE[b.status]}>{BOOKING_STATUS_LABELS[b.status]}</Badge>
      </div>
    );
  };
  const Body = ({ b }: { b: B }) => (
    <>
      <p className="whitespace-pre-line text-sm">{b.topic}</p>
      <p className="text-xs text-neutral-500">
        الحاضر: {b.contactName}{b.phone && <> · <span dir="ltr">{b.phone}</span></>} · طُلب في {formatDate(b.createdAt)}
        {b.handledBy && <> · المسؤول: {b.handledBy.name}</>}
      </p>
      {b.staffNote && <p className="rounded-lg bg-neutral-50 p-2 text-sm"><b>ملاحظة للعميل:</b> {b.staffNote}</p>}
    </>
  );
  const Decline = ({ b, label }: { b: B; label: string }) => (
    <details className="text-sm">
      <summary className="cursor-pointer text-rose-700">{label}</summary>
      <ActionForm action={declineBooking} submitLabel={label} tone="danger" className="mt-2 space-y-2">
        <input type="hidden" name="id" value={b.id} />
        <textarea name="reason" required minLength={5} maxLength={500} rows={2} className="input" placeholder="السبب كما سيظهر للعميل، مع اقتراح موعد بديل إن أمكن" aria-label="سبب الاعتذار" />
      </ActionForm>
    </details>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="مواعيد العملاء" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "مواعيد العملاء" }]} />
      <p className="text-sm text-navy-100">
        يحجز العميل من بوابته موعداً (زيارة المكتب، اجتماع مرئي، مكالمة) في أوقات العمل من الأحد إلى الخميس عدا العطلات الرسمية.
        عند التأكيد يُسجَّل الموعد في سجل التواصل ويظهر في تقويم المتابعات، ويصل العميلَ إشعار عام.
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi label="بانتظار التأكيد" value={requested.length} icon={Hourglass} tone={requested.length ? "text-amber-300" : undefined} />
        <Kpi label="مواعيد مؤكدة قادمة" value={upcoming.length} icon={CalendarCheck2} />
        <Kpi label="خلال 7 أيام" value={week} icon={CalendarClock} />
      </div>
      <div className="flex gap-2">
        <Link prefetch={false} href="/clients/bookings" className={chip(!mine)}>كل المواعيد</Link>
        <Link prefetch={false} href="/clients/bookings?mine=1" className={chip(mine)}>مواعيدي</Link>
      </div>

      <section className="space-y-3" aria-labelledby="req-h">
        <h2 id="req-h" className="font-semibold">طلبات بانتظار التأكيد</h2>
        {requested.length === 0 ? <p className="card p-4 text-sm text-neutral-500">لا توجد طلبات جديدة.</p> : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {requested.map((b) => (
              <li key={b.id} className="card space-y-3 p-4">
                <Head b={b} />
                <Body b={b} />
                {edit && (
                  <>
                    <ActionForm action={confirmBooking} submitLabel="تأكيد الموعد" className="space-y-2">
                      <input type="hidden" name="id" value={b.id} />
                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className="text-sm"><span className="mb-1 block text-xs text-neutral-500">الموظف المسؤول</span>
                          <select name="handledById" defaultValue={user.id} className="input">
                            {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                          </select>
                        </label>
                        <label className="text-sm"><span className="mb-1 block text-xs text-neutral-500">ملاحظة للعميل (اختياري)</span>
                          <input name="staffNote" maxLength={500} className="input" placeholder={b.kind === "VIDEO" ? "رابط الاجتماع" : b.kind === "OFFICE" ? "الدور / المدخل / موقع المكتب" : "سنتصل بكم على الرقم المسجل"} />
                        </label>
                      </div>
                    </ActionForm>
                    <Decline b={b} label="الاعتذار عن الموعد" />
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="up-h">
        <h2 id="up-h" className="font-semibold">المواعيد المؤكدة القادمة</h2>
        {upcoming.length === 0 ? <p className="card p-4 text-sm text-neutral-500">لا توجد مواعيد مؤكدة قادمة.</p> : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {upcoming.map((b) => (
              <li key={b.id} className="card space-y-2 p-4">
                <Head b={b} />
                <Body b={b} />
                {edit && b.startsAt > now && <Decline b={b} label="إلغاء الموعد" />}
                {edit && b.startsAt <= now && <ConfirmForm action={markBookingDone} fields={{ id: b.id }} confirm="تسجيل أن الموعد تم؟" label="تم الموعد" className="btn-secondary !py-1.5 text-sm" />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="past-h">
        <h2 id="past-h" className="font-semibold">السابقة (آخر 60 يوماً)</h2>
        {pastShown.length === 0 ? <p className="card p-4 text-sm text-neutral-500">لا يوجد.</p> : (
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>العميل</th><th>النوع</th><th>الموعد</th><th>الموضوع</th><th>المسؤول</th><th>الحالة</th><th><span className="sr-only">إجراء</span></th></tr></thead>
              <tbody>
                {pastShown.map((b) => (
                  <tr key={b.id}>
                    <td><Link href={`/clients/directory/${b.client.id}?tab=portal`} className="hover:underline">{b.client.name}</Link></td>
                    <td>{BOOKING_KIND_LABELS[b.kind]}</td>
                    <td className="whitespace-nowrap">{formatDate(b.startsAt)} <span dir="ltr">{riyadhHM(b.startsAt)}</span></td>
                    <td className="max-w-xs truncate" title={b.topic}>{b.topic}</td>
                    <td>{b.handledBy?.name ?? "—"}</td>
                    <td><Badge className={BOOKING_STATUS_TONE[b.status]}>{b.status === "REQUESTED" ? "لم يُبت فيه" : BOOKING_STATUS_LABELS[b.status]}</Badge></td>
                    <td>{edit && b.status === "CONFIRMED" && <ConfirmForm action={markBookingDone} fields={{ id: b.id }} confirm="تسجيل أن الموعد تم؟" label="تم" className="text-xs text-sky-700 hover:underline" />}</td>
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
