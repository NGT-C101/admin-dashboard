import { MODULE_COLORS, SEARCH_GROUP_MODULE } from "@/lib/module-colors";
import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { requireUser } from "@/lib/auth";
import { MIN_QUERY, globalSearch } from "@/lib/search";

export const metadata = { title: "نتائج البحث" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireUser();
  const q = ((await searchParams).q ?? "").trim();
  const groups = q.length >= MIN_QUERY ? await globalSearch(user, q, 20) : [];
  const total = groups.reduce((s, g) => s + g.hits.length, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="البحث في المنصة" crumbs={[{ label: "الرئيسية", href: "/" }, { label: "البحث" }]} />
      <div className="card p-4">
        <SearchBox placeholder="ابحث بالاسم، أو رقم المعاملة (NGT2026-00042)، أو رقم الهوية، أو الجوال، أو رقم الخطاب…" defaultValue={q} />
        <p className="mt-2 text-xs text-neutral-500">
          يشمل البحث الأقسام التي لديك صلاحية عليها فقط. يمكنك فتح البحث من أي صفحة بالاختصار Ctrl+K (أو ⌘K على أجهزة Mac).
        </p>
      </div>

      {q.length > 0 && q.length < MIN_QUERY && <div className="card p-6 text-center text-neutral-600">يرجى كتابة حرفين على الأقل.</div>}
      {q.length >= MIN_QUERY && total === 0 && <div className="card p-6 text-center text-neutral-600">لا توجد نتائج مطابقة لـ«{q}».</div>}
      {total > 0 && <p className="text-sm text-navy-100">النتائج عن «{q}»</p>}

      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        {groups.map((g) => (
          <section key={g.key} className="card p-0 overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-5 py-3 border-b border-neutral-100">
              <h2 className="font-semibold text-navy-900">
                <span aria-hidden="true" className="ml-2 inline-block size-2.5 rounded-full align-middle" style={{ background: MODULE_COLORS[SEARCH_GROUP_MODULE[g.key] ?? "requests"].solid }} />{g.label} <span className="mr-1 rounded-full bg-neutral-100 px-2 text-xs text-neutral-600 tabular-nums">{g.hits.length}{g.hits.length === 20 ? "+" : ""}</span>
              </h2>
              <Link href={g.more} className="link text-sm">فتح القسم بهذا البحث</Link>
            </div>
            <ul className="divide-y divide-neutral-100">
              {g.hits.map((h) => (
                <li key={h.id}>
                  <Link href={h.href} className="flex items-center gap-3 px-5 py-3 hover:bg-neutral-50">
                    <span className="flex-1 min-w-0">
                      <span className="block truncate text-sm font-medium text-navy-900">{h.title}</span>
                      {h.sub && <span className="block truncate text-xs text-neutral-500">{h.sub}</span>}
                    </span>
                    {h.tag && <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">{h.tag}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
