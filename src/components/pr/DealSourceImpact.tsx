// أثر الحملة أو الفعالية على المبيعات: الصفقات التي جاءت منها، وما كُسب منها، والعائد مقارنة بالتكلفة
import Link from "next/link";
import { TrendingUp } from "lucide-react";
import { db } from "@/lib/db";
import { DEAL_STAGE_LABELS, dealCode } from "@/lib/deals";
import { formatSAR } from "@/lib/format";

export default async function DealSourceImpact({ by, cost, canSee, newHref }: {
  by: { campaignId: string } | { eventId: string }; cost: number | null; canSee: boolean; newHref: string | null;
}) {
  const deals = await db.deal.findMany({
    where: by, orderBy: { createdAt: "desc" },
    select: { id: true, number: true, title: true, stage: true, value: true, client: { select: { name: true } } },
  });
  const won = deals.filter((d) => d.stage === "WON");
  const wonValue = won.reduce((s, d) => s + Number(d.value ?? 0), 0);
  const open = deals.filter((d) => d.stage !== "WON" && d.stage !== "LOST").length;
  const roi = cost && cost > 0 && wonValue > 0 ? Math.round((wonValue / cost) * 10) / 10 : null;
  return (
    <section className="card space-y-3 p-5" aria-labelledby="deal-impact-h">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="deal-impact-h" className="flex items-center gap-2 font-semibold"><TrendingUp size={17} aria-hidden="true" /> الأثر على المبيعات</h2>
        {newHref && <Link href={newHref} className="btn-secondary ms-auto !px-3 !py-1 !text-xs">صفقة جديدة من هنا</Link>}
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div className="rounded-lg bg-neutral-50 p-2">صفقات: <b>{deals.length}</b></div>
        <div className="rounded-lg bg-neutral-50 p-2">جارية: <b>{open}</b></div>
        <div className="rounded-lg bg-neutral-50 p-2">مكسوبة: <b>{won.length}</b>{wonValue > 0 && <> — {formatSAR(wonValue)}</>}</div>
        <div className="rounded-lg bg-neutral-50 p-2">العائد مقابل التكلفة: <b dir="ltr">{roi != null ? `×${roi}` : "—"}</b></div>
      </div>
      {deals.length === 0
        ? <p className="text-sm text-neutral-500">لم تُسجَّل صفقات من هنا بعد. عند إنشاء صفقة اختر الحملة أو الفعالية مصدراً لها.</p>
        : canSee && (
          <ul className="divide-y divide-neutral-100 text-sm">
            {deals.slice(0, 8).map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-2 py-1.5">
                <Link href={`/clients/pipeline/${d.id}`} className="link">{dealCode(d.number)}</Link>
                <span>{d.title}</span>
                <span className="text-xs text-neutral-500">— {d.client.name}</span>
                <span className="ms-auto text-xs text-neutral-500">{DEAL_STAGE_LABELS[d.stage]}{d.value ? ` · ${formatSAR(d.value)}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
