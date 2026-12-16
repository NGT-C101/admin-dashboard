import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { AlertTriangle, Gauge, MessageSquareText, Smile } from "lucide-react";
import { LowBadge, ScoreDots, SurveyBadge } from "@/components/pr/SurveyParts";
import ActionForm from "@/components/ui/ActionForm";
import Collapsible from "@/components/ui/Collapsible";
import { Field } from "@/components/ui/Field";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { arIn, arLookup } from "@/lib/ar-search";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import { canSendSurvey, scoreColor, surveyNumber, surveyStats } from "@/lib/surveys";
import { DAY_MS } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";
import { createSurvey } from "../survey-actions";
import { txRefWhere } from "@/lib/tx-number";

export const metadata = { title: "استبيانات رضا العملاء" };
type SP = { f?: string; q?: string };

const FILTERS: [string, string][] = [
  ["low", "تقييم منخفض بانتظار المعالجة"], ["pending", "بانتظار رد العميل"], ["answered", "المُجابة"], ["all", "الكل"], ["team", "حسب الموظف"],
];

export default async function SurveysPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("pr");
  const sp = await searchParams;
  const q = sp.q?.trim();
  const now = new Date();
  const since = new Date(now.getTime() - 90 * DAY_MS);
  const lowOpenWhere: Prisma.SurveyWhereInput = { low: true, resolvedAt: null, status: "ANSWERED" };
  const lowOpen = await db.survey.count({ where: lowOpenWhere });
  const f = FILTERS.some(([k]) => k === sp.f) ? sp.f! : lowOpen ? "low" : "answered";

  // المعاملات السرية لا تظهر إلا لمن يراها
  const txVisible: Prisma.SurveyWhereInput = user.isAdmin ? {} : { OR: [{ transactionId: null }, { transaction: visibleTxWhere(user) }] };
  const ar = await arLookup(q, ["Client", "Company", "Transaction"]);
  const num = Number(q?.replace(/\D/g, "") || 0);
  const search: Prisma.SurveyWhereInput = q ? { OR: [
    { client: { name: { contains: q, mode: "insensitive" } } }, ...arIn(ar, "Client", "clientId"),
    { company: { name: { contains: q, mode: "insensitive" } } }, ...arIn(ar, "Company", "companyId"),
    { transaction: { title: { contains: q, mode: "insensitive" } } }, ...arIn(ar, "Transaction", "transactionId"),
    { comment: { contains: q, mode: "insensitive" } },
    ...(num ? [{ number: num }] : []), ...(txRefWhere(q) ? [{ transaction: txRefWhere(q)! }] : []),
  ] } : {};
  const where = ({
    low: lowOpenWhere,
    pending: { status: "PENDING" },
    answered: { status: "ANSWERED" },
    all: {},
    team: {},
  } satisfies Record<string, Prisma.SurveyWhereInput>)[f as "all"] as Prisma.SurveyWhereInput;

  const [rows, recent, created90, clients] = await Promise.all([
    f === "team" ? [] : db.survey.findMany({
      where: { AND: [where, search, txVisible] }, orderBy: f === "answered" || f === "low" ? { answeredAt: "desc" } : { createdAt: "desc" }, take: 300,
      include: {
        client: { select: { id: true, name: true } }, company: { select: { name: true } },
        transaction: { select: { id: true, title: true, number: true } }, employee: { select: { name: true } },
      },
    }),
    db.survey.findMany({
      where: { status: "ANSWERED", answeredAt: { gte: since } },
      select: { overall: true, nps: true, low: true, employeeId: true, employee: { select: { name: true } } },
    }),
    db.survey.findMany({ where: { createdAt: { gte: since }, status: { not: "CANCELLED" } }, select: { status: true } }),
    canSendSurvey(user) ? db.client.findMany({ where: { archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true }, take: 2000 }) : [],
  ]);
  const st = surveyStats(recent);
  const answeredRate = created90.length ? Math.round((created90.filter((s) => s.status === "ANSWERED").length / created90.length) * 100) : null;

  // حسب الموظف (آخر 90 يوماً)
  const team = [...recent.reduce((m, r) => {
    const k = r.employeeId ?? "-";
    const e = m.get(k) ?? { name: r.employee?.name ?? "بدون موظف محدد", rows: [] as typeof recent };
    e.rows.push(r);
    return m.set(k, e);
  }, new Map<string, { name: string; rows: typeof recent }>()).values()]
    .map((e) => ({ name: e.name, ...surveyStats(e.rows), low: e.rows.filter((r) => r.low).length }))
    .sort((a, b) => (b.avg ?? 0) - (a.avg ?? 0));

  const chip = (k: string, l: string) => (
    <Link key={k} href={`/pr/surveys?f=${k}`} className={`rounded-full px-3 py-1.5 text-sm border ${f === k ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{l}</Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="استبيانات رضا العملاء" crumbs={[{ label: "العلاقات العامة", href: "/pr" }, { label: "استبيانات رضا العملاء" }]} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="متوسط الرضا (آخر 90 يوماً)" value={st.avg == null ? "—" : `${st.avg} من 5`} tone={st.avg == null ? "text-white" : st.avg >= 4 ? "text-emerald-300" : st.avg >= 3 ? "text-amber-300" : "text-rose-300"} icon={Smile} hint={st.count ? `${st.count} إجابة · الراضون ${st.csat}%` : "لا توجد إجابات بعد"} />
        <Kpi label="صافي نقاط الترويج NPS" value={st.nps == null ? "—" : <bdi dir="ltr">{st.nps > 0 ? `+${st.nps}` : st.nps}</bdi>} tone={st.nps == null ? "text-white" : st.nps >= 30 ? "text-emerald-300" : st.nps >= 0 ? "text-amber-300" : "text-rose-300"} icon={Gauge} hint={st.npsCount ? `مروّجون ${st.promoters} · محايدون ${st.passives} · غير مروّجين ${st.detractors}` : "من −100 إلى +100"} />
        <Kpi label="نسبة الاستجابة" value={answeredRate == null ? "—" : `${answeredRate}%`} tone="text-sky-300" icon={MessageSquareText} hint={`من ${created90.length} استبياناً خلال 90 يوماً`} />
        <Kpi label="تقييمات منخفضة بانتظار المعالجة" value={lowOpen} tone={lowOpen ? "text-rose-300" : "text-white"} icon={AlertTriangle} hint="الرضا العام 2 من 5 أو أقل" />
      </div>

      {canSendSurvey(user) && (
        <Collapsible label="استبيان جديد لعميل (بدون معاملة)">
          <ActionForm action={createSurvey} submitLabel="إنشاء رابط الاستبيان">
            <p className="text-sm text-neutral-600">لاستبيانات المعاملات: افتح المعاملة بعد إنجازها واضغط «إنشاء رابط استبيان الرضا» ليُربط التقييم بالموظف المسؤول.</p>
            <Field label="العميل">
              <select name="clientId" required className="input max-w-md" defaultValue="">
                <option value="" disabled>اختر العميل</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
          </ActionForm>
        </Collapsible>
      )}

      <div className="flex flex-wrap gap-2">{FILTERS.map(([k, l]) => chip(k, k === "low" && lowOpen ? `${l} (${lowOpen})` : l))}</div>

      {f === "team" ? (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>الموظف</th><th>عدد الإجابات</th><th>متوسط الرضا</th><th>نسبة الراضين</th><th>NPS</th><th>تقييمات منخفضة</th></tr></thead>
            <tbody>
              {team.map((t) => (
                <tr key={t.name}>
                  <td className="font-medium">{t.name}</td>
                  <td className="tabular-nums">{t.count}</td>
                  <td><b className="tabular-nums" style={{ color: scoreColor(t.avg) }}>{t.avg ?? "—"}</b></td>
                  <td className="tabular-nums">{t.csat == null ? "—" : `${t.csat}%`}</td>
                  <td className="tabular-nums" dir="ltr">{t.nps == null ? "—" : t.nps > 0 ? `+${t.nps}` : t.nps}</td>
                  <td className={t.low ? "text-rose-600 font-semibold" : ""}>{t.low}</td>
                </tr>
              ))}
              {team.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-neutral-500">لا توجد إجابات خلال آخر 90 يوماً</td></tr>}
            </tbody>
          </table>
          <p className="p-3 text-xs text-neutral-500">آخر 90 يوماً. يدخل متوسط الرضا في الأهداف الشهرية للموظف عبر مؤشر «رضا العملاء».</p>
        </div>
      ) : (
        <>
          <SearchBox placeholder="اسم العميل أو الشركة أو المعاملة أو رقم الاستبيان" defaultValue={q}>
            <input type="hidden" name="f" value={f} />
          </SearchBox>
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>الاستبيان</th><th>العميل</th><th>المعاملة</th><th>الموظف</th><th>الحالة</th><th>الرضا العام</th><th>NPS</th><th>التاريخ</th></tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id}>
                    <td><Link href={`/pr/surveys/${s.id}`} className="link" dir="ltr">{surveyNumber(s.number)}</Link></td>
                    <td><Link href={`/clients/directory/${s.client.id}`} className="hover:underline">{s.client.name}</Link>{s.company && <div className="text-xs text-neutral-500">{s.company.name}</div>}</td>
                    <td>{s.transaction ? <Link href={`/requests/all/${s.transaction.id}`} className="hover:underline">{s.transaction.title}<div className="text-xs text-neutral-500" dir="ltr">{txNumber(s.transaction.number)}</div></Link> : <span className="text-neutral-400">عام</span>}</td>
                    <td>{s.employee?.name ?? "—"}</td>
                    <td><div className="flex flex-wrap gap-1"><SurveyBadge s={s} /><LowBadge s={s} /></div></td>
                    <td><ScoreDots n={s.overall} /></td>
                    <td className="tabular-nums">{s.nps ?? "—"}</td>
                    <td className="whitespace-nowrap text-xs text-neutral-500">{formatDate(s.answeredAt ?? s.createdAt)}</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-neutral-500">لا توجد استبيانات</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
