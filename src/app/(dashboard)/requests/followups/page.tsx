import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import FollowupsBoard from "@/components/FollowupsBoard";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { fawziOn } from "@/lib/fawzi-settings";
import { txNumber } from "@/lib/format";
import { daysSince } from "@/lib/tx-workflow";
import { visibleTxWhere } from "@/lib/transactions";

export const metadata = { title: "متابعة المنتظرين" };

// المعاملات المتوقفة بانتظار العميل: رسالة تذكير جاهزة لكل عميل (يكتبها فوزي أو نص ثابت) ورابط واتساب
export default async function FollowupsPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const user = await requireSection("requests");
  const all = (await searchParams).all === "1";
  const txs = await db.transaction.findMany({
    where: { AND: [visibleTxWhere(user), { waitingSince: { not: null }, stage: { kind: "OPEN" } }, all ? {} : { assigneeId: user.id }] },
    orderBy: { waitingSince: "asc" },
    take: 100,
    select: {
      id: true, number: true, title: true, waitingSince: true, waitingReason: true, confidential: true,
      assignee: { select: { name: true } },
      company: { select: { name: true, client: { select: { name: true, phone: true } } } },
    },
  });
  const rows = txs.map((t) => ({
    id: t.id, no: txNumber(t.number), title: t.title, reason: t.waitingReason ?? "", days: daysSince(t.waitingSince!),
    client: t.company.client.name, company: t.company.name, phone: t.company.client.phone ?? null,
    assignee: all ? t.assignee?.name ?? "—" : null, confidential: t.confidential,
  }));
  const tab = (on: boolean) => `rounded-full px-3 py-1 text-xs ${on ? "bg-brand-600 text-white" : "bg-neutral-100 text-neutral-700"}`;

  return (
    <div className="space-y-4">
      <PageHeader title="متابعة المنتظرين" />
      <p className="text-sm text-neutral-600">المعاملات المتوقفة بانتظار العميل، مع رسالة تذكير جاهزة لكل عميل تراجعها وترسلها عبر واتساب.</p>
      <div className="flex gap-2">
        <Link href="/requests/followups" className={tab(!all)}>معاملاتي</Link>
        <Link href="/requests/followups?all=1" className={tab(all)}>كل ما أراه</Link>
      </div>
      {rows.length ? <FollowupsBoard rows={rows} fawzi={await fawziOn()} /> : <p className="card p-6 text-center text-sm text-neutral-500">لا توجد معاملات بانتظار العميل.</p>}
    </div>
  );
}
