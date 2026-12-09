import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import Badge from "@/components/ui/Badge";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import { visibleTxWhere } from "@/lib/transactions";
import { RISK_LABELS, RISK_SELECT, RISK_STYLES, durationStats, expectedFinish, riskInput, statsFor, txRisk } from "@/lib/tx-insights";

export const metadata = { title: "معاملات في خطر" };

const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-sm border ${on ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`;

// إنذار مبكر: المعاملات الجارية المرجّح تأخرها قبل أن تتجاوز موعدها، مع أسباب كل منها
export default async function RiskPage({ searchParams }: { searchParams: Promise<{ mine?: string; all?: string }> }) {
  const user = await requireSection("requests");
  const { mine, all } = await searchParams;
  const rows = await db.transaction.findMany({
    where: { AND: [visibleTxWhere(user), { stage: { kind: "OPEN" } }, mine ? { assigneeId: user.id } : {}] },
    select: {
      id: true, number: true, title: true, company: { select: { name: true } }, assignee: { select: { name: true } },
      ...RISK_SELECT,
    },
    take: 3000,
  });
  const stats = await durationStats(db, rows.map((t) => t.serviceTypeId));
  const scored = rows.map((t) => {
    const st = statsFor(stats, t);
    return { t, r: txRisk(riskInput(t), st), exp: expectedFinish(t, st) };
  });
  const overdue = scored.filter((x) => x.r.overdue).length;
  const list = scored.filter((x) => !x.r.overdue && (all ? x.r.level !== "low" || x.r.score > 0 : x.r.level !== "low")).sort((a, b) => b.r.score - a.r.score);
  const high = list.filter((x) => x.r.level === "high").length, medium = list.filter((x) => x.r.level === "medium").length;
  const q = (o: { mine?: string; all?: string }) => { const p = new URLSearchParams(Object.entries(o).filter((e): e is [string, string] => !!e[1])); const s = p.toString(); return `/requests/risk${s ? `?${s}` : ""}`; };

  return (
    <div className="space-y-6">
      <PageHeader title="معاملات في خطر" crumbs={[{ label: "المعاملات", href: "/requests/all" }, { label: "معاملات في خطر" }]} />
      <p className="text-sm text-navy-100">
        إنذار مبكر قبل التأخير: تُقيَّم كل معاملة جارية من عمرها مقارنةً بالمعاملات المماثلة المنجزة، وقرب موعدها، وتعثّرها في مرحلتها، وملاحظات الجهة، والاستلام، وآخر تحديث عليها.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={q({ all })} className={chip(!mine)}>كل المعاملات</Link>
        <Link href={q({ mine: "1", all })} className={chip(!!mine)}>معاملاتي</Link>
        <Link href={q({ mine, all: all ? undefined : "1" })} className={chip(!!all)}>إظهار المؤشرات الخفيفة أيضاً</Link>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="خطر عالٍ" value={high} tone={high ? "text-rose-300" : undefined} />
        <Kpi label="خطر متوسط" value={medium} tone={medium ? "text-amber-300" : undefined} />
        <Kpi label="جارية تم تقييمها" value={rows.length} />
        <Link href={`/requests/all?status=overdue${mine ? "&assignee=me" : ""}`} className="block"><Kpi label="متأخرة فعلاً (قائمة مستقلة)" value={overdue} /></Link>
      </div>
      {list.length === 0 ? (
        <p className="card p-8 text-center text-neutral-500">لا توجد معاملات في خطر الآن ✅</p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2 [&>*]:min-w-0">
          {list.slice(0, 200).map(({ t, r, exp }) => (
            <li key={t.id} className={`card p-4 ${r.level === "high" ? "ring-2 ring-rose-300" : ""}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Link href={`/requests/all/${t.id}`} className="min-w-0 font-semibold hover:underline">
                  <span className="text-brand-700" dir="ltr">{txNumber(t.number)}</span> {t.title}
                </Link>
                <Badge className={RISK_STYLES[r.level]}><ShieldAlert size={12} className="inline" /> {RISK_LABELS[r.level]} · {r.score}</Badge>
              </div>
              <p className="text-xs text-neutral-500">{t.company.name} · {t.assignee?.name ?? "بلا مسؤول"} · {t.stage.name}{t.dueDate && ` · الموعد ${formatDate(t.dueDate)}`}{exp && ` · المتوقع ${formatDate(exp.date)}`}</p>
              <ul className="mt-2 list-disc space-y-0.5 ps-5 text-sm">{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
