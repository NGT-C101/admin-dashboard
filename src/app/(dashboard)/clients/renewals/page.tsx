import Link from "next/link";
import { AlarmClock, CalendarRange, CheckCircle2, Users } from "lucide-react";
import RenewalList from "@/components/clients/RenewalList";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { RENEWAL_KIND_LABELS, type RenewalKind, renewalPlan } from "@/lib/renewals";

export const metadata = { title: "خطة التجديدات" };
type SP = { m?: string; mine?: string; k?: string };

export default async function RenewalsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("clients");
  const sp = await searchParams;
  const months = [3, 6, 12].includes(Number(sp.m)) ? Number(sp.m) : 3;
  const mine = sp.mine === "1";
  const all = await renewalPlan({ months, managerId: mine ? user.id : undefined, pastDays: 90 });
  const kind = sp.k && sp.k in RENEWAL_KIND_LABELS ? (sp.k as RenewalKind) : null;
  const rows = kind ? all.filter((i) => i.kind === kind) : all;
  const now = Date.now();
  const href = (o: Partial<SP>) => `/clients/renewals?${new URLSearchParams(Object.entries({ m: String(months), mine: mine ? "1" : undefined, k: kind ?? undefined, ...o }).filter(([, v]) => v) as [string, string][])}`;
  const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-sm border ${on ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`;

  return (
    <div className="space-y-6">
      <PageHeader title="خطة التجديدات" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "خطة التجديدات" }]} />
      <p className="text-sm text-navy-100">كل ما ينتهي لدى العملاء خلال الفترة المختارة، مرتّباً بالشهر. افتح «خطة التجديدات» في ملف أي عميل لإنشاء عرض سعر تجديد مجمّع أو فتح المعاملات دفعة واحدة.</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="بنود تجديد" value={all.length} icon={CalendarRange} />
        <Kpi label="منتهية فعلاً" value={all.filter((i) => i.due.getTime() < now).length} icon={AlarmClock} tone="text-rose-300" />
        <Kpi label="عليها معاملة أو عرض" value={all.filter((i) => i.openTx).length} icon={CheckCircle2} tone="text-emerald-300" />
        <Kpi label="عملاء معنيّون" value={new Set(all.map((i) => i.clientId)).size} icon={Users} />
      </div>
      <div className="flex flex-wrap gap-2">
        {[3, 6, 12].map((m) => <Link key={m} href={href({ m: String(m) })} className={chip(months === m)}>{m === 12 ? "سنة" : `${m} أشهر`}</Link>)}
        <span className="mx-1 w-px bg-white/20" />
        <Link href={href({ k: undefined })} className={chip(!kind)}>الكل</Link>
        {(Object.keys(RENEWAL_KIND_LABELS) as RenewalKind[]).filter((k) => all.some((i) => i.kind === k)).map((k) => (
          <Link key={k} href={href({ k })} className={chip(kind === k)}>{RENEWAL_KIND_LABELS[k]} ({all.filter((i) => i.kind === k).length})</Link>
        ))}
        <Link href={href({ mine: mine ? undefined : "1" })} className={chip(mine)}>عملائي فقط</Link>
      </div>
      {rows.length === 0 ? <div className="card p-8 text-center text-neutral-500">لا توجد تجديدات في هذه الفترة ✅</div> : (
        <div className="card p-5"><RenewalList items={rows} showClient /></div>
      )}
    </div>
  );
}
