import { notFound, redirect } from "next/navigation";
import { ArticleForm } from "@/components/kb/KbParts";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { kbNumber } from "@/lib/kb";
import { canEditKb, isKbEditor, kbDepartments } from "@/lib/kb-server";

export const metadata = { title: "تعديل مقال — قاعدة المعرفة" };

export default async function EditArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const a = await db.kbArticle.findUnique({ where: { id } });
  if (!a) notFound();
  if (!canEditKb(user, a)) redirect(`/kb/${id}`);
  const [categories, departments] = await Promise.all([
    db.kbCategory.findMany({ orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    kbDepartments(),
  ]);
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title={`تعديل ${kbNumber(a.number)}`} subtitle={a.title}
        crumbs={[{ label: "قاعدة المعرفة", href: "/kb" }, { label: kbNumber(a.number), href: `/kb/${id}` }, { label: "تعديل" }]} />
      <div className="card p-5"><ArticleForm a={a} categories={categories} departments={departments} editor={isKbEditor(user)} /></div>
    </div>
  );
}
