// سجل الأخطاء: أخطاء السيرفر والمتصفح مجمّعة، مع عدد التكرار وآخر ظهور — يساعد الدعم الفني بدل الصور
import Link from "next/link";
import { Bug, CheckCircle2, Globe, Monitor, Server } from "lucide-react";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { requireAdmin } from "@/lib/auth";
import { baseDb } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { DAY_MS } from "@/lib/time";
import { resolveError } from "./actions";

export const metadata = { title: "سجل الأخطاء" };
export const dynamic = "force-dynamic";

export default async function ErrorsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requireAdmin();
  const showAll = (await searchParams).show === "all";
  const since = new Date(Date.now() - DAY_MS);
  const [groups, open, today, server] = await Promise.all([
    baseDb.errorGroup.findMany({ where: showAll ? {} : { resolvedAt: null }, orderBy: { lastAt: "desc" }, take: 100 }),
    baseDb.errorGroup.count({ where: { resolvedAt: null } }),
    baseDb.errorGroup.count({ where: { lastAt: { gte: since } } }),
    baseDb.errorGroup.count({ where: { resolvedAt: null, source: "server" } }),
  ]);
  const users = await baseDb.user.findMany({ where: { id: { in: [...new Set(groups.map((g) => g.lastUserId).filter((x): x is string => !!x))] } }, select: { id: true, name: true } });
  const nameOf = new Map(users.map((u) => [u.id, u.name]));

  return (
    <div className="space-y-6">
      <PageHeader title="سجل الأخطاء" crumbs={[{ label: "الإعدادات", href: "/settings" }, { label: "سجل الأخطاء" }]}
        subtitle="أي خطأ يظهر لموظف أو في السيرفر يُسجَّل هنا تلقائياً، ويصلك تنبيه لو ظهرت أخطاء جديدة." />

      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="أخطاء مفتوحة" value={open} icon={Bug} tone={open ? "text-rose-300" : "text-emerald-300"} />
        <Kpi label="ظهرت آخر 24 ساعة" value={today} icon={Globe} />
        <Kpi label="من السيرفر" value={server} icon={Server} />
      </div>

      <section className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">{showAll ? "كل الأخطاء (آخر 60 يوماً)" : "الأخطاء المفتوحة"}</h2>
          <Link href={showAll ? "/settings/errors" : "/settings/errors?show=all"} className="ms-auto text-sm font-semibold text-gold-700 hover:underline">
            {showAll ? "المفتوحة فقط" : "عرض المحلولة أيضاً"}
          </Link>
          {open > 0 && (
            <form action={resolveError}>
              <input type="hidden" name="id" value="all" />
              <button className="btn-secondary !py-1.5 text-sm"><CheckCircle2 size={15} aria-hidden="true" /> تعليم الكل كمحلول</button>
            </form>
          )}
        </div>

        {groups.length === 0 ? (
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800"><CheckCircle2 size={18} aria-hidden="true" /> لا توجد أخطاء — كل شيء يعمل بشكل سليم.</p>
        ) : (
          <ul className="err-list divide-y divide-neutral-200/70">
            {groups.map((g) => (
              <li key={g.id} className="py-3" data-resolved={g.resolvedAt ? "1" : undefined}>
                <div className="flex flex-wrap items-start gap-3">
                  <span className={`err-src ${g.source === "server" ? "is-server" : "is-client"}`} title={g.source === "server" ? "السيرفر" : "متصفح الموظف"}>
                    {g.source === "server" ? <Server size={14} aria-hidden="true" /> : <Monitor size={14} aria-hidden="true" />}
                    {g.source === "server" ? "سيرفر" : "متصفح"}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p dir="ltr" className="err-msg text-left font-mono text-[13px] break-words">{g.message}</p>
                    <p className="text-xs text-neutral-600">
                      الصفحة: <bdi dir="ltr" className="font-mono">{g.path}</bdi>
                      {" · "}تكرر <b>{g.count}</b> مرة
                      {" · "}آخر مرة {formatDateTime(g.lastAt)}
                      {g.lastUserId && nameOf.get(g.lastUserId) ? <> · عند {nameOf.get(g.lastUserId)}</> : null}
                      {g.digest ? <> · الرمز <bdi dir="ltr" className="font-mono">{g.digest}</bdi></> : null}
                    </p>
                    {g.stack && (
                      <details className="text-xs">
                        <summary className="cursor-pointer font-semibold text-neutral-600">التفاصيل الفنية</summary>
                        <pre dir="ltr" className="mt-1 max-h-60 overflow-auto rounded-lg bg-neutral-900 p-3 text-left text-[11px] leading-5 text-neutral-100">{g.stack}</pre>
                      </details>
                    )}
                  </div>
                  {g.resolvedAt ? (
                    <span className="text-xs font-semibold text-emerald-700">✓ محلول</span>
                  ) : (
                    <form action={resolveError}>
                      <input type="hidden" name="id" value={g.id} />
                      <button className="btn-secondary !py-1 !px-2.5 text-xs">تم الحل</button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
