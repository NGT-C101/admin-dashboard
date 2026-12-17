// سجل المخاطر: المصفوفة (الحالي أو المستهدف)، القائمة مرتبة بالدرجة، المراجعات المستحقة، والمخاطر المقترحة من بيانات المنصة
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertOctagon, CalendarClock, ListChecks, ShieldAlert } from "lucide-react";
import { LevelBadge, RiskMatrix } from "@/components/risks/RiskParts";
import ActionForm from "@/components/ui/ActionForm";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { canSeeRisks, riskSignals } from "@/lib/risk-server";
import { RISK_CATEGORY_LABELS, RISK_STATUS_LABELS, byScore, reviewDue, riskLevel, riskMatrix, riskNumber, riskScore, riskTrend } from "@/lib/risks";
import { riyadhToday } from "@/lib/time";
import { addSignalRisk } from "./actions";

export const metadata = { title: "سجل المخاطر" };
const TREND = { up: "↑ ارتفع", down: "↓ انخفض", same: "ثابت" } as const;

export default async function RisksPage({ searchParams }: { searchParams: Promise<{ view?: string; l?: string; i?: string; cat?: string; closed?: string }> }) {
  const user = await requireUser();
  if (!(await canSeeRisks(user))) redirect("/");
  const sp = await searchParams;
  const today = riyadhToday();
  const target = sp.view === "target";
  const [all, signals] = await Promise.all([
    db.risk.findMany({ include: { owner: { select: { name: true } }, actions: { select: { doneAt: true, dueAt: true } }, reviews: { orderBy: { createdAt: "desc" }, take: 2, select: { likelihood: true, impact: true, createdAt: true } } } }),
    riskSignals(today),
  ]);
  const live = all.filter((r) => r.status !== "CLOSED");
  const pos = (r: (typeof all)[number]) => (target && r.targetLikelihood && r.targetImpact ? { likelihood: r.targetLikelihood, impact: r.targetImpact } : { likelihood: r.likelihood, impact: r.impact });
  const m = riskMatrix(live.map(pos));
  const cell = sp.l && sp.i ? { l: Number(sp.l), i: Number(sp.i) } : undefined;
  const shown = (sp.closed ? all.filter((r) => r.status === "CLOSED") : live)
    .filter((r) => !sp.cat || r.category === sp.cat)
    .filter((r) => !cell || (pos(r).likelihood === cell.l && pos(r).impact === cell.i))
    .sort(byScore);
  const critical = live.filter((r) => riskLevel(riskScore(r.likelihood, r.impact)) === "critical").length;
  const high = live.filter((r) => riskLevel(riskScore(r.likelihood, r.impact)) === "high").length;
  const due = live.filter((r) => reviewDue(r, today)).length;
  const lateActions = live.reduce((s, r) => s + r.actions.filter((a) => !a.doneAt && a.dueAt && a.dueAt < today).length, 0);
  const q = (p: Record<string, string | undefined>) => { const u = new URLSearchParams(Object.entries({ view: sp.view, cat: sp.cat, closed: sp.closed, ...p }).filter(([, v]) => v) as [string, string][]); const s = u.toString(); return s ? `?${s}` : "?"; };

  return (
    <div className="space-y-6">
      <PageHeader title="سجل المخاطر" subtitle="الاحتمال × الأثر لكل خطر، ومسؤوله، وإجراءات معالجته، ومراجعته الدورية"
        crumbs={[{ label: "الإدارة التنفيذية", href: "/executive" }, { label: "سجل المخاطر" }]}
        actions={<Link href="/executive/risks/new" prefetch={false} className="btn-primary">خطر جديد</Link>} />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Kpi label="المخاطر القائمة" value={live.length} icon={ShieldAlert} />
        <Kpi label="حرجة / مرتفعة" value={`${critical} / ${high}`} tone={critical ? "text-rose-300" : high ? "text-gold-300" : "text-white"} icon={AlertOctagon} />
        <Kpi label="مراجعات مستحقة" value={due} tone={due ? "text-gold-300" : "text-white"} icon={CalendarClock} />
        <Kpi label="إجراءات متأخرة" value={lateActions} tone={lateActions ? "text-rose-300" : "text-white"} icon={ListChecks} />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="card p-5 lg:col-span-3">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold">مصفوفة المخاطر</h2>
            <div className="flex gap-1 text-xs">
              <Link href={q({ view: undefined, l: undefined, i: undefined })} prefetch={false} className={`rounded-full px-3 py-1 ${!target ? "bg-navy-900 text-white" : "bg-white ring-1 ring-neutral-200"}`}>الوضع الحالي</Link>
              <Link href={q({ view: "target", l: undefined, i: undefined })} prefetch={false} className={`rounded-full px-3 py-1 ${target ? "bg-navy-900 text-white" : "bg-white ring-1 ring-neutral-200"}`}>بعد المعالجة</Link>
            </div>
          </div>
          <RiskMatrix m={m} active={cell} href={(l, i) => q({ l: String(l), i: String(i) })} />
          {cell && <p className="mt-2 text-center text-xs"><Link href={q({ l: undefined, i: undefined })} prefetch={false} className="link">إلغاء تصفية الخلية</Link></p>}
        </section>
        <section className="card p-5 lg:col-span-2">
          <h2 className="mb-1 text-base font-bold">مخاطر مقترحة من بيانات المنصة</h2>
          <p className="mb-3 text-xs text-neutral-500">تُراجع ثم تُضاف للسجل بضغطة — لا يُقترح المؤشر نفسه مرتين.</p>
          <ul className="space-y-2">
            {signals.slice(0, 8).map((s) => (
              <li key={s.key} className="flex items-center justify-between gap-2 rounded-lg bg-neutral-50 px-3 py-2 text-sm ring-1 ring-neutral-200">
                <span className="min-w-0"><b className="block">{s.title}</b><span className="text-xs text-neutral-500">{RISK_CATEGORY_LABELS[s.category]} · {s.cause}</span> <LevelBadge l={s.likelihood} i={s.impact} /></span>
                <ActionForm action={addSignalRisk} submitLabel="إضافة" resetOnSuccess={false}><input type="hidden" name="key" value={s.key} /></ActionForm>
              </li>
            ))}
            {signals.length === 0 && <li className="text-sm text-neutral-500">لا مؤشرات جديدة الآن.</li>}
          </ul>
        </section>
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        <Link href={q({ cat: undefined })} prefetch={false} className={`rounded-full px-3 py-1 ${!sp.cat ? "bg-navy-900 text-white" : "bg-white ring-1 ring-neutral-200"}`}>كل التصنيفات</Link>
        {Object.entries(RISK_CATEGORY_LABELS).map(([k, l]) => <Link key={k} href={q({ cat: k })} prefetch={false} className={`rounded-full px-3 py-1 ${sp.cat === k ? "bg-navy-900 text-white" : "bg-white ring-1 ring-neutral-200"}`}>{l}</Link>)}
        <span className="mx-1 border-s border-neutral-300" />
        <Link href={q({ closed: sp.closed ? undefined : "1" })} prefetch={false} className={`rounded-full px-3 py-1 ${sp.closed ? "bg-navy-900 text-white" : "bg-white ring-1 ring-neutral-200"}`}>المُغلقة</Link>
      </div>

      <section className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>الخطر</th><th>المستوى الحالي</th><th>المستهدف</th><th>الحالة</th><th>المسؤول</th><th>المراجعة القادمة</th></tr></thead>
          <tbody>
            {shown.map((r) => {
              const open = r.actions.filter((a) => !a.doneAt).length;
              const tr = riskTrend(r.reviews);
              return (
                <tr key={r.id}>
                  <td>
                    <Link href={`/executive/risks/${r.id}`} prefetch={false} className="link font-semibold">{r.title}</Link>
                    <span className="block text-xs text-neutral-500"><span dir="ltr">{riskNumber(r.number)}</span> · {RISK_CATEGORY_LABELS[r.category]}{open ? ` · ${open} إجراء مفتوح` : ""}</span>
                  </td>
                  <td><LevelBadge l={r.likelihood} i={r.impact} />{tr && tr !== "same" && <span className={`ms-1 text-[11px] ${tr === "up" ? "text-rose-700" : "text-emerald-700"}`}>{TREND[tr]}</span>}</td>
                  <td>{r.targetLikelihood && r.targetImpact ? <LevelBadge l={r.targetLikelihood} i={r.targetImpact} /> : <span className="text-xs text-neutral-400">—</span>}</td>
                  <td className="text-sm">{RISK_STATUS_LABELS[r.status]}</td>
                  <td className="text-sm">{r.owner?.name ?? <span className="text-neutral-400">—</span>}</td>
                  <td className={`text-xs ${reviewDue(r, today) ? "font-semibold text-amber-700" : "text-neutral-600"}`}>{r.status === "CLOSED" ? "—" : formatDate(r.nextReviewAt)}</td>
                </tr>
              );
            })}
            {shown.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-neutral-500">لا توجد مخاطر{cell || sp.cat ? " بهذه التصفية" : " مسجلة بعد"}.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
