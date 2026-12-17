// ورديتي: جدولي للأسبوعين القادمين، وطلب تبديل يوم مع زميل، والطلبات الواردة والصادرة
import { redirect } from "next/navigation";
import ActionForm from "@/components/ui/ActionForm";
import DateField from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { getScheduleSettings } from "@/lib/schedule";
import { dayPlan, rosterMap } from "@/lib/shift-server";
import { OPEN_SWAP, REST_CLS, SWAP_LABELS, WEEKDAYS, shiftCls } from "@/lib/shifts";
import { DAY_MS, dateKey, isWeekend, riyadhToday } from "@/lib/time";
import { cancelSwap, requestSwap, respondSwap } from "@/app/(dashboard)/attendance/shift-actions";

export const metadata = { title: "ورديتي" };

export default async function MyShiftsPage() {
  const user = await requireUser();
  if (!user.employeeId) redirect("/");
  const me = user.employeeId;
  const today = riyadhToday();
  const days = Array.from({ length: 14 }, (_, i) => new Date(today.getTime() + i * DAY_MS));
  const [roster, settings, swaps, colleagues] = await Promise.all([
    rosterMap([me], today, days[13]),
    getScheduleSettings(),
    db.shiftSwap.findMany({
      where: { OR: [{ requesterId: me }, { peerId: me }], date: { gte: new Date(today.getTime() - 14 * DAY_MS) } },
      orderBy: { createdAt: "desc" }, take: 30,
      include: { requester: { select: { fullName: true } }, peer: { select: { fullName: true } } },
    }),
    db.employee.findMany({ where: { status: { not: "TERMINATED" }, id: { not: me } }, select: { id: true, fullName: true, orgDepartment: true }, orderBy: { fullName: "asc" } }),
  ]);
  const incoming = swaps.filter((s) => s.peerId === me && s.status === "PENDING_PEER");
  const others = swaps.filter((s) => !incoming.includes(s));

  return (
    <div className="space-y-6">
      <PageHeader title="ورديتي" subtitle="جدولك للأسبوعين القادمين" crumbs={[{ label: "الخدمات الذاتية", href: "/me" }, { label: "ورديتي" }]} />
      {incoming.map((s) => (
        <div key={s.id} className="card flex flex-wrap items-center gap-3 p-4 ring-2 ring-gold-400">
          <p className="flex-1 text-sm">طلب تبديل وردية من <b>{s.requester.fullName}</b> ليوم {WEEKDAYS[s.date.getUTCDay()]} {formatDate(s.date)}{s.reason ? ` — ${s.reason}` : ""}</p>
          <form action={respondSwap}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="accept" value="1" /><button className="btn-success">موافقة</button></form>
          <form action={respondSwap}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="accept" value="0" /><button className="btn-secondary">اعتذار</button></form>
        </div>
      ))}
      <section className="card p-5">
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
          {days.map((d) => {
            const p = dayPlan(roster.get(`${me}|${dateKey(d)}`));
            const off = p.kind === "rest" || (p.kind === "default" && isWeekend(d));
            return (
              <li key={dateKey(d)} className={`rounded-xl p-2 text-center ring-1 ${p.kind === "shift" ? shiftCls(p.color) : off ? REST_CLS : "ring-neutral-200"} ${d.getTime() === today.getTime() ? "outline outline-2 outline-gold-400" : ""}`}>
                <span className="block text-xs font-semibold">{d.getTime() === today.getTime() ? "اليوم" : WEEKDAYS[d.getUTCDay()]}</span>
                <span className="block text-[11px] opacity-70">{formatDate(d)}</span>
                <span className="mt-1 block text-sm font-bold">{p.kind === "shift" ? p.name : off ? "راحة" : "الدوام العام"}</span>
                {!off && <span className="block text-xs tabular-nums" dir="ltr">{p.kind === "shift" ? `${p.start}–${p.end}` : `${settings.start}–${settings.end}`}</span>}
              </li>
            );
          })}
        </ul>
      </section>
      <section className="card p-5 space-y-3">
        <h2 className="font-semibold">طلب تبديل وردية</h2>
        <p className="text-xs text-neutral-600">تتبادل مع زميلك ورديتيكما في اليوم المحدد. يوافق الزميل أولاً ثم يعتمد المدير المباشر أو مسؤول الحضور.</p>
        <ActionForm action={requestSwap} submitLabel="إرسال الطلب" className="grid gap-3 sm:grid-cols-3">
          <Field label="اليوم"><DateField name="date" required /></Field>
          <Field label="الزميل">
            <select name="peerId" required defaultValue="" className="input">
              <option value="" disabled>اختر</option>
              {colleagues.map((c) => <option key={c.id} value={c.id}>{c.fullName}{c.orgDepartment ? ` — ${c.orgDepartment}` : ""}</option>)}
            </select>
          </Field>
          <Field label="السبب (اختياري)"><input name="reason" maxLength={300} className="input" /></Field>
        </ActionForm>
      </section>
      {others.length > 0 && (
        <section className="card p-0">
          <ul className="divide-y divide-neutral-100">
            {others.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
                <span className="flex-1">{s.requesterId === me ? <>مع <b>{s.peer.fullName}</b></> : <>من <b>{s.requester.fullName}</b></>} — {WEEKDAYS[s.date.getUTCDay()]} {formatDate(s.date)}{s.decisionNote ? <span className="block text-xs text-neutral-500">{s.decisionNote}</span> : null}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${SWAP_LABELS[s.status].cls}`}>{SWAP_LABELS[s.status].label}</span>
                {s.requesterId === me && OPEN_SWAP.includes(s.status) && (
                  <form action={cancelSwap}><input type="hidden" name="id" value={s.id} /><button className="btn-secondary text-xs">إلغاء</button></form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
