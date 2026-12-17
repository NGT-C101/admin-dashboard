// عهدتي النقدية: الأمين يرى رصيده ويسجّل مصروفاته بإيصالاتها ويتابع اعتمادها
import Link from "next/link";
import { redirect } from "next/navigation";
import Collapsible from "@/components/ui/Collapsible";
import PageHeader from "@/components/ui/PageHeader";
import { CashBar, SpendForm, SpendRow, Statement, statementLines } from "@/components/petty/PettyParts";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatSAR } from "@/lib/format";
import { fundBalances, fundSums, sar } from "@/lib/petty";
import { activeCenters } from "@/lib/cost-centers";

export const metadata = { title: "عهدتي النقدية" };

export default async function MyPettyCashPage() {
  const user = await requireUser();
  const funds = await db.pettyFund.findMany({
    where: { custodianId: user.id }, orderBy: [{ active: "desc" }, { createdAt: "asc" }],
    include: {
      moves: { select: { kind: true, amount: true, date: true, reference: true, createdAt: true } },
      spends: { orderBy: [{ date: "desc" }, { number: "desc" }], include: { receipts: { select: { id: true, fileName: true } }, expense: { select: { id: true, date: true } } } },
    },
  });
  if (!funds.length) redirect("/me");
  const [sums, centers] = await Promise.all([fundSums(db, funds.map((f) => f.id)), activeCenters()]);

  return (
    <div className="space-y-6">
      <PageHeader title="عهدتي النقدية" subtitle="سجّل كل مصروف بإيصاله فور صرفه؛ تعتمده الحسابات ثم تعوّض عهدتك" crumbs={[{ label: "خدماتي", href: "/me" }, { label: "عهدتي النقدية" }]} />
      {funds.map((f) => {
        const b = fundBalances(Number(f.limit), sums.get(f.id)!);
        return (
          <div key={f.id} className="space-y-4">
            <section className="card space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-navy-900">{f.name}{f.active ? "" : " — موقوفة"}</h2>
                {b.pendingCount > 0 && <span className="text-xs text-amber-800"><span className="nx-num">{b.pendingCount}</span> مصروف بانتظار الاعتماد (<span className="nx-num">{formatSAR(sar(b.pending))}</span>)</span>}
              </div>
              <CashBar b={b} />
            </section>
            {f.active && (
              <Collapsible label="تسجيل مصروف جديد" defaultOpen={b.pendingCount === 0}>
                <SpendForm fundId={f.id} cashLabel={formatSAR(sar(b.cash))} centers={centers} />
              </Collapsible>
            )}
            <section className="card">
              <h3 className="border-b border-neutral-100 p-4 font-bold text-navy-900">مصروفاتي</h3>
              {f.spends.length ? <ul className="divide-y divide-neutral-100">{f.spends.slice(0, 30).map((s) => <SpendRow key={s.id} s={s} userId={user.id} />)}</ul>
                : <p className="p-4 text-sm text-neutral-500">لم تسجّل مصروفات بعد.</p>}
            </section>
            <section className="card">
              <h3 className="border-b border-neutral-100 p-4 font-bold text-navy-900">كشف الحركة</h3>
              <Statement lines={statementLines(f.moves, f.spends)} />
            </section>
          </div>
        );
      })}
      <p className="text-xs text-neutral-500">لأي استفسار عن رصيد العهدة راجع <Link prefetch={false} href="/chat" className="text-navy-700 hover:underline">الحسابات</Link>.</p>
    </div>
  );
}
