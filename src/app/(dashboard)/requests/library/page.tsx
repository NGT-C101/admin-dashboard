// مكتبة الإجراءات الحكومية: دليل مرجعي لكل خدمة مجمّع حسب الجهة
import Link from "next/link";
import { BarChart3, BellRing, BookOpen, FileText, ListChecks, Package, Timer } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatSAR } from "@/lib/format";
import { recentChangeSince } from "@/lib/gov-library";
import { arNormalize } from "@/lib/ar-search";

export const metadata = { title: "مكتبة الإجراءات الحكومية" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireSection("requests");
  const { q } = await searchParams;
  const since = recentChangeSince();
  const services = await db.serviceType.findMany({
    where: { active: true },
    orderBy: [{ govEntity: { order: "asc" } }, { order: "asc" }],
    select: {
      id: true, name: true, slaDays: true, steps: true, requiredDocs: true, stdGovFees: true, guide: true, guideUpdatedAt: true,
      govEntity: { select: { id: true, name: true } },
      guideChanges: { where: { createdAt: { gte: since } }, select: { id: true }, take: 1 },
      _count: { select: { transactions: { where: { stage: { kind: "OPEN" } } } } },
    },
  });
  const nq = q?.trim() ? arNormalize(q.trim()) : "";
  const list = nq ? services.filter((s) => arNormalize(`${s.name} ${s.govEntity?.name ?? ""} ${s.guide ?? ""}`).includes(nq)) : services;
  const groups = Object.entries(Object.groupBy(list, (s) => s.govEntity?.name ?? "خدمات عامة"));
  const documented = services.filter((s) => s.guide || s.steps.length || s.requiredDocs.length).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="مكتبة الإجراءات الحكومية"
        subtitle={`مرجع موحّد لكل خدمة: الشروط والمستندات والخطوات والرسوم وآخر تغييرات الجهة — موثّق منها ${documented} من ${services.length} خدمة.`}
        crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "مكتبة الإجراءات" }]}
        actions={<>
          <Link href="/requests/services/insights" prefetch={false} className="btn-secondary"><BarChart3 size={16} /> لوحة الخدمات</Link>
          <Link href="/requests/bundles" prefetch={false} className="btn-secondary"><Package size={16} /> باقات الخدمات</Link>
        </>}
      />
      <SearchBox placeholder="ابحث باسم الخدمة أو الجهة أو كلمة من الدليل" defaultValue={q} />
      {groups.length === 0 && <div className="card p-8 text-center text-sm text-neutral-600">لا توجد خدمات مطابقة.</div>}
      {groups.map(([entity, rows]) => (
        <section key={entity} className="space-y-3">
          <h2 className="font-display text-lg font-bold text-gold-300">{entity} <span className="text-sm font-normal text-navy-200">({rows!.length})</span></h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows!.map((s) => (
              <Link key={s.id} href={`/requests/library/${s.id}`} prefetch={false} className="card block space-y-2 p-4 transition hover:-translate-y-0.5 hover:shadow-lg">
                <div className="flex items-start gap-2">
                  <BookOpen size={18} className="mt-0.5 shrink-0 text-gold-600" aria-hidden="true" />
                  <h3 className="flex-1 font-semibold text-navy-900">{s.name}</h3>
                  {s.guideChanges.length > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800"><BellRing size={12} aria-hidden="true" /> تغيير جديد</span>}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-600">
                  <span className="inline-flex items-center gap-1"><Timer size={13} aria-hidden="true" /> {s.slaDays ? `${s.slaDays} يوم` : "مدة غير محددة"}</span>
                  <span className="inline-flex items-center gap-1"><ListChecks size={13} aria-hidden="true" /> {s.steps.length} خطوات</span>
                  <span className="inline-flex items-center gap-1"><FileText size={13} aria-hidden="true" /> {s.requiredDocs.length} مستندات</span>
                  {s.stdGovFees != null && <span>رسوم: {formatSAR(Number(s.stdGovFees))}</span>}
                </div>
                <div className="flex items-center justify-between text-[11px] text-neutral-500">
                  <span>{s._count.transactions ? `${s._count.transactions} معاملة جارية` : "لا معاملات جارية"}</span>
                  <span>{s.guideUpdatedAt ? `حُدّث ${formatDate(s.guideUpdatedAt)}` : s.guide ? "" : "لم يُوثّق الدليل بعد"}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
