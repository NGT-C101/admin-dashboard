// قائمة بنود التجديد (مجمّعة بالشهر) مع اختيار للعرض المجمّع أو فتح المعاملات
import Link from "next/link";
import Badge from "@/components/ui/Badge";
import { formatDate } from "@/lib/format";
import { RENEWAL_KIND_LABELS, RENEWAL_KIND_STYLES, type RenewalItem } from "@/lib/renewals";
import { GREGORIAN_MONTHS } from "@/lib/time";

export function monthGroups(items: RenewalItem[]) {
  const m = new Map<string, RenewalItem[]>();
  const now = Date.now();
  for (const i of items) {
    const k = i.due.getTime() < now ? "past" : i.due.toISOString().slice(0, 7);
    m.set(k, [...(m.get(k) ?? []), i]);
  }
  return [...m.entries()].map(([k, list]) => ({ key: k, label: k === "past" ? "منتهية (خلال آخر 90 يوماً)" : `${GREGORIAN_MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`, list }));
}

export default function RenewalList({ items, selectable, showClient }: { items: RenewalItem[]; selectable?: boolean; showClient?: boolean }) {
  return (
    <div className="space-y-4">
      {monthGroups(items).map((g) => (
        <section key={g.key} className="space-y-2">
          <h3 className={`text-sm font-semibold ${g.key === "past" ? "text-rose-500" : ""}`}>{g.label} <span className="text-xs font-normal text-neutral-500">({g.list.length})</span></h3>
          <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
            {g.list.map((i) => (
              <li key={i.key} className="flex min-w-0 flex-wrap items-center gap-2 p-2.5 text-sm">
                {selectable && <input type="checkbox" name="keys" value={i.key} defaultChecked={!i.openTx} aria-label={i.title} className="size-4 shrink-0 accent-brand-600" />}
                <Badge className={RENEWAL_KIND_STYLES[i.kind]}>{RENEWAL_KIND_LABELS[i.kind]}</Badge>
                <span className="min-w-0 flex-1 break-words font-medium">{i.title}</span>
                {showClient && <Link href={`/clients/directory/${i.clientId}?tab=renewals`} className="link text-xs">{i.clientName}</Link>}
                {i.openTx && <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">{i.kind === "contract" ? "عليه عرض تجديد" : "عليه معاملة جارية"}</Badge>}
                <span className={`text-xs ${i.due.getTime() < Date.now() ? "text-rose-600" : "text-neutral-500"}`}>{formatDate(i.due)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
