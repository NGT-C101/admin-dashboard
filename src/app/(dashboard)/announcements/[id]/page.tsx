import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Download, Eye, FileText, Image as ImageIcon, Trash2 } from "lucide-react";
import { AnnouncementForm, RichText } from "@/components/announcements/AnnouncementParts";
import ActionForm from "@/components/ui/ActionForm";
import SignFields from "@/components/signature/SignFields";
import SignatureStamp from "@/components/signature/SignatureStamp";
import { latestSignature } from "@/lib/signature";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import { CATEGORY_LABELS, CATEGORY_STYLES, audienceUserIds, canPublish, userDepartment, visibleWhere } from "@/lib/announcements";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { acknowledge, archiveAnnouncement, deleteAnnouncementFile, markRead, remindPending, toggleCheer } from "../actions";

const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} ميجا` : `${Math.max(1, Math.round(n / 1024))} ك.ب`);

export default async function AnnouncementPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const publisher = canPublish(user);
  const dept = await userDepartment(user);
  const a = await db.announcement.findFirst({
    where: { AND: [{ id }, publisher ? {} : visibleWhere(user, dept)] },
    include: { createdBy: { select: { name: true } }, files: true },
  });
  if (!a) notFound();
  await markRead(a.id);
  const [mine, cheers, reads] = await Promise.all([
    db.announcementRead.findUnique({ where: { announcementId_userId: { announcementId: a.id, userId: user.id } } }),
    db.announcementRead.findMany({ where: { announcementId: a.id, cheeredAt: { not: null } }, include: { user: { select: { name: true } } }, orderBy: { cheeredAt: "asc" } }),
    publisher ? db.announcementRead.findMany({ where: { announcementId: a.id }, select: { userId: true, readAt: true, ackAt: true } }) : [],
  ]);

  // إحصاءات الناشر
  let stats: { audience: number; read: number; acked: number; notRead: string[]; notAcked: string[] } | null = null;
  if (publisher) {
    const ids = await audienceUserIds(a.departments);
    const byUser = new Map(reads.map((r) => [r.userId, r]));
    const names = new Map((await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    stats = {
      audience: ids.length,
      read: ids.filter((i) => byUser.has(i)).length,
      acked: ids.filter((i) => byUser.get(i)?.ackAt).length,
      notRead: ids.filter((i) => !byUser.has(i)).map((i) => names.get(i) ?? "—"),
      notAcked: ids.filter((i) => !byUser.get(i)?.ackAt).map((i) => names.get(i) ?? "—"),
    };
  }
  const depts = publisher
    ? (await db.employee.findMany({ where: { orgDepartment: { not: null } }, distinct: ["orgDepartment"], select: { orgDepartment: true }, orderBy: { orgDepartment: "asc" } })).map((d) => d.orgDepartment!)
    : [];
  const scheduled = a.publishAt > new Date();
  const cheered = !!mine?.cheeredAt;
  const mySig = a.requireAck && mine?.ackAt ? await latestSignature("ANNOUNCEMENT_ACK", a.id, user.id) : null;

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader title={a.title} crumbs={[{ label: "الإعلانات", href: "/announcements" }, { label: CATEGORY_LABELS[a.category] }]} />

      <article className={`card p-6 space-y-4 ${a.urgent ? "ring-2 ring-red-400" : ""}`}>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge className={CATEGORY_STYLES[a.category]}>{CATEGORY_LABELS[a.category]}</Badge>
          {a.urgent && <Badge className="bg-red-50 text-red-700 ring-red-200">عاجل</Badge>}
          {scheduled && <Badge className="bg-neutral-100 text-neutral-700 ring-neutral-200">مجدول للنشر: {formatDateTime(a.publishAt)}</Badge>}
          {a.archivedAt && <Badge className="bg-neutral-100 text-neutral-600 ring-neutral-200">مؤرشف</Badge>}
          <span className="text-neutral-500">{a.createdBy?.name ?? "تلقائي"} · {formatDateTime(a.publishAt)}</span>
          {a.departments.length > 0 && <span className="text-neutral-500">· إلى: {a.departments.join("، ")}</span>}
        </div>
        <RichText text={a.body} className="text-[15px] text-neutral-800" />

        {a.files.length > 0 && (
          <ul className="grid gap-2 sm:grid-cols-2">
            {a.files.map((f) => (
              <li key={f.id} className="flex items-center gap-3 rounded-xl border border-neutral-200 p-3">
                <span className="size-9 shrink-0 rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-600" aria-hidden="true">
                  {f.mimeType === "application/pdf" ? <FileText size={17} /> : <ImageIcon size={17} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{f.fileName}</span>
                  <span className="text-xs text-neutral-500">{kb(f.size)}</span>
                </span>
                <a href={`/api/announcements/file/${f.id}`} target="_blank" rel="noopener" className="p-1.5 text-neutral-600 hover:text-navy-900" aria-label={`عرض ${f.fileName}`}><Eye size={17} /></a>
                <a href={`/api/announcements/file/${f.id}?download`} className="p-1.5 text-neutral-600 hover:text-navy-900" aria-label={`تنزيل ${f.fileName}`}><Download size={17} /></a>
                {publisher && (
                  <form action={deleteAnnouncementFile}>
                    <input type="hidden" name="fileId" value={f.id} />
                    <button className="p-1.5 text-red-600 hover:text-red-800" aria-label={`حذف ${f.fileName}`}><Trash2 size={16} /></button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-neutral-100 pt-4">
          {a.requireAck && (mine?.ackAt ? (
            <span className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                <CheckCircle2 size={16} /> أقررت بالاطلاع في {formatDateTime(mine.ackAt)}
              </span>
              {mySig && <SignatureStamp sig={mySig} label="توقيعي على الإقرار" compact />}
            </span>
          ) : !scheduled && !a.archivedAt && (
            <div className="w-full">
              <ActionForm action={acknowledge} submitLabel="اطلعت على الإعلان وأقر بما فيه — توقيع" resetOnSuccess={false}>
                <input type="hidden" name="id" value={a.id} />
                <SignFields />
              </ActionForm>
            </div>
          ))}
          {!scheduled && !a.archivedAt && (
            <form action={toggleCheer}>
              <input type="hidden" name="id" value={a.id} />
              <button className={`btn-secondary ${cheered ? "ring-2 ring-gold-400" : ""}`} aria-pressed={cheered}>
                👏 {a.category === "CONGRATS" ? "تهنئة" : "شكراً"} {cheers.length > 0 && <span className="tabular-nums">({cheers.length})</span>}
              </button>
            </form>
          )}
          {cheers.length > 0 && <span className="text-xs text-neutral-500">{cheers.slice(0, 8).map((c) => c.user.name).join("، ")}{cheers.length > 8 ? ` و${cheers.length - 8} آخرون` : ""}</span>}
        </div>
      </article>

      {publisher && stats && (
        <section className="card p-5 space-y-4">
          <h2 className="font-semibold">متابعة الإعلان</h2>
          <div className="grid gap-3 sm:grid-cols-3 text-center">
            <div className="rounded-xl bg-neutral-50 p-3"><div className="text-xs text-neutral-500">الموجّه إليهم</div><div className="text-2xl font-bold tabular-nums">{stats.audience}</div></div>
            <div className="rounded-xl bg-neutral-50 p-3"><div className="text-xs text-neutral-500">قرأوه</div><div className="text-2xl font-bold tabular-nums">{stats.read}</div></div>
            {a.requireAck && <div className="rounded-xl bg-neutral-50 p-3"><div className="text-xs text-neutral-500">أقرّوا</div><div className="text-2xl font-bold tabular-nums text-emerald-700">{stats.acked}</div></div>}
          </div>
          {a.requireAck && stats.notAcked.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm"><span className="text-neutral-500">لم يُقرّوا بعد ({stats.notAcked.length}): </span>{stats.notAcked.join("، ")}</p>
              <ActionForm action={remindPending} submitLabel="إرسال تذكير لمن لم يُقرّ">
                <input type="hidden" name="id" value={a.id} />
              </ActionForm>
            </div>
          )}
          {!a.requireAck && stats.notRead.length > 0 && stats.notRead.length <= 40 && (
            <p className="text-sm"><span className="text-neutral-500">لم يقرأوه بعد ({stats.notRead.length}): </span>{stats.notRead.join("، ")}</p>
          )}
        </section>
      )}

      {publisher && (
        <div className="space-y-3">
          <Collapsible label="تعديل الإعلان"><AnnouncementForm a={a} departments={depts} /></Collapsible>
          <form action={archiveAnnouncement}>
            <input type="hidden" name="id" value={a.id} />
            <button className="btn-secondary">{a.archivedAt ? "إعادة نشر الإعلان (إلغاء الأرشفة)" : "أرشفة الإعلان (إخفاؤه عن الجميع)"}</button>
          </form>
        </div>
      )}
      <Link href="/announcements" className="text-sm link">← كل الإعلانات</Link>
    </div>
  );
}
