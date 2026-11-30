// مكونات الإعلانات: النموذج، البطاقة، شريط الرئيسية، والنص مع الروابط
import Link from "next/link";
import type { Announcement, AnnouncementCategory } from "@prisma/client";
import { AlertTriangle, CheckCircle2, Megaphone, Paperclip, Pin } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import DateField from "@/components/ui/DateField";
import { Field, FieldGrid } from "@/components/ui/Field";
import { createAnnouncement, updateAnnouncement } from "@/app/(dashboard)/announcements/actions";
import { CATEGORY_LABELS, CATEGORY_STYLES, MAX_FILES } from "@/lib/announcements";
import { formatDateTime } from "@/lib/format";

// «2026-12-01T09:30» بتوقيت الرياض لحقول التاريخ والوقت
const riyadhInput = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 16);

export function AnnouncementForm({ a, departments }: { a?: Announcement; departments: string[] }) {
  const scheduled = a && a.publishAt > new Date();
  return (
    <ActionForm action={a ? updateAnnouncement : createAnnouncement} submitLabel={a ? "حفظ التعديلات" : "نشر الإعلان"} resetOnSuccess={!a}>
      {a && <input type="hidden" name="id" value={a.id} />}
      <FieldGrid>
        <Field label="العنوان *" wide><input name="title" required maxLength={200} defaultValue={a?.title} className="input" /></Field>
        <Field label="التصنيف">
          <select name="category" defaultValue={a?.category ?? "GENERAL"} className="input">
            {(Object.keys(CATEGORY_LABELS) as AnnouncementCategory[]).map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
          </select>
        </Field>
        <Field label="نص الإعلان *" wide><textarea name="body" required rows={7} maxLength={10000} defaultValue={a?.body} className="input" /></Field>
      </FieldGrid>

      <fieldset className="space-y-2">
        <legend className="text-sm text-neutral-600 mb-1">الموجّه إليهم</legend>
        <p className="text-xs text-neutral-500">بدون اختيار = كل الموظفين. أو اختر إدارة أو أكثر:</p>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {departments.map((d) => (
            <label key={d} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="departments" value={d} defaultChecked={a?.departments.includes(d)} className="size-4 accent-brand-600" /> {d}
            </label>
          ))}
          {departments.length === 0 && <span className="text-xs text-neutral-400">لا توجد إدارات مسجلة في ملفات الموظفين.</span>}
        </div>
      </fieldset>

      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="requireAck" defaultChecked={a?.requireAck} className="size-4 accent-brand-600" /> يتطلب «اطلعت وأقر» من كل موظف</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="pinned" defaultChecked={a?.pinned ?? true} className="size-4 accent-brand-600" /> تثبيت في الصفحة الرئيسية</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="urgent" defaultChecked={a?.urgent} className="size-4 accent-brand-600" /> عاجل (لون مميز)</label>
      </div>

      <FieldGrid>
        <div className="space-y-1">
          <span className="text-sm text-neutral-600">موعد النشر (فارغ = الآن)</span>
          <DateField name="publishAt" withTime defaultTime="08:00" defaultValue={scheduled ? riyadhInput(a!.publishAt) : undefined} ariaLabel="موعد النشر" />
        </div>
        <div className="space-y-1">
          <span className="text-sm text-neutral-600">يختفي من الرئيسية بعد (اختياري)</span>
          <DateField name="expiresAt" defaultValue={a?.expiresAt ? riyadhInput(a.expiresAt).slice(0, 10) : undefined} ariaLabel="تاريخ انتهاء الإعلان" />
        </div>
        <Field label={`مرفقات (PDF أو صور، حتى ${MAX_FILES}، الإجمالي 10 ميجا)`}>
          <input name="files" type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" className="input" />
        </Field>
      </FieldGrid>
    </ActionForm>
  );
}

// النص مع تحويل الروابط إلى روابط قابلة للنقر
export function RichText({ text, className = "" }: { text: string; className?: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <p className={`whitespace-pre-line leading-7 ${className}`}>
      {parts.map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="link break-all" dir="ltr">{p}</a> : p))}
    </p>
  );
}

type Card = Pick<Announcement, "id" | "title" | "body" | "category" | "urgent" | "pinned" | "requireAck" | "publishAt" | "expiresAt" | "archivedAt" | "departments"> & {
  createdBy: { name: string } | null; files: { id: string }[]; _count?: { reads: number };
};

export function AnnouncementCard({ a, read, acked, stats }: { a: Card; read: boolean; acked: boolean; stats?: { audience: number; reads: number; acks: number } }) {
  const scheduled = a.publishAt > new Date();
  return (
    <li>
      <Link href={`/announcements/${a.id}`} className={`block p-4 hover:bg-neutral-50 ${a.urgent ? "border-r-4 border-red-500" : ""} ${read ? "" : "bg-amber-50/50"}`}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge className={CATEGORY_STYLES[a.category]}>{CATEGORY_LABELS[a.category]}</Badge>
          {a.urgent && <Badge className="bg-red-50 text-red-700 ring-red-200">عاجل</Badge>}
          {a.pinned && <Pin size={14} className="text-gold-600" aria-label="مثبت" />}
          {scheduled && <Badge className="bg-neutral-100 text-neutral-700 ring-neutral-200">مجدول: {formatDateTime(a.publishAt)}</Badge>}
          {a.archivedAt && <Badge className="bg-neutral-100 text-neutral-600 ring-neutral-200">مؤرشف</Badge>}
          {a.requireAck && (acked
            ? <span className="inline-flex items-center gap-1 text-xs text-emerald-700"><CheckCircle2 size={14} /> أقررت بالاطلاع</span>
            : <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700"><AlertTriangle size={14} /> بانتظار إقرارك</span>)}
          {!read && <span className="size-2 rounded-full bg-brand-600" aria-label="غير مقروء" />}
        </div>
        <h3 className={`mt-1.5 ${read ? "font-medium" : "font-bold"} text-navy-900`}>{a.title}</h3>
        <p className="text-sm text-neutral-600 line-clamp-2">{a.body}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-neutral-400">
          <span>{formatDateTime(a.publishAt)}</span>
          <span>{a.createdBy?.name ?? "تلقائي"}</span>
          {a.departments.length > 0 && <span>إلى: {a.departments.join("، ")}</span>}
          {a.files.length > 0 && <span className="inline-flex items-center gap-1"><Paperclip size={12} /> {a.files.length}</span>}
          {stats && <span className="text-neutral-500">قرأه {stats.reads} من {stats.audience}{a.requireAck ? ` · أقرّ ${stats.acks}` : ""}</span>}
        </p>
      </Link>
    </li>
  );
}

// شريط الإعلانات أعلى الرئيسية
export function AnnouncementsStrip({ items }: { items: (Pick<Announcement, "id" | "title" | "body" | "category" | "urgent" | "requireAck"> & { unread: boolean; needsAck: boolean })[] }) {
  if (!items.length) return null;
  return (
    <section aria-label="الإعلانات" className="space-y-2">
      {items.map((a) => (
        <Link key={a.id} href={`/announcements/${a.id}`}
          className={`flex items-start gap-3 rounded-2xl border p-4 backdrop-blur hover:bg-white/10 ${a.urgent ? "border-red-400/60 bg-red-500/15" : a.category === "CONGRATS" ? "border-rose-300/40 bg-rose-400/10" : "border-gold-400/40 bg-white/5"}`}>
          <span className={`size-9 shrink-0 rounded-xl flex items-center justify-center ${a.urgent ? "bg-red-500 text-white" : "bg-gold-500 text-navy-950"}`} aria-hidden="true">
            {a.category === "CONGRATS" ? "🎉" : <Megaphone size={17} />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className={`text-white ${a.unread ? "font-bold" : "font-medium"}`}>{a.title}</span>
              {a.needsAck && <span className="rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-semibold text-white">يتطلب إقرارك</span>}
              {a.unread && !a.needsAck && <span className="rounded-full bg-gold-500 px-2 py-0.5 text-[11px] font-semibold text-navy-950">جديد</span>}
            </span>
            <span className="block text-sm text-navy-100 line-clamp-1">{a.body}</span>
          </span>
        </Link>
      ))}
      <Link href="/announcements" className="inline-block text-sm text-gold-300 hover:underline">كل الإعلانات ←</Link>
    </section>
  );
}
