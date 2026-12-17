// صندوق الموافقات: كل قرار ينتظرني من كل الأقسام في مكان واحد — القرار نفسه يُتخذ في صفحة القسم
import Link from "next/link";
import { AlarmClock, Hourglass, Inbox, Layers } from "lucide-react";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { requireUser } from "@/lib/auth";
import { GROUP_LABELS, KIND_LABELS, LATE_HOURS, groupApprovals, isLate, kindCounts, waitingHours, waitingText, type ApprovalItem, type ApprovalKind } from "@/lib/approvals";
import { myApprovals } from "@/lib/approvals-server";

export const metadata = { title: "بانتظار قراري" };
export const dynamic = "force-dynamic";

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<{ k?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const now = new Date();
  const items = await myApprovals(user);
  const kind = sp.k && sp.k in KIND_LABELS ? (sp.k as ApprovalKind) : undefined;
  const shown = kind ? items.filter((i) => i.kind === kind) : items;
  const late = items.filter((i) => isLate(i.since, now)).length;
  const oldest = items.reduce<ApprovalItem | null>((o, i) => (!o || i.since < o.since ? i : o), null);
  const groups = groupApprovals(shown);
  const chip = (on: boolean) => `rounded-full px-3 py-1 ${on ? "bg-navy-900 text-white" : "bg-white ring-1 ring-neutral-200"}`;

  return (
    <div className="space-y-6">
      <PageHeader title="بانتظار قراري" subtitle="كل الطلبات التي تنتظر موافقتك أو اعتمادك من الأقسام كلها — اضغط الطلب لتبتّ فيه من صفحته"
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "بانتظار قراري" }]} />

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Kpi label="بانتظار قرارك" value={items.length} icon={Inbox} />
        <Kpi label={`تجاوزت ${LATE_HOURS} ساعة`} value={late} tone={late ? "text-rose-300" : "text-white"} icon={AlarmClock} />
        <Kpi label="أقدم طلب" value={oldest ? waitingText(oldest.since, now).replace("منذ ", "") : "—"} icon={Hourglass} />
        <Kpi label="أنواع الطلبات" value={kindCounts(items).length} icon={Layers} />
      </div>

      {items.length > 0 && (
        <div className="flex flex-wrap gap-1 text-xs">
          <Link href="/approvals" prefetch={false} className={chip(!kind)}>الكل ({items.length})</Link>
          {kindCounts(items).map(([k, n]) => (
            <Link key={k} href={`/approvals?k=${k}`} prefetch={false} className={chip(kind === k)}>{KIND_LABELS[k]} ({n})</Link>
          ))}
        </div>
      )}

      {shown.length === 0 && <p className="card p-10 text-center text-sm text-neutral-500">لا شيء ينتظر قرارك الآن ✅</p>}

      {groups.map((g) => (
        <section key={g.group} className="card overflow-hidden" aria-label={GROUP_LABELS[g.group]}>
          <h2 className="flex items-center gap-2 px-5 pt-4 text-base font-bold text-navy-900">
            {g.label} <span className="rounded-full bg-neutral-100 px-2 text-xs text-neutral-600">{g.items.length}</span>
          </h2>
          <ul className="divide-y divide-neutral-100 px-2 py-2">
            {g.items.map((i) => <Row key={i.key} i={i} now={now} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Row({ i, now }: { i: ApprovalItem; now: Date }) {
  const late = isLate(i.since, now);
  const veryLate = waitingHours(i.since, now) > LATE_HOURS * 3;
  return (
    <li className={`flex items-center gap-3 px-3 py-2.5 ${late ? "border-s-2 border-s-rose-400" : ""}`}>
      <span className="hidden w-32 shrink-0 text-[11px] text-neutral-500 sm:block">{KIND_LABELS[i.kind]}</span>
      <span className="min-w-0 flex-1">
        <Link href={i.href} prefetch={false} className="block truncate font-medium hover:underline">
          <span className="text-neutral-500 sm:hidden">{KIND_LABELS[i.kind]} · </span>{i.title}
        </Link>
        <span className="block truncate text-xs text-neutral-500">
          <span dir="ltr" className="tabular-nums">{i.ref}</span>{i.who ? ` · ${i.who}` : ""}
        </span>
      </span>
      <span className={`shrink-0 text-xs ${late ? "font-semibold text-rose-700" : "text-neutral-500"}`}>
        {waitingText(i.since, now)}{veryLate ? " ⚠" : ""}
      </span>
    </li>
  );
}
