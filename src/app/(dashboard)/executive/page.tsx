import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import { MonthField } from "@/components/ui/DateField";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { canSeeExecutive, delta, executiveData, executiveViewers, monthKeyOf, monthLabel } from "@/lib/executive";
import { formatSAR } from "@/lib/format";
import { riyadhToday } from "@/lib/time";
import { saveViewers } from "./actions";

export const dynamic = "force-dynamic";

// لوحة الإدارة التنفيذية: المالية، المعاملات، العملاء، المبيعات، الموارد البشرية — في صفحة واحدة
export default async function ExecutivePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await requireUser();
  if (!(await canSeeExecutive(user))) redirect("/");
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : monthKeyOf(riyadhToday());
  const d = await executiveData(month);
  const [viewers, staff] = user.isAdmin
    ? await Promise.all([executiveViewers(), db.user.findMany({ where: { active: true, role: { not: "ADMIN" } }, select: { id: true, name: true }, orderBy: { name: "asc" } })])
    : [[], []];
  const scale = Math.max(1, ...d.trend.map((t) => Math.max(t.revenue, t.collected, t.expenses)));

  return (
    <div className="space-y-6">
      <PageHeader title="لوحة الإدارة التنفيذية" crumbs={[{ label: "الرئيسية", href: "/" }, { label: "الإدارة التنفيذية" }]}
        actions={<><Link href={`/executive/monthly?m=${month}`} prefetch={false} className="btn-secondary">التقرير الشهري</Link><Link href="/executive/forecast" prefetch={false} className="btn-secondary">توقع الإيرادات</Link><Link href="/executive/risks" prefetch={false} className="btn-secondary">سجل المخاطر</Link><Link href={`/executive/targets?month=${month}`} prefetch={false} className="btn-secondary">مستهدفات الإدارات</Link><Link href="/reports" prefetch={false} className="btn-secondary">منشئ التقارير</Link></>} />
      <form className="card flex flex-wrap items-end gap-3 p-4 text-sm print:hidden">
        <label className="space-y-1"><span className="block text-xs text-neutral-500">الشهر</span><MonthField name="month" defaultValue={month} /></label>
        <button className="btn-primary">عرض</button>
        <span className="text-xs text-neutral-500">المقارنة مع {monthLabel(d.months[4])}{d.isCurrent ? " — الشهر الحالي حتى اليوم" : ""}</span>
      </form>

      <Section title="المالية" href="/accounts/reports">
        <Kpi label="الإيرادات (قبل الضريبة)" value={formatSAR(d.cur.revenue)} d={delta(d.cur.revenue, d.prev.revenue)} />
        <Kpi label="المحصّل" value={formatSAR(d.cur.collected)} d={delta(d.cur.collected, d.prev.collected)} />
        <Kpi label="المصروفات (شاملة الرواتب)" value={formatSAR(d.cur.expenses)} d={delta(d.cur.expenses, d.prev.expenses)} invert />
        <Kpi label={d.cur.profit >= 0 ? "صافي الربح" : "صافي الخسارة"} value={formatSAR(d.cur.profit)} d={delta(d.cur.profit, d.prev.profit)} tone={d.cur.profit < 0 ? "bad" : "good"} />
        <Kpi label="الذمم المستحقة" value={formatSAR(d.finance.receivables)} sub={`متأخر ${formatSAR(d.finance.overdue)}`} href="/accounts/collections" />
        <Kpi label="متأخر أكثر من 90 يوماً" value={formatSAR(d.finance.over90)} tone={d.finance.over90 ? "bad" : undefined} href="/accounts/payments" />
        <Kpi label="رسوم حكومية بانتظار الاسترداد" value={formatSAR(d.finance.govFees)} sub={`${d.finance.govFeesN} رسوم`} href="/accounts/gov-fees" />
        <Kpi label="بانتظار المراجعة" value={`${d.finance.bankOpenN} إيداع · ${d.finance.proofs} إثبات`} sub={formatSAR(d.finance.bankOpen)} href="/accounts/bank" />
      </Section>

      <div className="card p-5">
        <h2 className="mb-3 font-semibold">اتجاه 6 أشهر</h2>
        <div className="grid grid-cols-6 items-end gap-3">
          {d.trend.map((t) => (
            <div key={t.m} className="space-y-1 text-center text-xs">
              <div className="flex h-36 items-end justify-center gap-1">
                <Bar v={t.revenue} s={scale} c="bg-sky-500" title={`الإيرادات ${formatSAR(t.revenue)}`} />
                <Bar v={t.collected} s={scale} c="bg-emerald-500" title={`المحصّل ${formatSAR(t.collected)}`} />
                <Bar v={t.expenses} s={scale} c="bg-rose-400" title={`المصروفات ${formatSAR(t.expenses)}`} />
              </div>
              <div className={t.m === month ? "font-bold" : "text-neutral-500"}>{monthLabel(t.m)}</div>
              <div className={t.profit < 0 ? "text-rose-700" : "text-emerald-700"}>{formatSAR(t.profit)}</div>
              <div className="text-neutral-500">{t.txDone} منجزة · {t.clientsNew} عميل</div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-neutral-600"><Legend c="bg-sky-500" l="الإيرادات" /><Legend c="bg-emerald-500" l="المحصّل" /><Legend c="bg-rose-400" l="المصروفات" /><span>والسطر الأخير: صافي الربح، والمعاملات المنجزة، والعملاء الجدد</span></div>
      </div>

      <Section title="المعاملات" href="/requests/all">
        <Kpi label="جديدة هذا الشهر" value={String(d.cur.txNew)} d={delta(d.cur.txNew, d.prev.txNew)} />
        <Kpi label="منجزة هذا الشهر" value={String(d.cur.txDone)} d={delta(d.cur.txDone, d.prev.txDone)} />
        <Kpi label="مفتوحة الآن" value={String(d.tx.open)} sub={`${d.tx.waiting} بانتظار العميل`} />
        <Kpi label="متأخرة عن موعدها" value={String(d.tx.overdue)} tone={d.tx.overdue ? "bad" : "good"} />
      </Section>

      <Section title="العملاء والمبيعات" href="/clients/analytics">
        <Kpi label="العملاء النشطون" value={String(d.clients.active)} sub={`${d.cur.clientsNew} جديد هذا الشهر`} />
        <Kpi label="رضا العملاء" value={d.cur.csat === null ? "—" : `${d.cur.csat} / 5`} sub={`${d.cur.csatN} استبيان`} tone={d.cur.csat !== null && d.cur.csat < 4 ? "bad" : undefined} />
        <Kpi label="شكاوى مفتوحة" value={String(d.clients.complaints)} sub={d.clients.complaintsHigh ? `${d.clients.complaintsHigh} عالية الخطورة` : undefined} tone={d.clients.complaintsHigh ? "bad" : undefined} />
        <Kpi label="الصفقات المفتوحة" value={formatSAR(d.sales.pipeline)} sub={`${d.sales.pipelineN} صفقة · ربح هذا الشهر ${d.sales.wonN} (${formatSAR(d.sales.won)})`} />
      </Section>

      <Section title="الموارد البشرية" href="/employees/management">
        <Kpi label="الموظفون" value={String(d.hr.headcount)} sub={d.isCurrent ? `حاضر اليوم ${d.hr.present} · إجازة ${d.hr.onLeave}` : undefined} />
        <Kpi label="طلبات بانتظار القرار" value={String(d.hr.pendingLeaves + d.hr.pendingAdvances)} sub={`${d.hr.pendingLeaves} إجازة/إذن · ${d.hr.pendingAdvances} سلفة`} />
        <Kpi label="حوافز الشهر المعتمدة" value={formatSAR(d.hr.incentives)} sub={`${d.hr.incentivesN} موظف`} href="/employees/incentives" />
        <div className="card p-4 sm:col-span-2 lg:col-span-1">
          <div className="mb-2 text-xs text-neutral-500">الأكثر إنجازاً هذا الشهر</div>
          {d.top.length === 0 ? <p className="text-sm text-neutral-500">لا توجد معاملات منجزة.</p> : (
            <ol className="space-y-1 text-sm">{d.top.map((t, i) => <li key={t.id} className="flex justify-between gap-2"><span>{i + 1}. {t.name}</span><span className="text-neutral-600">{t.done} معاملة{t.rating ? ` · ${t.rating}★` : ""}</span></li>)}</ol>
          )}
        </div>
      </Section>

      {user.isAdmin && (
        <div className="card p-4 print:hidden">
          <Collapsible label="من يرى هذه اللوحة؟">
            <ActionForm action={saveViewers} submitLabel="حفظ" resetOnSuccess={false}>
              <p className="text-xs text-neutral-500">مدير النظام يراها دائماً. اختر من الموظفين من يطّلع عليها (تظهر لهم في الرئيسية).</p>
              <div className="grid gap-1 sm:grid-cols-3">
                {staff.map((u) => <label key={u.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="viewer" value={u.id} defaultChecked={viewers.includes(u.id)} /> {u.name}</label>)}
              </div>
            </ActionForm>
          </Collapsible>
        </div>
      )}
    </div>
  );
}

function Section({ title, href, children }: { title: string; href: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between"><h2 className="font-semibold">{title}</h2><Link href={href} className="text-xs link">التفاصيل</Link></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>
    </section>
  );
}

function Kpi({ label, value, sub, d, invert, tone, href }: { label: string; value: string; sub?: string; d?: number | null; invert?: boolean; tone?: "good" | "bad"; href?: string }) {
  const good = d === undefined || d === null || d === 0 ? null : invert ? d < 0 : d > 0;
  const body = (
    <>
      <div className="text-xs text-neutral-500">{label}</div>
      <div className={`mt-1 text-lg font-bold sm:text-2xl ${tone === "bad" ? "text-rose-700" : tone === "good" ? "text-emerald-700" : ""}`}>{value}</div>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
        {d !== undefined && (d === null ? <span className="text-neutral-500">جديد</span> : d !== 0 && (
          <span className={`inline-flex items-center ${good ? "text-emerald-700" : "text-rose-700"}`}>{d > 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}{Math.abs(d)}%</span>
        ))}
        {sub && <span className="text-neutral-500">{sub}</span>}
      </div>
    </>
  );
  return href ? <Link href={href} className="card block p-4 hover:ring-2 hover:ring-brand-200">{body}</Link> : <div className="card p-4">{body}</div>;
}

function Bar({ v, s, c, title }: { v: number; s: number; c: string; title: string }) {
  return <div title={title} className={`w-3 rounded-t ${c}`} style={{ height: `${Math.max(2, (Math.max(0, v) / s) * 100)}%` }} />;
}
function Legend({ c, l }: { c: string; l: string }) {
  return <span className="inline-flex items-center gap-1"><span className={`inline-block h-2.5 w-2.5 rounded ${c}`} />{l}</span>;
}
