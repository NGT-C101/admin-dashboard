import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Circle, MapPin, MessageCircle, Star } from "lucide-react";
import AutoSelect from "@/components/pr/AutoSelect";
import CheckList from "@/components/pr/CheckList";
import { EventForm, GuestForm, ResultForm, TaskForm } from "@/components/pr/EventForms";
import PrFiles from "@/components/pr/PrFiles";
import DealSourceImpact from "@/components/pr/DealSourceImpact";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import { Field } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatSAR } from "@/lib/format";
import {
  EVENT_KIND_LABELS, EVENT_VIEW_LABELS, EVENT_VIEW_STYLES, GUEST_STATUS_LABELS, GUEST_STATUS_STYLES, enumKeys, eventNumber, eventView,
} from "@/lib/pr";
import { canOpenEvent } from "@/lib/pr-access";
import { eventInviteWhatsapp } from "@/lib/pr-messages";
import { riyadhToday } from "@/lib/time";
import {
  addMembers, cancelEvent, deleteEvent, deleteGuest, deleteTask, inviteClients, removeMember, setGuestStatus, toggleTask,
} from "../../event-actions";

export const metadata = { title: "فعالية" };

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!(await canOpenEvent(user, id))) notFound();
  const edit = can(user, "pr", "EDIT");
  const manage = can(user, "pr", "MANAGE");
  const e = await db.prEvent.findUnique({
    where: { id },
    include: {
      org: { select: { id: true, name: true } }, owner: { select: { name: true } }, createdBy: { select: { name: true } },
      team: { include: { user: { select: { id: true, name: true } } }, orderBy: { user: { name: "asc" } } },
      tasks: { include: { assignee: { select: { name: true } } }, orderBy: [{ doneAt: { sort: "asc", nulls: "first" } }, { dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] },
      guests: { include: { client: { select: { id: true } } }, orderBy: { createdAt: "asc" } },
      files: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!e) notFound();
  const now = new Date();
  const today = riyadhToday();
  const v = eventView(e, now);
  const open = e.status !== "CANCELLED";
  const back = `/pr/events/${e.id}`;
  const invited = new Set(e.guests.map((g) => g.clientId).filter(Boolean));
  const inTeam = new Set(e.team.map((m) => m.userId));
  const [users, orgs, clients] = await Promise.all([
    edit ? db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    edit ? db.prOrg.findMany({ where: { OR: [{ active: true }, { id: e.orgId ?? "" }] }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    edit && open ? db.client.findMany({
      where: { archivedAt: null }, orderBy: { name: "asc" }, take: 3000,
      select: { id: true, name: true, phone: true, companies: { take: 1, orderBy: { createdAt: "asc" }, select: { name: true } } },
    }) : [],
  ]);
  const doneTasks = e.tasks.filter((t) => t.doneAt).length;
  const count = (s: string) => e.guests.filter((g) => g.status === s).length;
  const guestOpts = enumKeys(GUEST_STATUS_LABELS).map((k) => [k, GUEST_STATUS_LABELS[k]] as [string, string]);

  return (
    <div className="space-y-6 max-w-6xl">
      <PageHeader title={e.title} crumbs={[{ label: "الفعاليات والمؤتمرات", href: "/pr/events" }, { label: eventNumber(e.number) }]}
        actions={<Badge className={EVENT_VIEW_STYLES[v]}>{EVENT_VIEW_LABELS[v]}</Badge>} />

      {v === "AWAITING" && edit && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">انتهى موعد الفعالية. يرجى تسجيل نتائجها والتكلفة الفعلية من قسم «النتائج» لإغلاقها.</p>
      )}
      {e.status === "CANCELLED" && <p className="rounded-xl bg-neutral-100 p-3 text-sm text-neutral-700">أُلغيت الفعالية: {e.cancelReason}</p>}

      <section className="card p-5 space-y-3">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div><dt className="inline text-neutral-500">الرقم: </dt><dd className="inline" dir="ltr">{eventNumber(e.number)}</dd></div>
          <div><dt className="inline text-neutral-500">النوع: </dt><dd className="inline">{EVENT_KIND_LABELS[e.kind]}</dd></div>
          <div><dt className="inline text-neutral-500">الجهة: </dt><dd className="inline">{e.org ? (can(user, "pr") ? <Link href={`/pr/partnerships/${e.org.id}`} className="link">{e.org.name}</Link> : e.org.name) : "—"}</dd></div>
          <div><dt className="inline text-neutral-500">البداية: </dt><dd className="inline">{formatDateTime(e.startAt)}</dd></div>
          <div><dt className="inline text-neutral-500">النهاية: </dt><dd className="inline">{e.endAt ? formatDateTime(e.endAt) : "—"}</dd></div>
          <div><dt className="inline text-neutral-500">المسؤول: </dt><dd className="inline">{e.owner?.name ?? "—"}</dd></div>
          {e.location && <div className="sm:col-span-2"><dt className="inline text-neutral-500"><MapPin size={14} className="inline" /> المكان: </dt><dd className="inline">{e.location}</dd></div>}
          <div><dt className="inline text-neutral-500">الميزانية: </dt><dd className="inline">{e.budget ? formatSAR(e.budget) : "—"}{e.actualCost != null && ` · الفعلي ${formatSAR(e.actualCost)}`}</dd></div>
          <div className="sm:col-span-2 lg:col-span-3 text-xs text-neutral-500">أضافها {e.createdBy.name} — {formatDate(e.createdAt)}</div>
        </dl>
        {e.objectives && <div className="rounded-xl bg-neutral-50 p-3 text-sm"><b>الأهداف: </b><span className="whitespace-pre-line">{e.objectives}</span></div>}
        <PrFiles files={e.files} canDelete={edit} back={back} />
        {edit && open && <Collapsible label="تعديل بيانات الفعالية أو إرفاق ملف"><EventForm e={e} users={users} orgs={orgs} /></Collapsible>}
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] [&>*]:min-w-0">
        <div className="space-y-6">
          {/* المهام */}
          <section className="card p-5 space-y-4">
            <h2 className="font-semibold">مهام التجهيز {e.tasks.length > 0 && <span className="text-sm text-neutral-500">({doneTasks} من {e.tasks.length})</span>}</h2>
            {e.tasks.length > 0 && (
              <div className="h-2 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.round((doneTasks / e.tasks.length) * 100)}%` }} /></div>
            )}
            {e.tasks.length === 0 ? <p className="text-sm text-neutral-500">لا توجد مهام بعد.</p> : (
              <ul className="divide-y divide-neutral-100">
                {e.tasks.map((t) => {
                  const mine = t.assigneeId === user.id || edit;
                  const late = !t.doneAt && t.dueDate && t.dueDate < today;
                  return (
                    <li key={t.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                      {mine && open ? (
                        <form action={toggleTask}>
                          <input type="hidden" name="id" value={t.id} />
                          <button aria-label={t.doneAt ? "إعادة فتح المهمة" : "إنجاز المهمة"} className={t.doneAt ? "text-emerald-600" : "text-neutral-400 hover:text-emerald-600"}>
                            {t.doneAt ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                          </button>
                        </form>
                      ) : t.doneAt ? <CheckCircle2 size={20} className="text-emerald-600" /> : <Circle size={20} className="text-neutral-300" />}
                      <span className={`flex-1 min-w-40 ${t.doneAt ? "text-neutral-500 line-through" : ""}`}>{t.title}</span>
                      <span className="text-xs text-neutral-500">{t.assignee?.name ?? "بلا مسؤول"}</span>
                      {t.dueDate && <span className={`text-xs ${late ? "font-semibold text-rose-600" : "text-neutral-500"}`}>{formatDate(t.dueDate)}</span>}
                      {edit && <ConfirmForm action={deleteTask} fields={{ id: t.id }} confirm="حذف المهمة؟" label="حذف" className="text-xs text-rose-600 hover:underline" />}
                    </li>
                  );
                })}
              </ul>
            )}
            {edit && open && <Collapsible label="إضافة مهمة"><TaskForm eventId={e.id} users={users} /></Collapsible>}
          </section>

          {/* الضيوف والدعوات */}
          <section className="card p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold">الضيوف والدعوات ({e.guests.length})</h2>
              {e.guests.length > 0 && <span className="text-xs text-neutral-500">أكّد {count("CONFIRMED")} · حضر {count("ATTENDED")} · اعتذر {count("DECLINED")}</span>}
            </div>
            {e.guests.length === 0 ? <p className="text-sm text-neutral-500">لا يوجد ضيوف بعد.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-neutral-500"><tr><th className="p-2 text-start">الضيف</th><th className="hidden p-2 text-start sm:table-cell">الجوال</th><th className="p-2 text-start">الحالة</th><th className="p-2" /></tr></thead>
                  <tbody className="divide-y divide-neutral-100">
                    {e.guests.map((g) => {
                      const wa = open && v !== "DONE" ? eventInviteWhatsapp(g.phone, { guest: g.name, title: e.title, startAt: e.startAt, location: e.location }) : null;
                      return (
                        <tr key={g.id}>
                          <td className="p-2">
                            {g.client && can(user, "clients") ? <Link href={`/clients/${g.client.id}`} className="link">{g.name}</Link> : g.name}
                            <div className="text-xs text-neutral-500">{[g.title, g.organization !== g.name && g.organization].filter(Boolean).join(" — ")}{g.note ? ` · ${g.note}` : ""}</div>
                            {g.phone && <div className="text-xs text-neutral-500 sm:hidden" dir="ltr">{g.phone}</div>}
                          </td>
                          <td className="hidden p-2 text-xs sm:table-cell" dir="ltr">{g.phone ?? "—"}</td>
                          <td className="p-2">
                            {edit && open ? <AutoSelect action={setGuestStatus} fields={{ id: g.id }} name="status" value={g.status} options={guestOpts} label={`حالة ${g.name}`} />
                              : <Badge className={GUEST_STATUS_STYLES[g.status]}>{GUEST_STATUS_LABELS[g.status]}</Badge>}
                          </td>
                          <td className="p-2">
                            <div className="flex items-center justify-end gap-3 text-xs">
                              {!g.client && (g.status === "ATTENDED" || g.status === "CONFIRMED") && can(user, "clients", "EDIT") && (
                                <Link href={`/clients/pipeline/new?${new URLSearchParams({ eventId: e.id, guestId: g.id, name: g.organization || g.name, ...(g.phone ? { phone: g.phone } : {}), title: `فرصة من فعالية «${e.title}»`, source: "فعالية", notes: [g.name, g.title].filter(Boolean).join(" — ") })}`} className="link whitespace-nowrap">تحويل لعميل محتمل</Link>
                              )}
                              {wa && edit && <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-emerald-700 hover:underline"><MessageCircle size={14} /> دعوة واتساب</a>}
                              {edit && <ConfirmForm action={deleteGuest} fields={{ id: g.id }} confirm={`حذف ${g.name} من الضيوف؟`} label="حذف" className="text-rose-600 hover:underline" />}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {edit && open && (
              <div className="grid gap-2 md:grid-cols-2">
                <Collapsible label="دعوة عملاء من سجل العملاء">
                  <ActionForm action={inviteClients} submitLabel="دعوة المحددين" className="space-y-3">
                    <input type="hidden" name="eventId" value={e.id} />
                    <CheckList name="clientIds" placeholder="ابحث عن عميل"
                      items={clients.filter((c) => !invited.has(c.id)).map((c) => ({ id: c.id, name: c.name, sub: c.companies[0]?.name }))} />
                  </ActionForm>
                </Collapsible>
                <Collapsible label="إضافة ضيف آخر"><GuestForm eventId={e.id} /></Collapsible>
              </div>
            )}
          </section>

          <DealSourceImpact by={{ eventId: e.id }} cost={e.actualCost != null ? Number(e.actualCost) : e.budget != null ? Number(e.budget) : null} canSee={can(user, "clients")}
            newHref={can(user, "clients", "EDIT") ? `/clients/pipeline/new?${new URLSearchParams({ eventId: e.id, source: "فعالية" })}` : null} />

          {/* النتائج */}
          {(e.status === "DONE" || (v === "AWAITING" || v === "RUNNING")) && (
            <section className="card p-5 space-y-3">
              <h2 className="font-semibold">النتائج</h2>
              {e.status === "DONE" && (
                <div className="space-y-2 text-sm">
                  <div className="flex flex-wrap gap-x-6 gap-y-1 text-neutral-600">
                    {e.actualCost != null && <span>التكلفة الفعلية: <b>{formatSAR(e.actualCost)}</b>{e.budget ? ` من ${formatSAR(e.budget)}` : ""}</span>}
                    {e.leads != null && <span>عملاء محتملون: <b>{e.leads}</b></span>}
                    {e.rating != null && <span className="inline-flex items-center gap-1">التقييم: {Array.from({ length: 5 }, (_, i) => <Star key={i} size={14} className={i < e.rating! ? "fill-gold-400 text-gold-500" : "text-neutral-300"} />)}</span>}
                    {e.completedAt && <span className="text-xs">أُغلقت {formatDate(e.completedAt)}</span>}
                  </div>
                  <p className="whitespace-pre-line rounded-xl bg-neutral-50 p-3">{e.outcome}</p>
                </div>
              )}
              {edit && (e.status === "DONE" ? <Collapsible label="تعديل النتائج"><ResultForm e={e} /></Collapsible> : <ResultForm e={e} />)}
            </section>
          )}
        </div>

        <aside className="space-y-6">
          {/* الفريق */}
          <section className="card p-4 space-y-3">
            <h2 className="font-semibold">فريق العمل ({e.team.length})</h2>
            {e.team.length === 0 ? <p className="text-sm text-neutral-500">لم يُحدد فريق.</p> : (
              <ul className="space-y-2 text-sm">
                {e.team.map((m) => (
                  <li key={m.id} className="flex items-center gap-2">
                    <span className="flex-1">{m.user.name}{m.role && <span className="text-xs text-neutral-500"> — {m.role}</span>}</span>
                    {edit && open && <ConfirmForm action={removeMember} fields={{ id: m.id }} confirm={`إزالة ${m.user.name} من الفريق؟`} label="إزالة" className="text-xs text-rose-600 hover:underline" />}
                  </li>
                ))}
              </ul>
            )}
            {edit && open && (
              <Collapsible label="إضافة إلى الفريق">
                <ActionForm action={addMembers} submitLabel="إضافة" className="space-y-3">
                  <input type="hidden" name="eventId" value={e.id} />
                  <CheckList name="team" placeholder="ابحث عن زميل" height="max-h-48" items={users.filter((u) => !inTeam.has(u.id))} />
                  <Field label="الدور (اختياري)"><input name="role" className="input" placeholder="مثال: استقبال الضيوف" /></Field>
                </ActionForm>
              </Collapsible>
            )}
          </section>

          {edit && e.status === "PLANNED" && (
            <section className="card p-4 space-y-3">
              <h2 className="font-semibold">إلغاء الفعالية</h2>
              <ActionForm action={cancelEvent} submitLabel="إلغاء الفعالية" confirm="تأكيد إلغاء الفعالية وإبلاغ الفريق؟">
                <input type="hidden" name="eventId" value={e.id} />
                <Field label="سبب الإلغاء"><input name="reason" required className="input" /></Field>
              </ActionForm>
            </section>
          )}
          {manage && <ConfirmForm action={deleteEvent} fields={{ eventId: e.id }} confirm="حذف الفعالية بكل مهامها وضيوفها ومرفقاتها نهائياً؟ (للإدخال الخاطئ)" label="حذف الفعالية نهائياً" className="text-sm text-rose-600 hover:underline" />}
        </aside>
      </div>
    </div>
  );
}
