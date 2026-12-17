// عرض مقال في قاعدة المعرفة: المحتوى، والتقييم، والنسخ السابقة، وإجراءات المراجعة والنشر
import Link from "next/link";
import { notFound } from "next/navigation";
import { Eye, Pencil, Pin, ThumbsDown, ThumbsUp } from "lucide-react";
import { ArticleBody } from "@/components/kb/KbParts";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime } from "@/lib/format";
import { REVIEW_LABELS, STATUS_LABELS, STATUS_STYLES, headingsOf, helpfulPct, kbNumber, parseBody, reviewState } from "@/lib/kb";
import { canEditKb, isKbEditor, kbVisibleWhere } from "@/lib/kb-server";
import { riyadhToday } from "@/lib/time";
import { deleteArticle, markReviewed, rateArticle, restoreRevision, setArticleStatus, togglePin } from "../actions";

export const metadata = { title: "قاعدة المعرفة" };
export const dynamic = "force-dynamic";

export default async function ArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const a = await db.kbArticle.findFirst({
    where: { AND: [{ id }, await kbVisibleWhere(user)] },
    include: {
      category: { select: { id: true, name: true } }, author: { select: { name: true } }, updatedBy: { select: { name: true } },
      revisions: { orderBy: { createdAt: "desc" }, take: 30, select: { id: true, title: true, note: true, createdAt: true, editor: { select: { name: true } } } },
    },
  });
  if (!a) notFound();
  const editor = isKbEditor(user);
  const mine = a.authorId === user.id;
  const today = riyadhToday();
  // تُحسب القراءة لغير الكاتب على المقال المنشور
  if (a.status === "PUBLISHED" && !mine) await db.kbArticle.update({ where: { id }, data: { views: { increment: 1 } } });

  const [yes, no, myRating, comments, related] = await Promise.all([
    db.kbFeedback.count({ where: { articleId: id, helpful: true } }),
    db.kbFeedback.count({ where: { articleId: id, helpful: false } }),
    db.kbFeedback.findUnique({ where: { articleId_userId: { articleId: id, userId: user.id } }, select: { helpful: true } }),
    editor || mine ? db.kbFeedback.findMany({ where: { articleId: id, helpful: false, comment: { not: null } }, orderBy: { updatedAt: "desc" }, take: 20, select: { id: true, comment: true, updatedAt: true, user: { select: { name: true } } } }) : [],
    a.categoryId || a.tags.length
      ? db.kbArticle.findMany({
          where: { AND: [{ id: { not: id } }, { status: "PUBLISHED" }, await kbVisibleWhere(user), { OR: [...(a.categoryId ? [{ categoryId: a.categoryId }] : []), ...(a.tags.length ? [{ tags: { hasSome: a.tags } }] : [])] }] },
          orderBy: { views: "desc" }, take: 5, select: { id: true, title: true },
        })
      : [],
  ]);
  const blocks = parseBody(a.body);
  const toc = headingsOf(blocks);
  const rs = a.status === "PUBLISHED" ? reviewState(a.reviewDue, today) : "none";
  const pct = helpfulPct(yes, no);

  return (
    <div className="space-y-6">
      <PageHeader title={a.title} subtitle={a.summary ?? undefined}
        crumbs={[{ label: "قاعدة المعرفة", href: "/kb" }, ...(a.category ? [{ label: a.category.name, href: `/kb?c=${a.category.id}` }] : []), { label: kbNumber(a.number) }]}
        actions={canEditKb(user, a) && <Link href={`/kb/${id}/edit`} className="btn-primary"><Pencil size={16} aria-hidden="true" /> تعديل</Link>} />

      {a.status !== "PUBLISHED" && (
        <div className={`card flex flex-wrap items-center gap-3 p-4 text-sm ring-1 ${STATUS_STYLES[a.status]}`}>
          <strong>{STATUS_LABELS[a.status]}</strong>
          <span>
            {a.status === "DRAFT" && "لا يراه إلا كاتبه والمحررون. أرسله للمراجعة من «تعديل» عند اكتماله."}
            {a.status === "IN_REVIEW" && "ينتظر مراجعة المحررين ونشره."}
            {a.status === "ARCHIVED" && "مخفي عن الموظفين."}
          </span>
        </div>
      )}
      {rs === "due" && (
        <div className="card flex flex-wrap items-center gap-3 p-4 text-sm text-rose-800 ring-1 ring-rose-200">
          <span className="flex-1">حان موعد المراجعة الدورية لهذا المقال ({formatDate(a.reviewDue!)}). تأكد أن معلوماته ما زالت صحيحة.</span>
          {(editor || mine) && <ActionForm action={markReviewed} submitLabel="راجعتُه وهو صحيح" resetOnSuccess={false}><input type="hidden" name="id" value={id} /></ActionForm>}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <article className="card min-w-0 p-6">
          {toc.length >= 3 && (
            <nav className="mb-6 rounded-xl bg-neutral-50 p-4 text-sm" aria-label="محتويات المقال">
              <p className="mb-2 font-bold text-navy-900">المحتويات</p>
              <ol className="list-decimal space-y-1 ps-5">{toc.map((h) => <li key={h.i}><a href={`#s${h.i}`} className="hover:underline">{h.text}</a></li>)}</ol>
            </nav>
          )}
          <ArticleBody body={a.body} blocks={blocks} />
          {a.tags.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-2 border-t border-neutral-100 pt-4 text-xs">
              {a.tags.map((t) => <Link key={t} href={`/kb?tag=${encodeURIComponent(t)}`} prefetch={false} className="rounded-full bg-neutral-100 px-3 py-1 text-navy-800 hover:bg-neutral-200">#{t}</Link>)}
            </div>
          )}
        </article>

        <aside className="space-y-4">
          <section className="card space-y-2 p-4 text-sm">
            <Meta k="الرقم"><span dir="ltr" className="tabular-nums">{kbNumber(a.number)}</span></Meta>
            <Meta k="الكاتب">{a.author.name}</Meta>
            <Meta k="آخر تحديث">{formatDate(a.updatedAt)}{a.updatedBy && a.updatedBy.name !== a.author.name ? ` · ${a.updatedBy.name}` : ""}</Meta>
            {a.publishedAt && <Meta k="نُشر">{formatDate(a.publishedAt)}</Meta>}
            <Meta k="يظهر لـ">{a.departments.length ? a.departments.join("، ") : "كل الموظفين"}</Meta>
            <Meta k="المراجعة">{a.reviewEvery ? `${REVIEW_LABELS[a.reviewEvery] ?? `كل ${a.reviewEvery} أشهر`}${a.reviewDue ? ` · القادمة ${formatDate(a.reviewDue)}` : ""}` : "بلا مراجعة دورية"}</Meta>
            <Meta k="القراءات"><span className="inline-flex items-center gap-1"><Eye size={14} aria-hidden="true" /> {a.views}</span></Meta>
            <Meta k="أفاد">{pct === null ? `${yes + no} تقييم` : `${pct}% من ${yes + no}`}</Meta>
          </section>

          {editor && (
            <section className="card space-y-3 p-4">
              <h2 className="text-sm font-bold text-navy-900">إجراءات المحرر</h2>
              {a.status !== "PUBLISHED" && a.status !== "ARCHIVED" && (
                <ActionForm action={setArticleStatus} submitLabel="نشر المقال" resetOnSuccess={false}>
                  <input type="hidden" name="id" value={id} /><input type="hidden" name="to" value="PUBLISHED" />
                </ActionForm>
              )}
              {a.status === "IN_REVIEW" && (
                <Collapsible label="إعادة للكاتب بملاحظات">
                  <ActionForm action={setArticleStatus} submitLabel="إعادة للكاتب">
                    <input type="hidden" name="id" value={id} /><input type="hidden" name="to" value="DRAFT" />
                    <textarea name="note" required rows={3} maxLength={300} className="input" aria-label="ملاحظات للكاتب" placeholder="ما الذي يحتاج تعديلاً؟" />
                  </ActionForm>
                </Collapsible>
              )}
              {a.status === "PUBLISHED" && (
                <form action={togglePin}>
                  <input type="hidden" name="id" value={id} />
                  <button className="btn-secondary w-full"><Pin size={16} aria-hidden="true" /> {a.pinned ? "إلغاء التثبيت" : "تثبيت أعلى القائمة"}</button>
                </form>
              )}
              {a.status === "PUBLISHED" && (
                <ActionForm action={setArticleStatus} submitLabel="أرشفة" confirm="أرشفة المقال؟ لن يظهر للموظفين." resetOnSuccess={false}>
                  <input type="hidden" name="id" value={id} /><input type="hidden" name="to" value="ARCHIVED" />
                </ActionForm>
              )}
              {a.status === "ARCHIVED" && (
                <ActionForm action={setArticleStatus} submitLabel="إعادة النشر" resetOnSuccess={false}>
                  <input type="hidden" name="id" value={id} /><input type="hidden" name="to" value="RESTORE" />
                </ActionForm>
              )}
              <ConfirmForm action={deleteArticle} fields={{ id }} label="حذف نهائي" confirm="حذف المقال ونسخه وتقييماته نهائياً؟" className="btn-danger w-full !py-1.5" />
            </section>
          )}
          {!editor && mine && a.status === "DRAFT" && (
            <section className="card p-4"><ConfirmForm action={deleteArticle} fields={{ id }} label="حذف المسودة" confirm="حذف المسودة نهائياً؟" className="btn-danger w-full !py-1.5" /></section>
          )}

          {related.length > 0 && (
            <section className="card p-4">
              <h2 className="mb-2 text-sm font-bold text-navy-900">مقالات ذات صلة</h2>
              <ul className="space-y-1.5 text-sm">{related.map((r) => <li key={r.id}><Link href={`/kb/${r.id}`} prefetch={false} className="hover:underline">{r.title}</Link></li>)}</ul>
            </section>
          )}
        </aside>
      </div>

      {a.status === "PUBLISHED" && (
        <section id="feedback" className="card scroll-mt-24 p-5">
          <h2 className="mb-3 text-base font-bold text-navy-900">هل أفادك هذا المقال؟</h2>
          <ActionForm action={rateArticle} submitLabel="إرسال التقييم" resetOnSuccess={false}>
            <input type="hidden" name="id" value={id} />
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" name="helpful" value="1" defaultChecked={myRating?.helpful !== false} className="size-4 accent-brand-600" /> <ThumbsUp size={16} aria-hidden="true" /> نعم، أفادني</label>
              <label className="flex items-center gap-2"><input type="radio" name="helpful" value="0" defaultChecked={myRating?.helpful === false} className="size-4 accent-brand-600" /> <ThumbsDown size={16} aria-hidden="true" /> لا، يحتاج تحسيناً</label>
            </div>
            <textarea name="comment" rows={2} maxLength={500} className="input" aria-label="ملاحظة" placeholder="عند «لا»: ما الناقص أو غير الصحيح؟ (تصل للكاتب)" />
          </ActionForm>
          {comments.length > 0 && (
            <div className="mt-5 border-t border-neutral-100 pt-4">
              <h3 className="mb-2 text-sm font-bold text-navy-900">ملاحظات التحسين</h3>
              <ul className="space-y-2 text-sm">
                {comments.map((c) => <li key={c.id} className="rounded-lg bg-neutral-50 p-3"><p className="whitespace-pre-line">{c.comment}</p><p className="mt-1 text-xs text-neutral-500">{c.user.name} · {formatDate(c.updatedAt)}</p></li>)}
              </ul>
            </div>
          )}
        </section>
      )}

      {a.revisions.length > 0 && (editor || mine) && (
        <Collapsible label={`النسخ السابقة (${a.revisions.length})`}>
          <ul className="divide-y divide-neutral-100 text-sm">
            {a.revisions.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{r.title}</span>
                  <span className="block text-xs text-neutral-500">{formatDateTime(r.createdAt)} · عدّل بعدها {r.editor.name}{r.note ? ` · ${r.note}` : ""}</span>
                </span>
                {editor && (
                  <ActionForm action={restoreRevision} submitLabel="استرجاع هذه النسخة" confirm="استرجاع هذه النسخة؟ تُحفظ النسخة الحالية في السجل." resetOnSuccess={false}>
                    <input type="hidden" name="revisionId" value={r.id} />
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        </Collapsible>
      )}
    </div>
  );
}

function Meta({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="flex justify-between gap-3"><span className="shrink-0 text-neutral-500">{k}</span><span className="min-w-0 text-end">{children}</span></div>;
}
