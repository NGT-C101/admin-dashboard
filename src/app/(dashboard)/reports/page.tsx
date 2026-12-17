import Link from "next/link";
import { redirect } from "next/navigation";
import { Download, FileBarChart2, Share2, Trash2 } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import DateField from "@/components/ui/DateField";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatSAR } from "@/lib/format";
import { configQuery, parseConfig, reportOptions, runReport, sourceOf, sourcesFor, type ColDef } from "@/lib/report-builder";
import { deleteReport, saveReport, toggleShareReport } from "./actions";

export const dynamic = "force-dynamic";
const SHOW = 300;

const cell = (c: ColDef, v: unknown) => {
  if (v === null || v === undefined || v === "") return "—";
  if (c.type === "date") return formatDate(v as Date);
  if (c.type === "money") return formatSAR(v as number);
  return String(v);
};

// منشئ التقارير: اختر المصدر والأعمدة والتصفية والتجميع، ثم اعرض أو صدّر أو احفظ
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const allowed = sourcesFor(user);
  if (!allowed.length) redirect("/");
  const sp = await searchParams;
  const source = sourceOf(String(sp.src ?? "")) && allowed.some((s) => s.key === sp.src) ? sourceOf(String(sp.src))! : allowed[0];
  const cfg = parseConfig(sp, source);
  const ran = sp.run === "1" || !!sp.r;
  const [opts, saved, result] = await Promise.all([
    reportOptions(source),
    db.savedReport.findMany({
      where: { source: { in: allowed.map((s) => s.key) }, OR: [{ createdById: user.id }, { shared: true }] },
      orderBy: { name: "asc" }, select: { id: true, name: true, source: true, config: true, shared: true, createdById: true, createdBy: { select: { name: true } } },
    }),
    ran ? runReport(user, source, cfg) : null,
  ]);
  const query = configQuery(cfg);
  const current = typeof sp.r === "string" ? saved.find((s) => s.id === sp.r) : undefined;
  const numCols = result?.cols.filter((c) => c.type === "money" || c.type === "number") ?? [];
  const groupCol = cfg.g ? source.cols.find((c) => c.key === cfg.g) : undefined;

  return (
    <div className="space-y-6">
      <PageHeader title="منشئ التقارير" subtitle="تقارير مخصصة من بيانات الأقسام المتاحة لك — تُعرض وتُصدَّر وتُحفظ" crumbs={[{ label: "الرئيسية", href: "/" }, { label: "منشئ التقارير" }]} />

      {saved.length > 0 && (
        <div className="card p-4">
          <h2 className="mb-2 text-sm font-semibold">التقارير المحفوظة</h2>
          <div className="flex flex-wrap gap-2">
            {saved.map((s) => {
              const q = (s.config as { q?: string })?.q ?? `src=${s.source}`;
              const active = current?.id === s.id;
              return (
                <span key={s.id} className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm ${active ? "border-navy-600 bg-navy-50 dark:bg-navy-900/40" : "border-neutral-200 dark:border-white/10"}`}>
                  <Link href={`/reports?${q}&r=${s.id}`} prefetch={false} className="font-medium hover:underline">{s.name}</Link>
                  <span className="text-xs text-neutral-500">· {sourceOf(s.source)?.label}{s.createdById !== user.id ? ` · ${s.createdBy.name}` : s.shared ? " · مشترك" : ""}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      <nav className="flex flex-wrap gap-2" aria-label="مصدر البيانات">
        {allowed.map((s) => (
          <Link key={s.key} href={`/reports?src=${s.key}`} prefetch={false}
            className={`rounded-full px-4 py-1.5 text-sm font-medium ${s.key === source.key ? "bg-navy-800 text-white" : "bg-white text-navy-800 ring-1 ring-neutral-200 hover:bg-neutral-50 dark:bg-white/5 dark:text-neutral-200 dark:ring-white/10"}`}>
            {s.label}
          </Link>
        ))}
      </nav>

      <form className="card space-y-4 p-4 text-sm print:hidden">
        <input type="hidden" name="src" value={source.key} />
        <input type="hidden" name="run" value="1" />
        <fieldset>
          <legend className="mb-2 font-semibold">الأعمدة</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {source.cols.map((c) => (
              <label key={c.key} className="inline-flex items-center gap-1.5">
                <input type="checkbox" name="c" value={c.key} defaultChecked={cfg.c.includes(c.key)} className="size-4 accent-navy-700" />
                {c.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1"><span className="block text-xs text-neutral-500">{source.dateLabel} — من</span><DateField name="from" defaultValue={cfg.from} /></label>
          <label className="space-y-1"><span className="block text-xs text-neutral-500">إلى</span><DateField name="to" defaultValue={cfg.to} /></label>
          <label className="space-y-1"><span className="block text-xs text-neutral-500">{source.statusLabel}</span>
            <select name="st" defaultValue={cfg.st} className="input"><option value="">الكل</option>{source.statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
          </label>
          <label className="space-y-1"><span className="block text-xs text-neutral-500">{source.userLabel}</span>
            <select name="u" defaultValue={cfg.u} className="input"><option value="">الكل</option>{source.userLabel === "المسؤول" && <option value="none">بلا مسؤول</option>}{opts.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
          </label>
          {source.hasService && (
            <>
              <label className="space-y-1"><span className="block text-xs text-neutral-500">الخدمة</span>
                <select name="sv" defaultValue={cfg.sv} className="input"><option value="">الكل</option>{opts.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              </label>
              <label className="space-y-1"><span className="block text-xs text-neutral-500">الإدارة المنفّذة</span>
                <select name="un" defaultValue={cfg.un} className="input"><option value="">الكل</option>{opts.units.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              </label>
            </>
          )}
          <label className="space-y-1"><span className="block text-xs text-neutral-500">تجميع حسب</span>
            <select name="g" defaultValue={cfg.g} className="input"><option value="">بلا تجميع</option>{source.cols.filter((c) => c.group).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary"><FileBarChart2 className="size-4" aria-hidden /> عرض التقرير</button>
          <Link href={`/reports?src=${source.key}`} prefetch={false} className="btn-secondary">إعادة الضبط</Link>
        </div>
      </form>

      {result && (
        <>
          <div className="flex flex-wrap items-center gap-3 print:hidden">
            <div className="text-sm"><b className="tabular-nums">{result.rows.length.toLocaleString("en")}</b> سجل{result.truncated && <span className="ms-2 text-amber-700">(عُرض أول {result.rows.length.toLocaleString("en")} فقط — ضيّق التصفية)</span>}</div>
            <a href={`/api/reports/export?${query}`} className="btn-secondary ms-auto"><Download className="size-4" aria-hidden /> تصدير Excel</a>
            {current && (current.createdById === user.id || user.isAdmin) && (
              <>
                {current.createdById === user.id && (
                  <form action={toggleShareReport}><input type="hidden" name="id" value={current.id} />
                    <button className="btn-secondary"><Share2 className="size-4" aria-hidden /> {current.shared ? "إلغاء المشاركة" : "مشاركة مع الفريق"}</button>
                  </form>
                )}
                <form action={deleteReport}><input type="hidden" name="id" value={current.id} />
                  <button className="btn-secondary text-rose-700"><Trash2 className="size-4" aria-hidden /> حذف «{current.name}»</button>
                </form>
              </>
            )}
          </div>

          {!current && (
            <Collapsible label="حفظ هذا التقرير">
              <ActionForm action={saveReport} submitLabel="حفظ التقرير" className="flex flex-wrap items-end gap-3 text-sm">
                <input type="hidden" name="query" value={query} />
                <label className="min-w-60 flex-1 space-y-1"><span className="block text-xs text-neutral-500">اسم التقرير</span><input name="name" required maxLength={80} className="input" placeholder="مثال: معاملات الشهر حسب المسؤول" /></label>
                <label className="inline-flex items-center gap-1.5 pb-2"><input type="checkbox" name="shared" className="size-4 accent-navy-700" /> مشاركة مع من له صلاحية {source.label}</label>
              </ActionForm>
            </Collapsible>
          )}

          {result.groups && groupCol && (
            <div className="card overflow-x-auto p-0">
              <table className="table">
                <thead><tr><th>{groupCol.label}</th><th>العدد</th>{numCols.map((c) => <th key={c.key}>مجموع {c.label}</th>)}<th className="w-1/4">النسبة</th></tr></thead>
                <tbody>
                  {result.groups.map((g) => (
                    <tr key={g.key}>
                      <td className="font-medium">{g.key}</td>
                      <td className="tabular-nums">{g.count}</td>
                      {numCols.map((c) => <td key={c.key} className="whitespace-nowrap tabular-nums">{c.type === "money" ? formatSAR(g.sums[c.key]) : g.sums[c.key]}</td>)}
                      <td>
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/10"><div className="h-full rounded-full bg-navy-600" style={{ width: `${Math.round((g.count / Math.max(1, result.rows.length)) * 100)}%` }} /></div>
                          <span className="w-10 text-xs tabular-nums text-neutral-500">{Math.round((g.count / Math.max(1, result.rows.length)) * 100)}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr className="font-bold"><td>الإجمالي</td><td className="tabular-nums">{result.rows.length}</td>{numCols.map((c) => <td key={c.key} className="whitespace-nowrap tabular-nums">{c.type === "money" ? formatSAR(result.sums[c.key]) : result.sums[c.key]}</td>)}<td /></tr></tfoot>
              </table>
            </div>
          )}

          <div className="card overflow-x-auto p-0">
            <table className="table">
              <thead><tr>{result.cols.map((c) => <th key={c.key} className="whitespace-nowrap">{c.label}</th>)}</tr></thead>
              <tbody>
                {result.rows.length === 0 && <tr><td colSpan={result.cols.length} className="py-8 text-center text-neutral-500">لا توجد سجلات مطابقة</td></tr>}
                {result.rows.slice(0, SHOW).map((r, i) => (
                  <tr key={i}>{result.cols.map((c) => <td key={c.key} className={c.type === "text" && (c.key === "title" || c.key === "summary") ? "min-w-56" : "whitespace-nowrap tabular-nums"}>{cell(c, r[c.key])}</td>)}</tr>
                ))}
              </tbody>
              {numCols.length > 0 && result.rows.length > 0 && (
                <tfoot><tr className="font-bold">{result.cols.map((c, i) => <td key={c.key} className="whitespace-nowrap tabular-nums">{c.type === "money" ? formatSAR(result.sums[c.key]) : c.type === "number" ? result.sums[c.key] : i === 0 ? "الإجمالي" : ""}</td>)}</tr></tfoot>
              )}
            </table>
            {result.rows.length > SHOW && <p className="border-t p-3 text-center text-xs text-neutral-500 dark:border-white/10">يُعرض أول {SHOW} سجل هنا — صدّر إلى Excel لرؤية الكل</p>}
          </div>
        </>
      )}
    </div>
  );
}
