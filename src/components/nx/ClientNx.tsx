// ملف العميل بالتصميم الجديد — نفس هوية ملف الموظف، والأرقام من المنصة حسب صلاحيات المستخدم
import Link from "next/link";
import { Archive, ArchiveRestore, ArrowLeft, Bell, Clock, FileBarChart, FileSignature, FileText, MessageCircle, Phone, TrendingUp, Wallet } from "lucide-react";
import type { Client } from "@prisma/client";
import ImageUploader from "@/components/ImageUploader";
import ActivityLog, { type ActivityItem } from "@/components/nx/ActivityLog";
import { Bars, Dots, Funnel, Ring, Spark } from "@/components/nx/Charts";
import { removeClientLogo, uploadClientLogo } from "@/app/(dashboard)/clients/logo-actions";
import { toggleArchiveClient } from "@/app/(dashboard)/clients/actions";
import { type CurrentUser, can } from "@/lib/auth";
import { CLIENT_STATUS_LABELS, CONTRACT_TYPE_LABELS, INTERACTION_TYPE_LABELS, daysText, whatsappLink } from "@/lib/clients";
import { HEALTH_COLORS, HEALTH_LABELS, clientCode, logoUrl } from "@/lib/crm";
import type { ClientStats } from "@/lib/crm-data";
import { db } from "@/lib/db";
import { formatDate, formatSAR, txNumber } from "@/lib/format";
import { initials } from "@/lib/hr";
import { quoteNumber } from "@/lib/quotes";
import { DAY_MS, GREGORIAN_MONTHS, riyadhToday } from "@/lib/time";
import { visibleTxWhere } from "@/lib/transactions";

const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const shortDate = (d: Date) => `${d.getUTCDate()} ${GREGORIAN_MONTHS[d.getUTCMonth()]}`;
const STAGE_TONE: Record<string, ActivityItem["tone"]> = { OPEN: "gold", DONE: "ok", CANCELLED: "bad" };

type C = Client & { accountManager: { name: string } | null; companies: { id: string; name: string; crExpiry: Date | null; nitaqat: string | null; unifiedNumber: string | null }[] };

export default async function ClientNx({ client, user, health }: { client: C; user: CurrentUser; health: ClientStats["health"] }) {
  const today = riyadhToday();
  const yearStart = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
  const id = client.id;
  const base = `/clients/directory/${id}`;
  const logo = logoUrl("client", client);
  const wa = whatsappLink(client.phone);
  const seeTx = can(user, "requests");
  const canEdit = can(user, "clients", "EDIT");
  const txWhere = { AND: [{ company: { clientId: id } }, visibleTxWhere(user)] };

  const [contract, quotes, feesYear, openTx, byEntity, contracts, txs, interactions] = await Promise.all([
    db.contract.findFirst({ where: { clientId: id, cancelledAt: null, OR: [{ endDate: null }, { endDate: { gte: today } }] }, orderBy: { startDate: "desc" }, select: { id: true, title: true, type: true, value: true, endDate: true } }),
    seeTx ? db.quote.findMany({ where: { clientId: id, status: { not: "DRAFT" } }, select: { id: true, number: true, title: true, status: true, total: true, issueDate: true, transactionId: true, createdAt: true } }) : [],
    seeTx ? db.transaction.aggregate({ where: { ...txWhere, createdAt: { gte: yearStart }, stage: { kind: { not: "CANCELLED" } } }, _sum: { fee: true } }) : null,
    seeTx ? db.transaction.count({ where: { ...txWhere, stage: { kind: "OPEN" } } }) : 0,
    seeTx ? db.transaction.groupBy({ by: ["govEntityId"], where: { ...txWhere, createdAt: { gte: yearStart } }, _count: true }) : [],
    db.contract.findMany({ where: { clientId: id }, orderBy: { startDate: "desc" }, take: 6, select: { id: true, number: true, title: true, type: true, startDate: true, cancelledAt: true } }),
    seeTx ? db.transaction.findMany({ where: txWhere, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, number: true, title: true, createdAt: true, stage: { select: { name: true, kind: true } }, company: { select: { name: true } } } }) : [],
    db.interaction.findMany({ where: { clientId: id }, orderBy: { occurredAt: "desc" }, take: 12, select: { id: true, type: true, summary: true, occurredAt: true } }),
  ]);
  const entities = byEntity.length ? await db.govEntity.findMany({ where: { id: { in: byEntity.map((b) => b.govEntityId).filter((x): x is string => !!x) } }, select: { id: true, name: true } }) : [];
  const entityBars = byEntity
    .map((b) => ({ label: entities.find((e) => e.id === b.govEntityId)?.name ?? "أخرى", value: b._count }))
    .sort((a, b) => b.value - a.value).slice(0, 5)
    .map((b, i) => ({ ...b, label: b.label.replace(/^(منصة|وزارة|المؤسسة العامة لل|الهيئة العامة لل|المركز السعودي لل)\s*/, "").split(" ").slice(0, 2).join(" "), color: ["var(--nx-coral)", "var(--nx-teal-2)", "linear-gradient(180deg,#e7cf95,#c9a45c)", "var(--nx-teal-2)", "var(--nx-coral)"][i] }));

  // العروض المقبولة: قيمتها هذا العام + منحنى آخر 6 أشهر
  const accepted = quotes.filter((q) => q.status === "ACCEPTED");
  const acceptedYear = accepted.filter((q) => q.issueDate >= yearStart).reduce((s, q) => s + Number(q.total), 0);
  const months = Array.from({ length: 6 }, (_, k) => { const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 5 + k, 1)); return [d.getUTCFullYear(), d.getUTCMonth()] as const; });
  const quoteSeries = months.map(([y, m]) => accepted.filter((q) => q.issueDate.getUTCFullYear() === y && q.issueDate.getUTCMonth() === m).reduce((s, q) => s + Number(q.total), 0));

  // أقرب موعد انتهاء: السجلات التجارية والعقد الجاري
  const expiries = [
    ...client.companies.filter((c) => c.crExpiry).map((c) => ({ date: c.crExpiry!, label: `السجل التجاري — ${c.name}` })),
    ...(contract?.endDate ? [{ date: contract.endDate, label: `العقد «${contract.title}»` }] : []),
  ].sort((a, b) => a.date.getTime() - b.date.getTime());
  const nearest = expiries.find((x) => x.date >= today) ?? expiries.at(-1);
  const daysLeft = nearest ? Math.round((nearest.date.getTime() - today.getTime()) / DAY_MS) : null;
  const expired = expiries.filter((x) => x.date < today);

  const firstCo = client.companies[0];
  const activity: ActivityItem[] = [
    ...txs.map((t) => ({ id: `t${t.id}`, kind: "المعاملات", title: `${txNumber(t.number)} — ${t.title}`, sub: `${t.stage.name} · ${t.company.name}`, date: t.createdAt.toISOString(), dateText: shortDate(t.createdAt), href: `/requests/all/${t.id}`, tone: STAGE_TONE[t.stage.kind] })),
    ...interactions.map((i) => ({ id: `i${i.id}`, kind: "التواصل", title: i.summary, sub: INTERACTION_TYPE_LABELS[i.type], date: i.occurredAt.toISOString(), dateText: shortDate(i.occurredAt), href: `${base}?tab=communications`, tone: "muted" as const })),
    ...contracts.map((c) => ({ id: `c${c.id}`, kind: "العقود", title: c.title, sub: c.cancelledAt ? "ملغى" : CONTRACT_TYPE_LABELS[c.type], date: c.startDate.toISOString(), dateText: shortDate(c.startDate), href: `/clients/contracts/${c.id}`, tone: c.cancelledAt ? ("bad" as const) : ("ok" as const) })),
    ...quotes.map((q) => ({ id: `q${q.id}`, kind: "عروض الأسعار", title: `${quoteNumber(q.number)} — ${q.title}`, sub: formatSAR(q.total), date: q.createdAt.toISOString(), dateText: shortDate(q.createdAt), href: `/requests/quotes/${q.id}`, tone: q.status === "ACCEPTED" ? ("ok" as const) : q.status === "REJECTED" ? ("bad" as const) : ("gold" as const) })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const kinds = [...new Set(activity.map((a) => a.kind))];

  return (
    <div className="nx nx-frame space-y-3">
      <header className="nx-hero grid items-center gap-5 sm:grid-cols-[auto_1fr_auto]">
        <div className="mx-auto sm:mx-0">
          <div className="relative aspect-[4/5] w-36 overflow-hidden rounded-[18px] border border-white/15 bg-gradient-to-b from-[#4a3b2b] to-[#1d2a29]">
            {logo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={logo} alt={client.name} className="size-full bg-white/95 object-contain p-4 pb-12" />
              : <span className="grid size-full place-items-center pb-8 text-[44px] font-bold text-[#e7cf95]" style={{ fontFamily: "Alexandria, sans-serif" }} aria-hidden="true">{initials(client.name)}</span>}
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-2 pb-2 pt-6 text-center text-xs leading-snug">
              <b className="block truncate text-[13px]">{client.name}</b><span dir="ltr" className="nx-num">{clientCode(client.number)}</span>
            </span>
          </div>
          {canEdit && (
            <div className="mt-2 flex justify-center gap-1">
              <ImageUploader action={uploadClientLogo} id={client.id} has={!!logo} mode="contain" labels={["إضافة الشعار", "تغيير الشعار"]} />
              {logo && <form action={removeClientLogo}><input type="hidden" name="id" value={client.id} /><button className="rounded-lg bg-white/90 px-2 py-1 text-xs text-rose-600 shadow hover:bg-white">حذف</button></form>}
            </div>
          )}
        </div>
        <div className="relative z-10 min-w-0 space-y-1.5 text-center sm:text-right">
          <span className="text-[13px] font-medium text-[#e7cf95]">ملف العميل · {CLIENT_STATUS_LABELS[client.status]}{client.vip ? " · عميل مميز" : ""} · منذ {client.createdAt.getUTCFullYear()}</span>
          <h1 className="!text-white text-[clamp(22px,3vw,32px)] font-semibold leading-tight" style={{ fontFamily: "Alexandria, var(--font-sans)" }}>{client.name}</h1>
          <p className="text-[13px] text-[#b9cbc8]">
            {[client.city, client.source && `المصدر: ${client.source}`].filter(Boolean).join(" · ")}
            {client.accountManager && <> · مدير الحساب: <span className="text-[#e7cf95]">{client.accountManager.name}</span></>}
            {client.companies.length > 0 && ` · ${client.companies.length === 1 ? "شركة واحدة" : client.companies.length === 2 ? "شركتان" : `${client.companies.length} ${client.companies.length <= 10 ? "شركات" : "شركة"}`}`}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1.5 sm:justify-start">
            <span className="grid size-16 place-items-center rounded-full border-[1.5px] border-white/35 text-[22px]" style={{ fontFamily: "Alexandria, sans-serif" }}>{today.getUTCDate()}</span>
            <span className="text-[13px] leading-snug text-[#cfdcda]">{WEEKDAYS[today.getUTCDay()]}<br />{GREGORIAN_MONTHS[today.getUTCMonth()]} {today.getUTCFullYear()}</span>
            {can(user, "requests", "EDIT") && <Link href={`/requests/all/new?clientId=${id}`} className="nx-pill-gold">معاملة جديدة <ArrowLeft size={16} /></Link>}
            {can(user, "requests", "EDIT") && <Link href={`/requests/quotes/new?clientId=${id}`} className="nx-hero-btn" aria-label="عرض سعر جديد" title="عرض سعر جديد"><FileText size={18} /></Link>}
            {canEdit && <Link href={`/clients/contracts/new?clientId=${id}`} className="nx-hero-btn" aria-label="عقد جديد" title="عقد جديد"><FileSignature size={18} /></Link>}
            <Link href={`${base}/report`} className="nx-hero-btn" aria-label="التقرير الشهري" title="التقرير الشهري"><FileBarChart size={18} /></Link>
          </div>
        </div>
        <div className="relative z-10 flex justify-center gap-2 sm:flex-col sm:self-start">
          {client.phone && <a href={`tel:${client.phone}`} className="nx-hero-btn" aria-label="اتصال" title={client.phone}><Phone size={18} /></a>}
          {wa && <a href={wa} target="_blank" rel="noopener" className="nx-hero-btn" aria-label="واتساب" title="واتساب"><MessageCircle size={18} /></a>}
          {can(user, "clients", "MANAGE") && (
            <form action={toggleArchiveClient}>
              <input type="hidden" name="id" value={id} />
              <button className="nx-hero-btn" aria-label={client.archivedAt ? "إلغاء الأرشفة" : "أرشفة"} title={client.archivedAt ? "إلغاء الأرشفة" : "أرشفة"}>{client.archivedAt ? <ArchiveRestore size={18} /> : <Archive size={18} />}</button>
            </form>
          )}
        </div>
      </header>

      <div className="nx-grid">
        {/* بطاقة العميل + العقد الجاري */}
        <div className="nx-card s-4 overflow-hidden !p-0">
          <div className="nx-tint p-4">
            <div className="nx-metal">
              <div className="flex items-center justify-between gap-2"><b style={{ fontFamily: "Alexandria, sans-serif" }}>بطاقة العميل</b><span className="rounded-full border border-black/20 px-2.5 py-0.5 text-[11px]">{client.vip ? "عميل مميز" : CLIENT_STATUS_LABELS[client.status]}</span></div>
              <span className="truncate text-[11px] opacity-75">{firstCo ? [firstCo.unifiedNumber && `الرقم الموحد ${firstCo.unifiedNumber}`, firstCo.nitaqat && `نطاق ${firstCo.nitaqat}`].filter(Boolean).join(" · ") || firstCo.name : "لا توجد شركات مسجّلة"}</span>
              <span className="text-[15px] tracking-[0.08em]" dir="ltr" style={{ fontFamily: "Alexandria, sans-serif", textAlign: "right" }}>CL · {String(client.number).padStart(4, "0")}</span>
              <div className="mt-1 flex flex-wrap gap-2">
                {can(user, "requests", "EDIT") && <Link href={`/requests/quotes/new?clientId=${id}`} className="nx-metal-btn gold">عرض سعر جديد</Link>}
                <Link href={`${base}?tab=communications`} className="nx-metal-btn">تسجيل تواصل</Link>
              </div>
            </div>
          </div>
          <div className="p-4">
            <div className="flex items-center justify-between gap-2"><span className="nx-label">{contract ? `العقد الجاري · ${CONTRACT_TYPE_LABELS[contract.type]}` : "لا يوجد عقد جارٍ"}</span>{contract && <Link href={`/clients/contracts/${contract.id}`} className="nx-link">نص العقد</Link>}</div>
            <div className="nx-big">{contract?.value ? <>{Number(contract.value).toLocaleString("en-US")} <small className="text-[13px] text-[var(--nx-muted)]">ر.س.{contract.type === "MONTHLY" ? " / شهرياً" : ""}</small></> : "—"}</div>
          </div>
        </div>

        {/* العروض المقبولة + الأتعاب */}
        {seeTx ? (
          <div className="nx-card s-4 overflow-hidden !p-0">
            <div className="nx-tint p-4">
              <div className="flex items-center justify-between"><span className="nx-ico"><TrendingUp size={15} /></span><span className="nx-chip">{today.getUTCFullYear()}</span></div>
              <div className="mt-2 flex items-end justify-between gap-2">
                <div><span className="nx-label">قيمة العروض المقبولة</span><div className="nx-big">{Math.round(acceptedYear).toLocaleString("en-US")}</div></div>
                <Spark values={quoteSeries} label="العروض المقبولة آخر 6 أشهر" />
              </div>
            </div>
            <div className="p-4">
              <div className="flex items-center justify-between"><span className="nx-ico"><Wallet size={15} /></span><span className="nx-chip">{openTx} معاملة جارية</span></div>
              <div className="mt-2"><span className="nx-label">أتعاب المعاملات هذا العام</span><div className="nx-big text-[22px]">{formatSAR(feesYear?._sum.fee ?? 0)}</div></div>
              <span className="nx-label">المحصّل والمستحق يظهران بعد إطلاق قسم الحسابات</span>
            </div>
          </div>
        ) : (
          <div className="nx-card s-4"><span className="nx-title">آخر تواصل</span><div className="nx-big mt-1 text-xl">{interactions[0] ? formatDate(interactions[0].occurredAt) : "—"}</div></div>
        )}

        {/* صحة العلاقة */}
        <div className="nx-card s-2 grid place-items-center text-center" title={health?.reasons.join("، ") || undefined}>
          <Ring pct={health?.score ?? null} color={health ? HEALTH_COLORS[health.level] : undefined}>
            <div><b className="block text-[22px] font-semibold text-[var(--nx-fg)]" style={{ fontFamily: "Alexandria, sans-serif" }}>{health?.score ?? "—"}</b>صحة<br />العلاقة</div>
          </Ring>
          {health && <span className="mt-1 text-xs font-semibold" style={{ color: HEALTH_COLORS[health.level] }}>{HEALTH_LABELS[health.level]}</span>}
        </div>

        {/* أقرب انتهاء */}
        <div className="nx-card s-2">
          <span className="nx-ico"><Clock size={15} /></span>
          <div className="nx-big mt-2">{daysLeft === null ? "—" : daysLeft < 0 ? "منتهٍ" : daysText(daysLeft)}</div>
          <span className="nx-label">{nearest ? `حتى انتهاء ${nearest.label}` : "لا توجد سجلات بتاريخ انتهاء"}</span>
          {daysLeft !== null && daysLeft >= 0 && <Dots total={9} used={Math.max(0, 9 - Math.min(9, Math.ceil(daysLeft / 10)))} cols={9} />}
        </div>

        {/* المعاملات حسب الجهة */}
        {seeTx && (
          <div className="nx-card s-4">
            <span className="nx-title">المعاملات حسب الجهة</span>
            <span className="nx-label block">{today.getUTCFullYear()}</span>
            {entityBars.length ? <div className="mt-2"><Bars items={entityBars} height={96} /></div> : <p className="py-8 text-center text-sm text-[var(--nx-faint)]">لا توجد معاملات هذا العام</p>}
          </div>
        )}

        {/* عروض الأسعار */}
        {seeTx && (
          <div className="nx-card s-4">
            <span className="nx-title">عروض الأسعار</span>
            <span className="nx-label block">من الإرسال حتى التحويل إلى معاملات</span>
            {quotes.length ? <div className="mt-2"><Funnel steps={[{ label: "مرسلة", value: quotes.length }, { label: "مقبولة", value: accepted.length }, { label: "معاملات", value: quotes.filter((q) => q.transactionId).length }]} size={200} /></div>
              : <p className="py-8 text-center text-sm text-[var(--nx-faint)]">لم تُرسل عروض أسعار لهذا العميل</p>}
          </div>
        )}

        {/* التنبيهات */}
        <div className={`nx-card ${seeTx ? "s-4" : "s-8"}`}>
          <div className="flex items-center justify-between"><h2 className="nx-h">تنبيهات العميل</h2><Bell size={16} className="text-[var(--nx-gold)]" /></div>
          {expiries.length ? (
            <ul className="mt-3 grid gap-2.5">
              {[...expired, ...expiries.filter((x) => x.date >= today)].slice(0, 3).map((x) => {
                const d = Math.round((x.date.getTime() - today.getTime()) / DAY_MS);
                const tag = d < 0 ? ["منتهٍ", "var(--nx-coral-soft)", "var(--nx-bad)"] : d <= 60 ? ["قريب الانتهاء", "var(--nx-coral-soft)", "var(--nx-bad)"] : ["ساري", "var(--nx-teal-soft)", "var(--nx-teal-2)"];
                return (
                  <li key={x.label} className="nx-card-2 text-[12.5px]">
                    <span className="mb-1 inline-block rounded-full px-2.5 py-0.5 text-[11px]" style={{ background: tag[1], color: tag[2] }}>{tag[0]}</span>
                    <div>{x.label}</div><span className="nx-label">{d < 0 ? `انتهى في ${formatDate(x.date)}` : `ينتهي ${formatDate(x.date)} (${daysText(d)})`}</span>
                  </li>
                );
              })}
            </ul>
          ) : <p className="mt-3 text-sm text-[var(--nx-faint)]">لا توجد تنبيهات</p>}
          <Link href={`${base}?tab=overview`} className="nx-link mt-2">كل التنبيهات والمستندات</Link>
        </div>

        {/* سجل النشاط */}
        <div className="nx-card space-y-3">
          <div className="flex items-center justify-between"><h2 className="nx-h">المعاملات وسجل التواصل</h2><span className="nx-label">{activity.length} حركة</span></div>
          <ActivityLog items={activity} kinds={kinds} placeholder="ابحث في معاملات العميل وتواصله وعقوده…" />
        </div>
      </div>
    </div>
  );
}
