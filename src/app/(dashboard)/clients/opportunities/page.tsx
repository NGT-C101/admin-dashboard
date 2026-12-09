import Link from "next/link";
import { BellOff, Briefcase, FilePlus2, Flame, Lightbulb, Plus } from "lucide-react";
import Badge from "@/components/ui/Badge";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { findServiceId } from "@/lib/client-ops";
import { formatDate } from "@/lib/format";
import { OPP_KINDS, type OppKind } from "@/lib/opportunity-kinds";
import { type Opportunity, getOpportunities } from "@/lib/opportunities";
import { dismissOpportunity } from "../opportunity-actions";

export const metadata = { title: "فرص البيع" };
type SP = { k?: string; mine?: string };

export default async function OpportunitiesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("clients");
  const sp = await searchParams;
  const mine = sp.mine === "1";
  const all = await getOpportunities(mine ? { managerId: user.id } : {});
  const kind = sp.k && sp.k in OPP_KINDS ? (sp.k as OppKind) : null;
  const rows = kind ? all.filter((o) => o.kind === kind) : all;
  const counts = new Map<OppKind, number>();
  for (const o of all) counts.set(o.kind, (counts.get(o.kind) ?? 0) + 1);
  // الخدمة المقترحة لكل فرصة (مرة واحدة لكل مجموعة كلمات)
  const svc = new Map<string, string | null>();
  for (const o of rows) { const k = o.services.join("|"); if (k && !svc.has(k)) svc.set(k, await findServiceId(o.services)); }
  const edit = can(user, "clients", "EDIT"), tx = can(user, "requests", "EDIT");
  const href = (o: Partial<SP>) => {
    const u = new URLSearchParams(Object.entries({ k: kind ?? undefined, mine: mine ? "1" : undefined, ...o }).filter(([, v]) => v) as [string, string][]);
    return `/clients/opportunities?${u}`;
  };
  const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-sm border ${on ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`;

  return (
    <div className="space-y-6">
      <PageHeader title="فرص البيع" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "فرص البيع" }]} />
      <p className="text-sm text-navy-100">فرص تُستنتج تلقائياً من بيانات العملاء: انتهاء السجلات والرخص ووثائق العمالة والعقود، ونطاقات المنشآت، والعملاء المتكررين دون عقد، والعملاء الخاملين والمحتملين. تختفي الفرصة عند فتح صفقة لها أو تجاهلها.</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="فرص متاحة" value={all.length} icon={Lightbulb} />
        <Kpi label="عاجلة" value={all.filter((o) => o.priority === 1).length} icon={Flame} tone="text-rose-300" hint="خلال 15 يوماً أو منتهية" />
        <Kpi label="عملاء معنيّون" value={new Set(all.map((o) => o.clientId)).size} icon={Briefcase} />
        <Kpi label="بلا مدير حساب" value={all.filter((o) => !o.managerId).length} icon={BellOff} hint="تُسند لمدير الحساب عند تعيينه" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={href({ k: undefined })} className={chip(!kind)}>الكل ({all.length})</Link>
        {(Object.keys(OPP_KINDS) as OppKind[]).filter((k) => counts.get(k)).map((k) => (
          <Link key={k} href={href({ k })} className={chip(kind === k)}>{OPP_KINDS[k].label} ({counts.get(k)})</Link>
        ))}
        <Link href={href({ mine: mine ? undefined : "1" })} className={chip(mine)}>عملائي فقط</Link>
      </div>

      {rows.length === 0 ? <div className="card p-8 text-center text-neutral-500">لا توجد فرص حالياً ✅</div> : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {rows.map((o) => <Card key={o.key} o={o} serviceId={svc.get(o.services.join("|")) ?? null} />)}
        </ul>
      )}
    </div>
  );

  function Card({ o, serviceId }: { o: Opportunity; serviceId: string | null }) {
    const deal = new URLSearchParams({ clientId: o.clientId, title: o.title, source: "فرصة تلقائية", notes: o.detail, key: o.key, ...(serviceId ? { serviceId } : {}) });
    const txq = o.companyId && o.kind !== "workers" ? new URLSearchParams({ companyId: o.companyId, title: o.title, description: o.detail, ...(o.complianceId ? { complianceId: o.complianceId } : {}), ...(serviceId ? { serviceId } : {}) }) : null;
    return (
      <li className="card flex flex-col gap-2 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge className={OPP_KINDS[o.kind].style}>{OPP_KINDS[o.kind].label}</Badge>
          {o.priority === 1 && <Badge className="bg-rose-50 text-rose-700 ring-rose-200">عاجلة</Badge>}
          {o.due && <span className="ms-auto text-xs text-neutral-500">{formatDate(o.due)}</span>}
        </div>
        <h3 className="font-semibold">{o.title}</h3>
        <p className="text-sm text-neutral-600">{o.detail}</p>
        <p className="text-xs text-neutral-500">
          <Link href={`/clients/directory/${o.clientId}`} className="link">{o.clientName}</Link>
          {o.companyId && <> · <Link href={`/clients/companies/${o.companyId}`} className="link">{o.companyName}</Link></>}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-3 text-xs">
          {edit && <Link href={`/clients/pipeline/new?${deal}`} className="btn-primary !px-2.5 !py-1 !text-xs"><Plus size={14} /> صفقة</Link>}
          {tx && <Link href={`/requests/quotes/new?clientId=${o.clientId}${o.companyId ? `&companyId=${o.companyId}` : ""}`} className="btn-secondary !px-2.5 !py-1 !text-xs"><FilePlus2 size={14} /> عرض سعر</Link>}
          {tx && txq && <Link href={`/requests/all/new?${txq}`} className="btn-secondary !px-2.5 !py-1 !text-xs">معاملة مباشرة</Link>}
          {o.kind === "workers" && <Link href={`/clients/companies/${o.companyId}?tab=workers`} className="btn-secondary !px-2.5 !py-1 !text-xs">العمالة ومعاملات التجديد</Link>}
          {edit && (
            <form action={dismissOpportunity} className="ms-auto flex items-center gap-1">
              <input type="hidden" name="key" value={o.key} />
              <select name="days" defaultValue="30" className="rounded-lg border border-neutral-200 bg-transparent px-1 py-0.5 text-xs" aria-label="مدة التجاهل">
                <option value="7">أسبوع</option><option value="30">شهر</option><option value="90">3 أشهر</option><option value="365">سنة</option>
              </select>
              <button className="text-neutral-500 hover:text-rose-600 hover:underline">تجاهل</button>
            </form>
          )}
        </div>
      </li>
    );
  }
}
