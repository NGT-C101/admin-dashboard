import DateField from "@/components/ui/DateField";
import type { Prisma } from "@prisma/client";
import Link from "next/link";
import { Building2, CalendarClock, Check, Mail, MapPin, MessageCircle, Phone, Trash2, Users } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import { Field, FieldGrid } from "@/components/ui/Field";
import { createInteraction, deleteInteraction, toggleFollowUp, toggleMeetingAction } from "@/app/(dashboard)/clients/interaction-actions";
import { can, type CurrentUser } from "@/lib/auth";
import { INTERACTION_TYPE_LABELS, endOfToday } from "@/lib/clients";
import { formatDate, formatDateTime } from "@/lib/format";

export const INTERACTION_INCLUDE = {
  client: { select: { id: true, name: true } },
  company: { select: { id: true, name: true } },
  createdBy: { select: { name: true } },
  assignee: { select: { name: true } },
  actions: { orderBy: { createdAt: "asc" }, include: { assignee: { select: { name: true } } } },
} satisfies Prisma.InteractionInclude;
export type InteractionRow = Prisma.InteractionGetPayload<{ include: typeof INTERACTION_INCLUDE }>;

const ICONS = { CALL: Phone, WHATSAPP: MessageCircle, MEETING: Users, VISIT: MapPin, EMAIL: Mail, OTHER: MessageCircle };

// قيمة datetime-local بتوقيت السيرفر المحلي
function localNow() {
  const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export function InteractionForm({ clients, clientId, companies, users }: {
  clients?: { id: string; name: string }[];
  clientId?: string;
  companies?: { id: string; name: string }[];
  users: { id: string; name: string }[];
}) {
  return (
    <ActionForm action={createInteraction} submitLabel="تسجيل">
      <FieldGrid>
        {clients ? (
          <Field label="العميل *">
            <select name="clientId" required defaultValue="" className="input">
              <option value="" disabled>اختر العميل</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        ) : <input type="hidden" name="clientId" value={clientId} />}
        {companies && companies.length > 0 && (
          <Field label="الشركة (اختياري)">
            <select name="companyId" defaultValue={companies.length === 1 ? companies[0].id : ""} className="input">
              <option value="">—</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="نوع التواصل">
          <select name="type" defaultValue="CALL" className="input">
            {Object.entries(INTERACTION_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <Field label="التاريخ والوقت">
          <DateField name="occurredAt" withTime defaultValue={localNow()} />
        </Field>
        <Field label="الملخص *" wide>
          <textarea name="summary" required rows={2} placeholder="ملخص ما تمت مناقشته وما تم الاتفاق عليه" className="input" />
        </Field>
        <Field label="موعد المتابعة (اختياري)">
          <DateField name="followUpAt" withTime />
        </Field>
        <Field label="مسؤول المتابعة">
          <select name="assigneeId" defaultValue="" className="input">
            <option value="">أنا</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
        <Field label="المطلوب في المتابعة">
          <input name="followUpNote" placeholder="مثال: التواصل للتأكد من استلام العرض" className="input" />
        </Field>
      </FieldGrid>
      <details className="rounded-lg border border-neutral-200">
        <summary className="cursor-pointer select-none p-3 text-sm font-medium">محضر اجتماع أو زيارة (اختياري)</summary>
        <div className="space-y-3 border-t border-neutral-100 p-3">
          <FieldGrid>
            <Field label="الحضور" wide><input name="attendees" maxLength={500} placeholder="مثال: أ. محمد (المدير العام)، أ. سارة (الموارد البشرية)، ومن طرفنا: خالد" className="input" /></Field>
            <Field label="ما نوقش وما اتُّفق عليه" wide><textarea name="minutes" rows={4} maxLength={5000} className="input" /></Field>
          </FieldGrid>
          <p className="text-sm font-medium">بنود العمل (المطلوب، المسؤول، الموعد)</p>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <input name="act_title" maxLength={300} placeholder={`البند ${i + 1}`} aria-label={`بند العمل ${i + 1}`} className="input" />
              <select name="act_user" defaultValue="" aria-label={`مسؤول البند ${i + 1}`} className="input">
                <option value="">المسؤول —</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
              <input name="act_due" type="date" aria-label={`موعد البند ${i + 1}`} className="input" dir="ltr" />
            </div>
          ))}
        </div>
      </details>
    </ActionForm>
  );
}

export function InteractionList({ items, user, showClient }: { items: InteractionRow[]; user: CurrentUser; showClient?: boolean }) {
  if (items.length === 0) return <div className="card p-8 text-center text-neutral-500">لا يوجد تواصل مسجّل</div>;
  const today = endOfToday();
  return (
    <ol className="space-y-3">
      {items.map((it) => {
        const Icon = ICONS[it.type];
        const due = it.followUpAt && !it.followUpDone;
        const late = due && it.followUpAt! < new Date();
        const isToday = due && !late && it.followUpAt! <= today;
        return (
          <li key={it.id} className="card p-4 flex gap-3">
            <div className="w-9 h-9 shrink-0 rounded-full bg-brand-50 text-brand-700 flex items-center justify-center"><Icon size={17} /></div>
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 text-sm">
                <span className="font-semibold">{INTERACTION_TYPE_LABELS[it.type]}</span>
                {showClient && <Link href={`/clients/directory/${it.client.id}`} className="link">{it.client.name}</Link>}
                {it.company && (
                  <Link href={`/clients/companies/${it.company.id}`} className="flex items-center gap-1 text-neutral-600 hover:underline">
                    <Building2 size={13} />{it.company.name}
                  </Link>
                )}
                <span className="text-xs text-neutral-500">{formatDateTime(it.occurredAt)} · {it.createdBy.name}</span>
              </div>
              <p className="text-sm whitespace-pre-line">{it.summary}</p>
              {(it.attendees || it.minutes) && (
                <details className="rounded-lg bg-neutral-50 p-2 text-sm">
                  <summary className="cursor-pointer select-none text-xs font-semibold text-neutral-600">محضر {it.type === "VISIT" ? "الزيارة" : "الاجتماع"}</summary>
                  {it.attendees && <p className="mt-1 text-xs text-neutral-600"><b>الحضور:</b> {it.attendees}</p>}
                  {it.minutes && <p className="mt-1 whitespace-pre-line break-words">{it.minutes}</p>}
                </details>
              )}
              {it.actions.length > 0 && (
                <ul className="space-y-1 text-xs">
                  {it.actions.map((a) => {
                    const lateA = !a.doneAt && a.dueAt && a.dueAt < new Date();
                    return (
                      <li key={a.id} className="flex flex-wrap items-center gap-2">
                        <form action={toggleMeetingAction}>
                          <input type="hidden" name="id" value={a.id} />
                          <button aria-label={a.doneAt ? "إلغاء الإنجاز" : "تم الإنجاز"} className={`flex size-4 items-center justify-center rounded border ${a.doneAt ? "border-emerald-500 bg-emerald-500 text-white" : "border-neutral-300"}`}>{a.doneAt && <Check size={11} />}</button>
                        </form>
                        <span className={a.doneAt ? "text-neutral-400 line-through" : ""}>{a.title}</span>
                        <span className={lateA ? "text-rose-600" : "text-neutral-500"}>{[a.assignee?.name, a.dueAt && formatDate(a.dueAt)].filter(Boolean).join(" · ")}{lateA && " (متأخر)"}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {it.followUpAt && (
                <div className={`mt-2 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-xs ${
                  it.followUpDone ? "bg-neutral-50 text-neutral-500 line-through"
                  : late ? "bg-rose-50 text-rose-700" : isToday ? "bg-amber-50 text-amber-800" : "bg-sky-50 text-sky-800"}`}>
                  <CalendarClock size={14} />
                  <span>متابعة {late ? "متأخرة" : isToday ? "اليوم" : ""}: {formatDateTime(it.followUpAt)}</span>
                  {it.assignee && <span>· {it.assignee.name}</span>}
                  {it.followUpNote && <span>· {it.followUpNote}</span>}
                </div>
              )}
            </div>
            <div className="flex flex-col gap-2 items-end">
              {it.followUpAt && (
                <form action={toggleFollowUp}>
                  <input type="hidden" name="id" value={it.id} />
                  <button className={`flex items-center gap-1 text-xs rounded-lg px-2 py-1 ${it.followUpDone ? "text-neutral-500 hover:bg-neutral-100" : "text-emerald-700 bg-emerald-50 hover:bg-emerald-100"}`}>
                    <Check size={14} /> {it.followUpDone ? "إلغاء الإتمام" : "تمت المتابعة"}
                  </button>
                </form>
              )}
              {(can(user, "clients", "MANAGE") || it.createdById === user.id) && (
                <form action={deleteInteraction}>
                  <input type="hidden" name="id" value={it.id} />
                  <button className="text-rose-600 text-xs flex items-center gap-1 hover:underline"><Trash2 size={13} /> حذف</button>
                </form>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
