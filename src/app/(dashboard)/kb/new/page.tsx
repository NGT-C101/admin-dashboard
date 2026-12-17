import { ArticleForm } from "@/components/kb/KbParts";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isKbEditor, kbDepartments } from "@/lib/kb-server";

export const metadata = { title: "مقال جديد — قاعدة المعرفة" };

export default async function NewArticlePage() {
  const user = await requireUser();
  const [categories, departments] = await Promise.all([
    db.kbCategory.findMany({ orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    kbDepartments(),
  ]);
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="مقال جديد" subtitle="اكتب ما تعرفه بخطوات واضحة — يراجعه المحررون قبل نشره"
        crumbs={[{ label: "قاعدة المعرفة", href: "/kb" }, { label: "مقال جديد" }]} />
      <div className="card p-5"><ArticleForm categories={categories} departments={departments} editor={isKbEditor(user)} /></div>
    </div>
  );
}
