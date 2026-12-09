import Link from "next/link";
import type { Prisma, PrOrgKind, PrRelation } from "@prisma/client";
import { AlarmClock, Building2, CalendarClock, Handshake } from "lucide-react";
import { OrgForm } from "@/components/pr/PartnerForms";
import Badge from "@/components/ui/Badge";
import Collapsible from "@/components/ui/Collapsible";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { arIn, arLookup } from "@/lib/ar-search";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatSAR } from "@/lib/format";
import {
  AGREEMENT_KIND_LABELS, AGREEMENT_STATE_LABELS, AGREEMENT_STATE_STYLES, ORG_KIND_LABELS, RELATION_LABELS, RELATION_STYLES,
  agreementNumber, agreementState, enumKeys, orgNumber,
} from "@/lib/pr";
import { DAY_MS, riyadhToday } from "@/lib/time";

export const metadata = { title: "الجهات والشراكات" };
type SP = { tab?: string; f?: string; q?: string; kind?: string; rel?: string };

const AGR_FILTERS: [string, string][] = [["ending", "تقترب من الانتهاء"], ["active", "السارية"], ["expired", "المنتهية"], ["all", "الكل"]];

export default async function PartnershipsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("pr");
  const edit = can(user, "pr", "EDIT");
  const sp = await searchParams;
  const tab = ["orgs", "agreements", "followups"].includes(sp.tab ?? "") ? sp.tab! : "orgs";
  const q = sp.q?.trim();
  const today = riyadhToday();
  const week = new Date(today.getTime() + 7 * DAY_MS);
  const kind = enumKeys(ORG_KIND_LABELS).includes(sp.kind as PrOrgKind) ? (sp.kind as PrOrgKind) : undefined;
  const rel = enumKeys(RELATION_LABELS).includes(sp.rel as PrRelation) ? (sp.rel as PrRelation) : undefined;

  const ar = await arLookup(q, ["PrOrg"]);
  const orgSearch: Prisma.PrOrgWhereInput = q ? { OR: [
    { name: { contains: q, mode: "insensitive" } }, { city: { contains: q, mode: "insensitive" } }, ...arIn(ar, "PrOrg"),
    { contacts: { some: { name: { contains: q, mode: "insensitive" } } } },
  ] } : {};

  const [orgs, agreements, followups, users, entities, orgCount, strategic] = await Promise.all([
    tab === "orgs" ? db.prOrg.findMany({
      where: { AND: [orgSearch, kind ? { kind } : {}, rel ? { relation: rel } : {}] },
      orderBy: [{ active: "desc" }, { relation: "asc" }, { name: "asc" }], take: 500,
      include: {
        owner: { select: { name: true } },
        _count: { select: { contacts: true } },
        agreements: { where: { terminatedAt: null }, select: { startDate: true, endDate: true, noticeDays: true, terminatedAt: true } },
        activities: { orderBy: { date: "desc" }, take: 1, select: { date: true } },
      },
    }) : [],
    db.prAgreement.findMany({ orderBy: [{ endDate: { sort: "asc", nulls: "last" } }], include: { org: { select: { id: true, name: true } } } }),
    db.prActivity.findMany({
      where: { nextDone: false, nextAction: { not: null } },
      orderBy: [{ nextDate: { sort: "asc", nulls: "last" } }], take: 200,
      include: { org: { select: { id: true, name: true } }, user: { select: { name: true } } },
    }),
    edit ? db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    edit ? db.govEntity.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
    db.prOrg.count({ where: { active: true } }),
    db.prOrg.count({ where: { active: true, relation: "STRATEGIC" } }),
  ]);
  const withState = agreements.map((a) => ({ ...a, state: agreementState(a, today) }));
  const activeAg = withState.filter((a) => ["ACTIVE", "OPEN", "ENDING"].includes(a.state));
  const ending = withState.filter((a) => a.state === "ENDING").length;
  const dueFollow = followups.filter((f) => f.nextDate && f.nextDate <= week).length;
  const af = AGR_FILTERS.some(([k]) => k === sp.f) ? sp.f! : ending ? "ending" : "active";
  const agShown = withState.filter((a) => af === "all" || (af === "ending" ? a.state === "ENDING" : af === "expired" ? a.state === "EXPIRED" || a.state === "TERMINATED" : ["ACTIVE", "OPEN", "ENDING", "UPCOMING"].includes(a.state)));

  const tabLink = (k: string, l: string) => (
    <Link key={k} href={`/pr/partnerships?tab=${k}`} className={`px-4 py-2 text-sm rounded-xl ${tab === k ? "bg-white text-navy-900 font-semibold" : "text-navy-100 hover:bg-white/10"}`}>{l}</Link>
  );
  const chip = (k: string, l: string) => (
    <Link key={k} href={`/pr/partnerships?tab=agreements&f=${k}`} className={`rounded-full px-3 py-1.5 text-sm border ${af === k ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{l}</Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="الجهات والشراكات" crumbs={[{ label: "العلاقات العامة", href: "/pr" }, { label: "الجهات والشراكات" }]} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="الجهات النشطة" value={orgCount} tone="text-sky-300" icon={Building2} hint={strategic ? `منها ${strategic} شريك استراتيجي` : undefined} />
        <Kpi label="اتفاقيات سارية" value={activeAg.length} tone="text-emerald-300" icon={Handshake}
          hint={activeAg.some((a) => a.value) ? `بقيمة ${formatSAR(activeAg.reduce((s, a) => s + Number(a.value ?? 0), 0))}` : undefined} />
        <Kpi label="اتفاقيات تقترب من الانتهاء" value={ending} tone={ending ? "text-amber-300" : "text-white"} icon={AlarmClock} hint="خلال مدة التذكير لكل اتفاقية" />
        <Kpi label="إجراءات متابعة خلال 7 أيام" value={dueFollow} tone={dueFollow ? "text-gold-300" : "text-white"} icon={CalendarClock} hint={`${followups.length} إجراءً مفتوحاً`} />
      </div>

      <div className="flex flex-wrap gap-1 rounded-2xl bg-white/5 p-1 w-fit">
        {tabLink("orgs", "الجهات")}
        {tabLink("agreements", ending ? `الاتفاقيات (${ending})` : "الاتفاقيات")}
        {tabLink("followups", dueFollow ? `المتابعات (${dueFollow})` : "المتابعات")}
      </div>

      {tab === "orgs" && (
        <>
          {edit && <Collapsible label="إضافة جهة"><OrgForm users={users} entities={entities} /></Collapsible>}
          <SearchBox placeholder="اسم الجهة أو المدينة أو اسم مسؤول لديها" defaultValue={q}>
            <input type="hidden" name="tab" value="orgs" />
            <select name="kind" defaultValue={kind ?? ""} className="input w-auto">
              <option value="">كل الأنواع</option>
              {enumKeys(ORG_KIND_LABELS).map((k) => <option key={k} value={k}>{ORG_KIND_LABELS[k]}</option>)}
            </select>
            <select name="rel" defaultValue={rel ?? ""} className="input w-auto">
              <option value="">كل مستويات العلاقة</option>
              {enumKeys(RELATION_LABELS).map((k) => <option key={k} value={k}>{RELATION_LABELS[k]}</option>)}
            </select>
          </SearchBox>
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>الجهة</th><th>النوع</th><th>العلاقة</th><th>مسؤول العلاقة</th><th>المسؤولون لديها</th><th>اتفاقيات سارية</th><th>آخر تواصل</th></tr></thead>
              <tbody>
                {orgs.map((o) => {
                  const live = o.agreements.filter((a) => ["ACTIVE", "OPEN", "ENDING"].includes(agreementState(a, today))).length;
                  return (
                    <tr key={o.id} className={o.active ? "" : "opacity-60"}>
                      <td>
                        <Link href={`/pr/partnerships/${o.id}`} className="link font-medium">{o.name}</Link>
                        <div className="text-xs text-neutral-500"><span dir="ltr">{orgNumber(o.number)}</span>{o.city ? ` · ${o.city}` : ""}{!o.active && " · غير نشطة"}</div>
                      </td>
                      <td>{ORG_KIND_LABELS[o.kind]}</td>
                      <td><Badge className={RELATION_STYLES[o.relation]}>{RELATION_LABELS[o.relation]}</Badge></td>
                      <td>{o.owner?.name ?? "—"}</td>
                      <td className="tabular-nums">{o._count.contacts}</td>
                      <td className="tabular-nums">{live || "—"}</td>
                      <td className="whitespace-nowrap text-xs">{o.activities[0] ? formatDate(o.activities[0].date) : <span className="text-neutral-400">لا يوجد</span>}</td>
                    </tr>
                  );
                })}
                {orgs.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-neutral-500">لا توجد جهات{edit ? " — أضف أول جهة من الأعلى" : ""}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === "agreements" && (
        <>
          <div className="flex flex-wrap gap-2">{AGR_FILTERS.map(([k, l]) => chip(k, l))}</div>
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>الاتفاقية</th><th>الجهة</th><th>النوع</th><th>البداية</th><th>الانتهاء</th><th>القيمة</th><th>الحالة</th></tr></thead>
              <tbody>
                {agShown.map((a) => (
                  <tr key={a.id}>
                    <td><Link href={`/pr/partnerships/${a.org.id}#agreements`} className="link">{a.title}</Link><div className="text-xs text-neutral-500" dir="ltr">{agreementNumber(a.number)}</div></td>
                    <td>{a.org.name}</td>
                    <td>{AGREEMENT_KIND_LABELS[a.kind]}</td>
                    <td className="whitespace-nowrap">{formatDate(a.startDate)}</td>
                    <td className="whitespace-nowrap">{a.endDate ? formatDate(a.endDate) : "مفتوحة"}</td>
                    <td>{a.value ? formatSAR(a.value) : "—"}</td>
                    <td><Badge className={AGREEMENT_STATE_STYLES[a.state]}>{AGREEMENT_STATE_LABELS[a.state]}</Badge></td>
                  </tr>
                ))}
                {agShown.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-neutral-500">لا توجد اتفاقيات</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === "followups" && (
        <div className="card p-0">
          {followups.length === 0 ? <p className="p-8 text-center text-neutral-500">لا توجد إجراءات متابعة مفتوحة</p> : (
            <ul className="divide-y divide-neutral-100">
              {followups.map((f) => {
                const late = f.nextDate && f.nextDate < today;
                return (
                  <li key={f.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <span className={`w-28 shrink-0 text-sm font-semibold ${late ? "text-rose-600" : f.nextDate && f.nextDate <= week ? "text-amber-700" : "text-neutral-600"}`}>
                      {f.nextDate ? formatDate(f.nextDate) : "بدون موعد"}{late && <span className="block text-[11px]">متأخر</span>}
                    </span>
                    <span className="min-w-60 flex-1">
                      <b>{f.nextAction}</b>
                      <span className="block text-xs text-neutral-500"><Link href={`/pr/partnerships/${f.org.id}`} className="hover:underline">{f.org.name}</Link> · سجّله {f.user.name}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
