// «نظرة عامة» بهوية قسم العملاء: أربعة مؤشرات + الإجراء التالي + آخر النشاطات + فريق الحساب
import Link from "next/link";
import { ArrowLeftRight, Bell, BriefcaseBusiness, CalendarDays, CalendarClock, ClipboardCheck, ExternalLink, FileText, Layers, Target, Users, UserRound } from "lucide-react";
import { type CurrentUser, can } from "@/lib/auth";
import { getClientAlerts } from "@/lib/client-alerts";
import { clientTimeline } from "@/lib/client-timeline";
import { db } from "@/lib/db";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";
import NowBoard from "./NowBoard";
import { CardHead, Glass, Ico, SectionHead } from "./ui";

/** الأكثر تكراراً في قائمة أسماء */
function top(names: (string | null | undefined)[]) {
  const m = new Map<string, number>();
  for (const n of names) if (n) m.set(n, (m.get(n) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export default async function OverviewTop({ clientId, user, manager }: { clientId: string; user: CurrentUser; manager: string | null }) {
  const txBase = { company: { clientId }, ...visibleTxWhere(user) };
  const today = riyadhToday();
  const [openTx, openList, journeys, docs, docUploaders, alerts, timeline, journeyTx] = await Promise.all([
    db.transaction.count({ where: { ...txBase, stage: { kind: "OPEN" } } }),
    db.transaction.findMany({
      where: { ...txBase, stage: { kind: "OPEN" } }, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }], take: 40,
      select: { id: true, title: true, dueDate: true, waitingSince: true, assignee: { select: { name: true } } },
    }),
    db.companyJourneyStage.groupBy({ by: ["companyId"], where: { company: { clientId }, status: { in: ["PENDING", "IN_PROGRESS"] } } }),
    db.document.count({ where: { OR: [{ clientId }, { company: { clientId } }] } }),
    db.document.findMany({ where: { OR: [{ clientId }, { company: { clientId } }] }, select: { uploadedBy: { select: { name: true } } }, take: 200, orderBy: { createdAt: "desc" } }),
    getClientAlerts({ clientId }),
    clientTimeline(clientId, user),
    db.companyJourneyStage.findMany({ where: { company: { clientId }, transactionId: { not: null } }, select: { transaction: { select: { assignee: { select: { name: true } } } } } }),
  ]);

  // الإجراء التالي: أقدم معاملة متأخرة، وإلا الأقرب موعداً
  const next = openList.find((t) => t.dueDate && !t.waitingSince && t.dueDate < today) ?? openList.find((t) => t.dueDate) ?? openList[0];
  const days = next?.dueDate ? Math.round((next.dueDate.getTime() - today.getTime()) / DAY_MS) : null;
  const when = days === null ? "بلا موعد محدد" : days < 0 ? `متأخرة ${Math.abs(days)} يوم` : days === 0 ? "اليوم" : `خلال ${days} أيام`;

  const team: [string, string | null][] = [
    ["مدير الحساب", manager],
    ["منسق المشاريع", top(journeyTx.map((j) => j.transaction?.assignee?.name)) ?? manager],
    ["أخصائي المعاملات", top(openList.map((t) => t.assignee?.name))],
    ["أخصائي المستندات", top(docUploaders.map((d) => d.uploadedBy.name))],
  ];
  const kpis = [
    { label: "معاملات مفتوحة", n: openTx, icon: ArrowLeftRight, href: "?tab=transactions" },
    { label: "مشاريع جارية", n: journeys.length, icon: BriefcaseBusiness, href: "?tab=projects" },
    { label: "مستندات", n: docs, icon: FileText, href: "?tab=documents" },
    { label: "تنبيهات", n: alerts.counts.total, icon: Bell, href: "#client-alerts" },
  ];

  return (
    <div className="space-y-6">
      <SectionHead icon={Layers} title="نظرة عامة" sub="ملخص شامل لحالة العميل وأبرز المؤشرات والأنشطة" />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <Link key={k.label} href={k.href} scroll={false} className="cl-glass flex items-center gap-4 p-5 transition hover:-translate-y-0.5">
            <Ico icon={k.icon} size={64} />
            <div className="min-w-0">
              <p className="font-display text-[17px] font-bold">{k.label}</p>
              <p className="nx-num text-[34px] font-extrabold leading-tight">{k.n}</p>
            </div>
          </Link>
        ))}
      </div>

      <NowBoard clientId={clientId} user={user} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Glass className="flex flex-col gap-4 p-5">
          <CardHead icon={Target} title="الإجراء التالي" sub="الإجراء ذو الأولوية في حساب العميل" />
          {next ? (
            <>
              <div className="cl-tile flex items-center gap-4 p-4">
                <Ico icon={ClipboardCheck} size={64} />
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-extrabold leading-snug">{next.title}</p>
                  <span className={`cl-pill mt-2 ${days !== null && days < 0 ? "!bg-none !bg-[#fde0dc] !text-[#b3261e]" : ""}`}><CalendarDays size={15} aria-hidden="true" />{when}</span>
                </div>
              </div>
              {can(user, "requests") && <Link href={`/requests/all/${next.id}`} className="cl-btn-gold mt-auto w-full py-3 text-base">فتح المعاملة <ExternalLink size={18} aria-hidden="true" /></Link>}
            </>
          ) : <p className="cl-tile p-5 text-center text-sm cl-muted">لا توجد معاملات مفتوحة تحتاج إجراءً الآن.</p>}
        </Glass>

        <Glass className="p-5">
          <CardHead icon={CalendarClock} title="آخر النشاطات" sub="أبرز الأنشطة على حساب العميل" />
          {timeline.items.length ? (
            <ol className="relative mt-4 space-y-3 ps-7">
              <span className="absolute inset-y-3 start-[9px] w-0.5 rounded bg-[var(--id-gold)]" aria-hidden="true" />
              {timeline.items.slice(0, 4).map((i) => (
                <li key={i.id} className="relative">
                  <span className="absolute -start-7 top-1/2 size-[18px] -translate-y-1/2 rounded-full border-[3px] border-[var(--id-gold)] bg-white" aria-hidden="true" />
                  <div className="cl-tile flex items-center gap-3 px-3 py-2.5">
                    {i.href ? <Link href={i.href} className="min-w-0 flex-1 truncate text-[14.5px] font-bold hover:underline">{i.title}</Link> : <span className="min-w-0 flex-1 truncate text-[14.5px] font-bold">{i.title}</span>}
                    <span className="cl-muted shrink-0 text-xs">{i.dateText}</span>
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="cl-tile mt-4 p-5 text-center text-sm cl-muted">لا يوجد نشاط مسجّل بعد.</p>}
          <Link href="?tab=timeline" scroll={false} className="mt-3 inline-block text-xs font-bold text-[var(--id-gold-ink)] hover:underline">السجل الزمني الكامل ←</Link>
        </Glass>

        <Glass className="p-5">
          <CardHead icon={Users} title="فريق الحساب" sub="الأدوار المسؤولة عن حساب العميل" />
          <ul className="mt-4 space-y-2.5">
            {team.map(([role, name]) => (
              <li key={role} className="cl-tile flex items-center gap-3 px-3 py-2.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#f6ead0] text-[var(--id-gold-deep)]" aria-hidden="true"><UserRound size={20} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-extrabold">{role}</p>
                  <p className="cl-muted truncate text-xs">{name ?? "غير محدد"}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="cl-muted mt-2 text-[11px]">يُحدَّد مدير الحساب من البيانات الأساسية، وبقية الأدوار تلقائياً من المعاملات والمستندات.</p>
        </Glass>
      </div>
    </div>
  );
}
