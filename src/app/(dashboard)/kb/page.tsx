// قاعدة المعرفة الداخلية: أدلة العمل والإجراءات والأسئلة المتكررة — بحث وتصنيف ومراجعة دورية
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { BookOpen, ClipboardCheck, Clock, Pin, Plus } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import ConfirmForm from "@/components/ui/ConfirmForm";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { STATUS_LABELS, STATUS_STYLES, kbNumber, snippet } from "@/lib/kb";
import { isKbEditor, kbPublishedWhere } from "@/lib/kb-server";
import { riyadhToday } from "@/lib/time";
import { deleteCategory, saveCategory } from "./actions";

export const metadata = { title: "قاعدة المعرفة" };
export const dynamic = "force-dynamic";

type Tab = "all" | "mine" | "review" | "due" | "archived" | "categories";

export default async function KbPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; c?: string; tag?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const editor = isKbEditor(user);
  const today = riyadhToday();
  const tabs: { k: Tab; label: string }[] = [
    { k: "all", label: "المقالات" },
    { k: "mine", label: "مقالاتي" },
    ...(editor ? [{ k: "review" as const, label: "بانتظار المراجعة" }, { k: "due" as const, label: "حان موعد مراجعتها" }, { k: "archived" as const, label: "المؤرشفة" }, { k: "categories" as const, label: "التصنيفات" }] : []),
  ];
  const tab: Tab = tabs.some((t) => t.k === sp.tab) ? (sp.tab as Tab) : "all";
  const q = (sp.q ?? "").trim().slice(0, 80);
  const pub = await kbPublishedWhere(user);

  const [published, inReview, due, categories, popular] = await Promise.all([
    db.kbArticle.count({ where: pub }),
    editor ? db.kbArticle.count({ where: { status: "IN_REVIEW" } }) : db.kbArticle.count({ where: { authorId: user.id, status: "IN_REVIEW" } }),
    editor ? db.kbArticle.count({ where: { status: "PUBLISHED", reviewDue: { lte: today } } }) : db.kbArticle.count({ where: { authorId: user.id, status: "PUBLISHED", reviewDue: { lte: today } } }),
    db.kbCategory.findMany({ orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true, order: true, _count: { select: { articles: { where: pub } } } } }),
    db.kbArticle.findMany({ where: pub, orderBy: { views: "desc" }, take: 5, select: { id: true, title: true, views: true } }),
  ]);

  const href = (p: Record<string, string | undefined>) => {
    const u = new URLSearchParams(Object.entries({ tab: tab === "all" ? undefined : tab, q: q || undefined, c: sp.c, tag: sp.tag, ...p }).filter(([, v]) => v) as [string, string][]);
    const s = u.toString();
    return s ? `/kb?${s}` : "/kb";
  };
  const chip = (on: boolean) => `rounded-full px-3 py-1 ${on ? "bg-navy-900 text-white" : "bg-white ring-1 ring-neutral-200"}`;

  return (
    <div className="space-y-6">
      <PageHeader title="قاعدة المعرفة" subtitle="أدلة العمل والإجراءات والأسئلة المتكررة في مكان واحد — ابحث قبل أن تسأل، وشارك ما تعرفه"
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "قاعدة المعرفة" }]}
        actions={<Link href="/kb/new" className="btn-primary"><Plus size={16} aria-hidden="true" /> مقال جديد</Link>} />

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Kpi label="مقالات منشورة" value={published} icon={BookOpen} />
        <Kpi label="التصنيفات" value={categories.length} icon={Pin} />
        <Kpi label={editor ? "بانتظار المراجعة" : "مقالاتي بانتظار المراجعة"} value={inReview} tone={inReview ? "text-gold-300" : "text-white"} icon={ClipboardCheck} />
        <Kpi label={editor ? "حان موعد مراجعتها" : "مقالاتي المستحقة للمراجعة"} value={due} tone={due ? "text-rose-300" : "text-white"} icon={Clock} />
      </div>

      <nav className="flex flex-wrap gap-1 text-sm" aria-label="عرض قاعدة المعرفة">
        {tabs.map((t) => (
          <Link key={t.k} href={t.k === "all" ? "/kb" : `/kb?tab=${t.k}`} prefetch={false} aria-current={tab === t.k ? "page" : undefined}
            className={`rounded-full px-4 py-1.5 ${tab === t.k ? "bg-navy-900 text-white" : "bg-white ring-1 ring-neutral-200"}`}>{t.label}</Link>
        ))}
      </nav>

      {tab === "all" && (
        <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
          <div className="min-w-0 space-y-4">
            <SearchBox placeholder="ابحث في العناوين والمحتوى والوسوم…" defaultValue={q} />
            <div className="flex flex-wrap gap-1 text-xs">
              <Link href={href({ c: undefined })} prefetch={false} className={chip(!sp.c)}>كل التصنيفات</Link>
              {categories.filter((c) => c._count.articles).map((c) => (
                <Link key={c.id} href={href({ c: c.id })} prefetch={false} className={chip(sp.c === c.id)}>{c.name} ({c._count.articles})</Link>
              ))}
              {sp.tag && <Link href={href({ tag: undefined })} prefetch={false} className={chip(true)}>#{sp.tag} ✕</Link>}
            </div>
            <ArticleList where={{ AND: [pub, ...filters(q, sp.c, sp.tag)] }} q={q} pinnedFirst />
          </div>
          <aside className="space-y-4">
            <section className="card p-4">
              <h2 className="mb-2 text-sm font-bold text-navy-900">الأكثر قراءة</h2>
              {popular.length ? (
                <ol className="list-decimal space-y-1.5 ps-5 text-sm">
                  {popular.map((a) => <li key={a.id}><Link href={`/kb/${a.id}`} prefetch={false} className="hover:underline">{a.title}</Link></li>)}
                </ol>
              ) : <p className="text-xs text-neutral-500">لا توجد مقالات بعد.</p>}
            </section>
            <section className="card p-4 text-xs leading-6 text-neutral-600">
              <h2 className="mb-1 text-sm font-bold text-navy-900">كيف تعمل؟</h2>
              يكتب أي موظف مقالاً ويرسله للمراجعة، ويراجعه المحررون (أصحاب الإدارة الكاملة) وينشرونه.
              تُحفظ كل نسخة سابقة، ويُذكَّر الكاتب حين يحين موعد مراجعة المقال الدورية.
            </section>
          </aside>
        </div>
      )}
      {tab === "mine" && <ArticleList where={{ authorId: user.id, status: { not: "ARCHIVED" } }} q="" showStatus />}
      {tab === "review" && <ArticleList where={{ status: "IN_REVIEW" }} q="" showStatus empty="لا مقالات بانتظار المراجعة." />}
      {tab === "due" && <ArticleList where={{ status: "PUBLISHED", reviewDue: { lte: today } }} q="" showStatus showReview empty="كل المقالات المنشورة محدّثة." />}
      {tab === "archived" && <ArticleList where={{ status: "ARCHIVED" }} q="" showStatus empty="لا مقالات مؤرشفة." />}
      {tab === "categories" && (
        <section className="card space-y-4 p-5">
          <Collapsible label="تصنيف جديد">
            <ActionForm action={saveCategory} submitLabel="إضافة">
              <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
                <input name="name" required maxLength={60} placeholder="اسم التصنيف (مثل: الجوازات، الحسابات، سياسات الشركة)" className="input" aria-label="اسم التصنيف" />
                <input name="order" type="number" min={0} max={999} defaultValue={categories.length} className="input" aria-label="الترتيب" />
              </div>
            </ActionForm>
          </Collapsible>
          <ul className="divide-y divide-neutral-100">
            {categories.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                <ActionForm action={saveCategory} submitLabel="حفظ" resetOnSuccess={false} className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={c.id} />
                  <input name="name" required maxLength={60} defaultValue={c.name} className="input min-w-0 flex-1" aria-label="اسم التصنيف" />
                  <input name="order" type="number" min={0} max={999} defaultValue={c.order} className="input w-20" aria-label="الترتيب" />
                </ActionForm>
                <span className="text-xs text-neutral-500">{c._count.articles} منشور</span>
                <ConfirmForm action={deleteCategory} fields={{ id: c.id }} label="حذف" confirm="حذف التصنيف؟ تبقى مقالاته بلا تصنيف." />
              </li>
            ))}
            {categories.length === 0 && <li className="py-6 text-center text-sm text-neutral-500">لا تصنيفات بعد.</li>}
          </ul>
        </section>
      )}
    </div>
  );
}

function filters(q: string, c?: string, tag?: string): Prisma.KbArticleWhereInput[] {
  const out: Prisma.KbArticleWhereInput[] = [];
  if (q) {
    const m = q.match(/^KB-?(\d+)$/i);
    out.push({ OR: [
      { title: { contains: q, mode: "insensitive" } }, { summary: { contains: q, mode: "insensitive" } },
      { body: { contains: q, mode: "insensitive" } }, { tags: { has: q } },
      ...(m ? [{ number: Number(m[1]) }] : []),
    ] });
  }
  if (c) out.push({ categoryId: c });
  if (tag) out.push({ tags: { has: tag } });
  return out;
}

async function ArticleList({ where, q, pinnedFirst, showStatus, showReview, empty = "لا توجد مقالات مطابقة." }: {
  where: Prisma.KbArticleWhereInput; q: string; pinnedFirst?: boolean; showStatus?: boolean; showReview?: boolean; empty?: string;
}) {
  const rows = await db.kbArticle.findMany({
    where, take: 100,
    orderBy: [...(pinnedFirst ? [{ pinned: "desc" as const }] : []), { updatedAt: "desc" }],
    select: {
      id: true, number: true, title: true, summary: true, body: true, status: true, pinned: true, tags: true, updatedAt: true, reviewDue: true,
      category: { select: { name: true } }, author: { select: { name: true } },
    },
  });
  if (!rows.length) return <p className="card p-8 text-center text-sm text-neutral-500">{empty}</p>;
  return (
    <ul className="card divide-y divide-neutral-100 overflow-hidden">
      {rows.map((a) => (
        <li key={a.id} className="px-5 py-4">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-500">
            {a.pinned && <span className="inline-flex items-center gap-1 font-semibold text-gold-700"><Pin size={12} aria-hidden="true" /> مثبّت</span>}
            <span dir="ltr" className="tabular-nums">{kbNumber(a.number)}</span>
            {a.category && <span>· {a.category.name}</span>}
            {showStatus && <span className={`rounded-full px-2 py-0.5 ring-1 ${STATUS_STYLES[a.status]}`}>{STATUS_LABELS[a.status]}</span>}
          </div>
          <Link href={`/kb/${a.id}`} prefetch={false} className="mt-1 block font-display text-base font-bold text-navy-900 hover:underline">{a.title}</Link>
          <p className="mt-1 line-clamp-2 text-sm text-neutral-600">{q ? snippet(a.body, q) : a.summary || snippet(a.body, "", 140)}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
            <span>{a.author.name} · حُدّث {formatDate(a.updatedAt)}</span>
            {showReview && a.reviewDue && <span className="font-semibold text-rose-700">موعد المراجعة {formatDate(a.reviewDue)}</span>}
            {a.tags.slice(0, 4).map((t) => <Link key={t} href={`/kb?tag=${encodeURIComponent(t)}`} prefetch={false} className="text-navy-700 hover:underline">#{t}</Link>)}
          </div>
        </li>
      ))}
    </ul>
  );
}
