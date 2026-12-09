import Link from "next/link";
import { CalendarDays, ClipboardList, Handshake, HeartHandshake, Newspaper, Send, Smile, TriangleAlert } from "lucide-react";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatDateTime } from "@/lib/format";
import { CONTENT_STATUS_COLORS, CONTENT_STATUS_LABELS, SAUDI_OCCASIONS, agreementState } from "@/lib/pr";
import { surveyStats } from "@/lib/surveys";
import { DAY_MS, GREGORIAN_MONTHS, currentMonthKey, monthBounds, riyadhToday } from "@/lib/time";

export const metadata = { title: "لوحة العلاقات العامة" };
const H3 = 3 * 3600_000;
const ACTIVE = ["IDEA", "DRAFT", "RETURNED", "IN_REVIEW", "APPROVED"] as const;

type Agenda = { at: Date; allDay?: boolean; kind: string; title: string; href?: string; color: string };

export default async function PrOverview() {
  await requireSection("pr");
  const today = riyadhToday();
  const now = new Date();
  const todayStart = new Date(today.getTime() - H3);
  const in14 = new Date(todayStart.getTime() + 14 * DAY_MS);
  const month = monthBounds(currentMonthKey());
  const sixAgo = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 5, 1) - H3);
  const yearStart = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
  const cut = new Date(now.getTime() - 6 * 3600_000);

  const [answers, lowOpen, agreements, followupsDue, events, awaitingEvents, reviewCount, overdueContent, publishedMonth, upcomingContent,
    endedCampaigns, mentionsYear, negativeRecent, followupsAhead, overdueTasks] = await Promise.all([
    db.survey.findMany({ where: { status: "ANSWERED", answeredAt: { gte: sixAgo } }, select: { overall: true, nps: true, answeredAt: true } }),
    db.survey.count({ where: { low: true, resolvedAt: null, status: "ANSWERED" } }),
    db.prAgreement.findMany({ where: { terminatedAt: null }, select: { id: true, title: true, startDate: true, endDate: true, noticeDays: true, terminatedAt: true, org: { select: { id: true, name: true } } } }),
    db.prActivity.count({ where: { nextDone: false, nextAction: { not: null }, nextDate: { lte: today } } }),
    db.prEvent.findMany({ where: { status: "PLANNED", startAt: { gte: todayStart, lt: in14 } }, orderBy: { startAt: "asc" }, select: { id: true, title: true, startAt: true } }),
    db.prEvent.count({ where: { status: "PLANNED", OR: [{ endAt: { lt: now } }, { endAt: null, startAt: { lt: cut } }] } }),
    db.prContent.count({ where: { status: "IN_REVIEW" } }),
    db.prContent.count({ where: { status: { in: [...ACTIVE] }, publishAt: { lt: now } } }),
    db.prContent.count({ where: { status: "PUBLISHED", publishedAt: { gte: new Date(month.start.getTime() - H3), lt: new Date(month.end.getTime() - H3) } } }),
    db.prContent.findMany({ where: { status: { in: [...ACTIVE] }, publishAt: { gte: todayStart, lt: in14 } }, orderBy: { publishAt: "asc" }, select: { id: true, title: true, publishAt: true, status: true } }),
    db.prCampaign.count({ where: { status: { in: ["PLANNED", "ACTIVE"] }, endDate: { lt: today } } }),
    db.prMention.findMany({ where: { date: { gte: yearStart } }, select: { sentiment: true } }),
    db.prMention.count({ where: { sentiment: "NEGATIVE", date: { gte: new Date(today.getTime() - 30 * DAY_MS) } } }),
    db.prActivity.findMany({
      where: { nextDone: false, nextAction: { not: null }, nextDate: { gt: today, lt: new Date(today.getTime() + 14 * DAY_MS) } },
      select: { id: true, nextAction: true, nextDate: true, org: { select: { id: true, name: true } } },
    }),
    db.prEventTask.count({ where: { doneAt: null, dueDate: { lt: today }, event: { status: "PLANNED" } } }),
  ]);

  const recent = answers.filter((a) => a.answeredAt && a.answeredAt >= new Date(today.getTime() - 90 * DAY_MS));
  const st = surveyStats(recent);
  const states = agreements.map((a) => ({ a, s: agreementState(a, today) }));
  const ending = states.filter((x) => x.s === "ENDING").length;
  const expired = states.filter((x) => x.s === "EXPIRED").length;
  const positive = mentionsYear.filter((m) => m.sentiment === "POSITIVE").length;

  // رضا العملاء شهرياً (آخر 6 أشهر)
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 5 + i, 1));
    const from = new Date(d.getTime() - H3), to = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - H3);
    const s = surveyStats(answers.filter((a) => a.answeredAt && a.answeredAt >= from && a.answeredAt < to));
    return { label: GREGORIAN_MONTHS[d.getUTCMonth()], ...s };
  });

  const actions = [
    lowOpen > 0 && { tone: "rose", text: `${lowOpen} تقييم منخفض من العملاء بانتظار المعالجة`, href: "/pr/surveys?f=low" },
    negativeRecent > 0 && { tone: "rose", text: `${negativeRecent} تغطية إعلامية سلبية خلال 30 يوماً`, href: "/pr/media?s=NEGATIVE" },
    expired > 0 && { tone: "rose", text: `${expired} اتفاقية انتهت دون تجديد أو إنهاء`, href: "/pr/partnerships?tab=agreements&f=expired" },
    ending > 0 && { tone: "amber", text: `${ending} اتفاقية تقترب من الانتهاء`, href: "/pr/partnerships?tab=agreements&f=ending" },
    followupsDue > 0 && { tone: "amber", text: `${followupsDue} إجراء متابعة مع الجهات مستحق`, href: "/pr/partnerships?tab=followups" },
    reviewCount > 0 && { tone: "amber", text: `${reviewCount} مادة بانتظار الاعتماد`, href: "/pr/campaigns?tab=content&f=review" },
    overdueContent > 0 && { tone: "rose", text: `${overdueContent} مادة تجاوزت موعد نشرها`, href: "/pr/campaigns?tab=content&f=active" },
    awaitingEvents > 0 && { tone: "sky", text: `${awaitingEvents} فعالية بانتظار تسجيل النتائج`, href: "/pr/events?f=awaiting" },
    overdueTasks > 0 && { tone: "amber", text: `${overdueTasks} مهمة فعاليات متأخرة`, href: "/pr/events" },
    endedCampaigns > 0 && { tone: "sky", text: `${endedCampaigns} حملة انتهت بانتظار تسجيل النتائج`, href: "/pr/campaigns?tab=campaigns" },
  ].filter(Boolean) as { tone: string; text: string; href: string }[];
  const TONES: Record<string, string> = { rose: "bg-rose-500", amber: "bg-amber-500", sky: "bg-sky-500" };

  // جدول الأسبوعين القادمين
  const agenda: Agenda[] = [
    ...events.map((e) => ({ at: e.startAt, kind: "فعالية", title: e.title, href: `/pr/events/${e.id}`, color: "#7c3aed" })),
    ...upcomingContent.map((c) => ({ at: c.publishAt!, kind: CONTENT_STATUS_LABELS[c.status], title: c.title, href: `/pr/campaigns/content/${c.id}`, color: CONTENT_STATUS_COLORS[c.status] })),
    ...states.filter(({ a }) => a.endDate && a.endDate >= today && a.endDate < new Date(today.getTime() + 14 * DAY_MS))
      .map(({ a }) => ({ at: a.endDate!, allDay: true, kind: "انتهاء اتفاقية", title: `${a.title} — ${a.org.name}`, href: `/pr/partnerships/${a.org.id}#agreements`, color: "#e11d48" })),
    ...followupsAhead.map((f) => ({ at: f.nextDate!, allDay: true, kind: "متابعة", title: `${f.org.name}: ${f.nextAction}`, href: `/pr/partnerships/${f.org.id}`, color: "#0284c7" })),
    ...SAUDI_OCCASIONS.flatMap((o) => {
      const r: Agenda[] = [];
      for (const y of [today.getUTCFullYear(), today.getUTCFullYear() + 1]) {
        const at = new Date(Date.UTC(y, o.m - 1, o.d));
        if (at >= today && at < new Date(today.getTime() + 14 * DAY_MS)) r.push({ at, allDay: true, kind: "مناسبة", title: o.name, href: "/pr/campaigns", color: "#d4a548" });
      }
      return r;
    }),
  ].sort((x, y) => x.at.getTime() - y.at.getTime());

  return (
    <div className="space-y-6">
      <PageHeader title="لوحة العلاقات العامة" crumbs={[{ label: "العلاقات العامة" }]} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="رضا العملاء (90 يوماً)" value={st.avg != null ? `${st.avg} من 5` : "—"} tone="text-emerald-300" icon={Smile} hint={st.count ? `${st.count} تقييم · راضون ${st.csat}%` : "لا توجد تقييمات"} />
        <Kpi label="صافي نقاط الترويج NPS" value={st.nps != null ? <bdi dir="ltr">{st.nps > 0 ? `+${st.nps}` : st.nps}</bdi> : "—"} tone="text-sky-300" icon={HeartHandshake} hint={st.npsCount ? `مروّجون ${st.promoters} · منتقدون ${st.detractors}` : undefined} />
        <Kpi label="تقييمات منخفضة مفتوحة" value={lowOpen} tone={lowOpen ? "text-rose-300" : "text-white"} icon={TriangleAlert} />
        <Kpi label="اتفاقيات سارية" value={states.filter((x) => ["ACTIVE", "OPEN", "ENDING"].includes(x.s)).length} icon={Handshake} hint={ending ? `${ending} تقترب من الانتهاء` : undefined} />
        <Kpi label="فعاليات خلال 14 يوماً" value={events.length} tone="text-violet-300" icon={CalendarDays} />
        <Kpi label="مواد بانتظار الاعتماد" value={reviewCount} tone={reviewCount ? "text-gold-300" : "text-white"} icon={ClipboardList} />
        <Kpi label="نُشرت هذا الشهر" value={publishedMonth} tone="text-emerald-300" icon={Send} />
        <Kpi label={`تغطيات إعلامية ${today.getUTCFullYear()}`} value={mentionsYear.length} icon={Newspaper} hint={mentionsYear.length ? `إيجابية ${Math.round((positive / mentionsYear.length) * 100)}%` : undefined} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <section className="card p-5 space-y-3">
          <h2 className="font-semibold">تحتاج إجراء</h2>
          {actions.length === 0 ? <p className="text-sm text-emerald-700">لا يوجد ما يحتاج إجراء الآن.</p> : (
            <ul className="space-y-2">
              {actions.map((a) => (
                <li key={a.href + a.text}>
                  <Link href={a.href} className="flex items-center gap-2 rounded-xl bg-neutral-50 px-3 py-2 text-sm ring-1 ring-neutral-200 hover:bg-neutral-100">
                    <span className={`size-2 shrink-0 rounded-full ${TONES[a.tone]}`} aria-hidden="true" />{a.text}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5 space-y-3">
          <h2 className="font-semibold">الأسبوعان القادمان</h2>
          {agenda.length === 0 ? <p className="text-sm text-neutral-500">لا توجد مواعيد.</p> : (
            <ul className="divide-y divide-neutral-100">
              {agenda.slice(0, 20).map((x, i) => (
                <li key={i} className="flex items-center gap-3 py-2 text-sm">
                  <span className="w-36 shrink-0 whitespace-nowrap text-xs text-neutral-500">{x.allDay ? formatDate(x.at) : formatDateTime(x.at)}</span>
                  <span className="size-2 shrink-0 rounded-full" style={{ background: x.color }} aria-hidden="true" />
                  <span className="shrink-0 text-xs text-neutral-500">{x.kind}</span>
                  {x.href ? <Link href={x.href} className="min-w-0 truncate hover:underline">{x.title}</Link> : <span className="min-w-0 truncate">{x.title}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold">رضا العملاء شهرياً</h2>
          <Link href="/pr/surveys" className="link ms-auto text-sm">كل الاستبيانات</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-neutral-500"><tr><th className="p-2 text-start">الشهر</th><th className="p-2 text-start">التقييمات</th><th className="p-2 text-start">متوسط الرضا</th><th className="p-2 text-start">نسبة الراضين</th><th className="p-2 text-start">NPS</th></tr></thead>
            <tbody className="divide-y divide-neutral-100">
              {months.map((m) => (
                <tr key={m.label}>
                  <td className="p-2">{m.label}</td>
                  <td className="p-2">{m.count}</td>
                  <td className="p-2">{m.avg != null ? `${m.avg} من 5` : "—"}</td>
                  <td className="p-2">{m.csat != null ? `${m.csat}%` : "—"}</td>
                  <td className="p-2"><bdi dir="ltr">{m.nps != null ? (m.nps > 0 ? `+${m.nps}` : m.nps) : "—"}</bdi></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
