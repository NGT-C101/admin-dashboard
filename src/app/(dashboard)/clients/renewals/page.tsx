import Link from "next/link";
import { AlarmClock, CalendarRange, CheckCircle2, MessageCircle, Users } from "lucide-react";
import RenewalList from "@/components/clients/RenewalList";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import Badge from "@/components/ui/Badge";
import { can, requireSection } from "@/lib/auth";
import { whatsappLink } from "@/lib/clients";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { RENEWAL_KIND_LABELS, RENEWAL_KIND_STYLES, RENEWAL_REMIND_DAYS, RENEWAL_REMIND_PREFIX, type RenewalItem, type RenewalKind, remindable, renewalPlan } from "@/lib/renewals";

export const metadata = { title: "خطة التجديدات" };
type SP = { m?: string; mine?: string; k?: string; v?: string };

export default async function RenewalsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("clients");
  const sp = await searchParams;
  const months = [3, 6, 12].includes(Number(sp.m)) ? Number(sp.m) : 3;
  const mine = sp.mine === "1";
  const all = await renewalPlan({ months, managerId: mine ? user.id : undefined, pastDays: 90 });
  const kind = sp.k && sp.k in RENEWAL_KIND_LABELS ? (sp.k as RenewalKind) : null;
  const rows = kind ? all.filter((i) => i.kind === kind) : all;
  const now = Date.now();
  const byClient = sp.v === "client";
  const href = (o: Partial<SP>) => `/clients/renewals?${new URLSearchParams(Object.entries({ m: String(months), mine: mine ? "1" : undefined, k: kind ?? undefined, v: byClient ? "client" : undefined, ...o }).filter(([, v]) => v) as [string, string][])}`;
  // عرض «حسب العميل»: بنود كل عميل مع زر تذكير واتساب برسالة جاهزة، وآخر تذكير أُرسل
  const groups = new Map<string, RenewalItem[]>();
  if (byClient) for (const i of rows) groups.set(i.clientId, [...(groups.get(i.clientId) ?? []), i]);
  const ids = [...groups.keys()];
  const [phones, lastSent] = byClient && ids.length ? await Promise.all([
    db.client.findMany({ where: { id: { in: ids } }, select: { id: true, phone: true, phone2: true, accountManager: { select: { name: true } } } }),
    db.interaction.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, type: "WHATSAPP", summary: { startsWith: RENEWAL_REMIND_PREFIX } }, _max: { occurredAt: true } }),
  ]) : [[], []];
  const canSend = can(user, "clients", "EDIT") || can(user, "requests", "EDIT");
  const clientCards = ids.map((id) => {
    const list = groups.get(id)!;
    const info = phones.find((p) => p.id === id);
    return { id, name: list[0].clientName, list, due: remindable(list).length, phone: !!whatsappLink(info?.phone ?? info?.phone2), manager: info?.accountManager?.name, last: lastSent.find((l) => l.clientId === id)?._max.occurredAt ?? null };
  }).sort((a, b) => b.due - a.due || a.list[0].due.getTime() - b.list[0].due.getTime());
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
        <span className="mx-1 w-px bg-white/20" />
        <Link href={href({ v: undefined })} className={chip(!byClient)}>حسب الشهر</Link>
        <Link href={href({ v: "client" })} className={chip(byClient)}>حسب العميل وتذكير واتساب</Link>
      </div>
      {byClient && <p className="text-sm text-navy-100">زر «تذكير واتساب» يفتح رسالة جاهزة بالفصحى فيها كل ما ينتهي لدى العميل خلال {RENEWAL_REMIND_DAYS} يوماً (أو انتهى) ولم تُفتح له معاملة، مع رابط بوابته إن وُجد، ويُسجَّل التذكير في سجل التواصل.</p>}
      {rows.length === 0 ? <div className="card p-8 text-center text-neutral-500">لا توجد تجديدات في هذه الفترة ✅</div> : byClient ? (
        <ul className="grid gap-3 lg:grid-cols-2">
          {clientCards.map((c) => (
            <li key={c.id} className="card space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link href={`/clients/directory/${c.id}?tab=renewals`} className="font-semibold hover:underline">{c.name}</Link>
                  <p className="text-xs text-neutral-500">{c.manager ? `مدير الحساب: ${c.manager} · ` : ""}{c.last ? `آخر تذكير: ${formatDate(c.last)}` : "لم يُرسل له تذكير بعد"}</p>
                </div>
                {canSend && (c.due === 0 ? <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">لا يحتاج تذكيراً الآن</Badge>
                  : c.phone ? <a href={`/clients/messages/send?kind=renewals&c=${c.id}`} target="_blank" rel="noopener" className="btn-primary !px-3 !py-1.5 !text-xs"><MessageCircle size={14} aria-hidden="true" /> تذكير واتساب ({c.due})</a>
                  : <Badge className="bg-amber-50 text-amber-800 ring-amber-200">لا يوجد جوال</Badge>)}
              </div>
              <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 text-sm">
                {c.list.map((i) => (
                  <li key={i.key} className="flex flex-wrap items-center gap-2 p-2">
                    <Badge className={RENEWAL_KIND_STYLES[i.kind]}>{RENEWAL_KIND_LABELS[i.kind]}</Badge>
                    <span className="min-w-0 flex-1 break-words">{i.title}</span>
                    {i.openTx && <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">{i.kind === "contract" ? "عليه عرض" : "عليه معاملة"}</Badge>}
                    <span className={`text-xs ${i.due.getTime() < now ? "text-rose-600" : "text-neutral-500"}`}>{formatDate(i.due)}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <div className="card p-5"><RenewalList items={rows} showClient /></div>
      )}
    </div>
  );
}
