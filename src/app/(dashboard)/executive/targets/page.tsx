import Link from "next/link";
import { redirect } from "next/navigation";
import { Copy } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import { MonthField } from "@/components/ui/DateField";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { canSeeExecutive, monthKeyOf, monthLabel } from "@/lib/executive";
import { formatSAR } from "@/lib/format";
import { riyadhToday } from "@/lib/time";
import { METRICS, METRIC_LABELS, METRIC_SHORT, STATE_LABELS, unitTargetsData, type TargetState } from "@/lib/unit-targets";
import { copyPrevTargets, saveTargets } from "./actions";

export const dynamic = "force-dynamic";

const TONE: Record<TargetState, { bar: string; chip: string }> = {
  done: { bar: "bg-emerald-600", chip: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-400/30" },
  track: { bar: "bg-navy-600", chip: "bg-navy-50 text-navy-800 ring-navy-200 dark:bg-white/10 dark:text-navy-100 dark:ring-white/20" },
  behind: { bar: "bg-amber-500", chip: "bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-400/30" },
  none: { bar: "bg-neutral-300", chip: "bg-neutral-100 text-neutral-600 ring-neutral-200 dark:bg-white/5 dark:text-neutral-400 dark:ring-white/10" },
};
const fmt = (m: string, v: number) => (m === "REVENUE" ? formatSAR(v) : v.toLocaleString("en"));

// مستهدفات الإدارات الشهرية: المحقّق مقابل المستهدف مع الوتيرة المتوقعة حتى اليوم
export default async function TargetsPage({ searchParams }: { searchParams: Promise<{ month?: string; all?: string }> }) {
  const user = await requireUser();
  if (!(await canSeeExecutive(user))) redirect("/");
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : monthKeyOf(riyadhToday());
  const { rows: allRows, elapsed, summary } = await unitTargetsData(month);
  const showAll = sp.all === "1";
  const rows = showAll ? allRows : allRows.filter((r) => r.metrics.some((m) => m.target || m.actual));
  const hidden = allRows.length - rows.length;
  const sections = new Map<string, { name: string; rows: typeof rows }>();
  for (const r of rows) {
    const s = sections.get(r.section.id) ?? { name: r.section.name, rows: [] };
    s.rows.push(r);
    sections.set(r.section.id, s);
  }
  const pace = Math.round(elapsed * 100);

  return (
    <div className="space-y-6">
      <PageHeader title="مستهدفات الإدارات" subtitle="المحقّق مقابل المستهدف الشهري لكل إدارة حسب الخدمات المنسوبة إليها"
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "الإدارة التنفيذية", href: "/executive" }, { label: "مستهدفات الإدارات" }]} />

      <form className="card flex flex-wrap items-end gap-3 p-4 text-sm print:hidden">
        <label className="space-y-1"><span className="block text-xs text-neutral-500">الشهر</span><MonthField name="month" defaultValue={month} /></label>
        <button className="btn-primary">عرض</button>
        <span className="text-xs text-neutral-500">{elapsed >= 1 ? "شهر منتهٍ" : elapsed <= 0 ? "شهر قادم" : `مضى ${pace}% من الشهر — الوتيرة المتوقعة حتى اليوم موضّحة بالخط على كل شريط`}</span>
      </form>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="المستهدفات المحددة" value={summary.total} />
        <Stat label="تحققت" value={summary.done} tone="text-emerald-700 dark:text-emerald-300" />
        <Stat label="على المسار" value={summary.track} />
        <Stat label="متأخرة" value={summary.behind} tone={summary.behind ? "text-amber-700 dark:text-amber-300" : undefined} />
      </div>

      {rows.length === 0 ? (
        <div className="card p-8 text-center text-sm text-neutral-500">{allRows.length ? "لا مستهدفات ولا حركة على الإدارات في هذا الشهر. حدّد المستهدفات من الأسفل." : <>لا توجد إدارات بعد. <Link href="/org" className="link">أضف الأقسام والإدارات</Link></>}</div>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="table min-w-[880px]">
            <thead><tr><th>الإدارة</th>{METRICS.map((m) => <th key={m} className="w-[26%]">{METRIC_LABELS[m]}</th>)}</tr></thead>
            <tbody>
              {[...sections.entries()].map(([id, s]) => [
                <tr key={`s-${id}`} className="bg-neutral-50 dark:bg-white/5"><td colSpan={4} className="font-bold"><Link href={`/org/${id}`} className="link">{s.name}</Link></td></tr>,
                ...s.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="ps-6"><div className="font-medium">{r.name}</div>{r.manager && <div className="text-xs text-neutral-500">{r.manager.fullName}</div>}</td>
                    {r.metrics.map((m) => (
                      <td key={m.metric}>
                        <div className="flex items-baseline justify-between gap-2 text-sm">
                          <span className="font-semibold tabular-nums">{fmt(m.metric, m.actual)}</span>
                          <span className="text-xs text-neutral-500 tabular-nums">{m.target ? `من ${fmt(m.metric, m.target)}` : "—"}</span>
                        </div>
                        {m.target ? (
                          <>
                            <div className="relative mt-1.5 h-2 rounded-full bg-neutral-100 dark:bg-white/10" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, m.pct ?? 0)} aria-label={`${METRIC_SHORT[m.metric]} ${m.pct}%`}>
                              <div className={`h-full rounded-full ${TONE[m.state].bar}`} style={{ width: `${Math.min(100, m.pct ?? 0)}%` }} />
                              {elapsed > 0 && elapsed < 1 && <span className="absolute -top-0.5 h-3 w-0.5 rounded bg-neutral-500 dark:bg-neutral-300" style={{ insetInlineStart: `${pace}%` }} title="الوتيرة المتوقعة حتى اليوم" />}
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-xs">
                              <span className={`rounded-full px-2 py-0.5 ring-1 ${TONE[m.state].chip}`}>{STATE_LABELS[m.state]}</span>
                              <span className="tabular-nums text-neutral-500">{m.pct}%</span>
                            </div>
                          </>
                        ) : null}
                      </td>
                    ))}
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        </div>
      )}
      {(hidden > 0 || showAll) && (
        <p className="text-sm"><Link href={`/executive/targets?month=${month}${showAll ? "" : "&all=1"}`} prefetch={false} className="link">{showAll ? "إخفاء الإدارات بلا مستهدف أو حركة" : `عرض كل الإدارات (${hidden} بلا مستهدف أو حركة)`}</Link></p>
      )}
      <p className="text-xs text-neutral-500">تُنسب المعاملات والإيرادات للإدارة عبر «الإدارة المنفّذة» في إعداد الخدمة. <Link href="/requests/services" className="link">ربط الخدمات بالإدارات</Link></p>

      {user.isAdmin && allRows.length > 0 && (
        <div className="space-y-3 print:hidden">
          <Collapsible label={`تحديد مستهدفات ${monthLabel(month)}`}>
            <div className="space-y-3">
              <form action={copyPrevTargets}>
                <input type="hidden" name="month" value={month} />
                <button className="btn-secondary text-sm"><Copy className="size-4" aria-hidden /> نسخ مستهدفات الشهر السابق للخانات الفارغة</button>
              </form>
              <ActionForm action={saveTargets} submitLabel="حفظ المستهدفات" resetOnSuccess={false} className="space-y-3">
                <input type="hidden" name="month" value={month} />
                <div className="overflow-x-auto">
                  <table className="table min-w-[640px]">
                    <thead><tr><th>الإدارة</th>{METRICS.map((m) => <th key={m}>{METRIC_LABELS[m]}</th>)}</tr></thead>
                    <tbody>
                      {allRows.map((r) => (
                        <tr key={r.id}>
                          <td><span className="text-xs text-neutral-500">{r.section.name} · </span>{r.name}</td>
                          {r.metrics.map((m) => (
                            <td key={m.metric}>
                              <input name={`t_${r.id}_${m.metric}`} defaultValue={m.target ?? ""} inputMode="decimal" dir="ltr" className="input !w-32 text-center" aria-label={`${r.name} — ${METRIC_LABELS[m.metric]}`} placeholder="—" />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-neutral-500">اترك الخانة فارغة لإلغاء المستهدف.</p>
              </ActionForm>
            </div>
          </Collapsible>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="card p-4">
      <div className="text-sm text-neutral-500">{label}</div>
      <div className={`stat-value ${tone ?? ""}`}>{value}</div>
    </div>
  );
}
