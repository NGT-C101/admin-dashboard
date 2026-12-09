import Link from "next/link";
import { ClipboardCheck, Gauge, ListChecks, UserPlus } from "lucide-react";
import OnboardingCard from "@/components/clients/OnboardingCard";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { QUALITY_FIELDS, type QualityKey, clientChecks } from "@/lib/client-quality";

export const metadata = { title: "جودة البيانات واستلام العملاء" };
type SP = { f?: string; mine?: string };

export default async function DataQualityPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("clients");
  const sp = await searchParams;
  const mine = sp.mine === "1";
  const all = await clientChecks({ status: { not: "LEAD" }, ...(mine ? { accountManagerId: user.id } : {}) });
  const onboarding = all.filter((c) => !c.onboardedAt);
  const f = sp.f && sp.f in QUALITY_FIELDS ? (sp.f as QualityKey) : null;
  const rows = (f ? all.filter((c) => c.missing.includes(f)) : all.filter((c) => c.score < 100)).sort((a, b) => a.score - b.score);
  const avg = all.length ? Math.round(all.reduce((s, c) => s + c.score, 0) / all.length) : 100;
  const edit = can(user, "clients", "EDIT");
  const href = (o: Partial<SP>) => `/clients/data-quality?${new URLSearchParams(Object.entries({ f: f ?? undefined, mine: mine ? "1" : undefined, ...o }).filter(([, v]) => v) as [string, string][])}`;
  const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-sm border ${on ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`;
  const bar = (s: number) => (s >= 80 ? "bg-emerald-500" : s >= 50 ? "bg-amber-500" : "bg-rose-500");

  return (
    <div className="space-y-6">
      <PageHeader title="جودة البيانات واستلام العملاء" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "جودة البيانات" }]} />
      <p className="text-sm text-navy-100">البيانات الكاملة شرط لعمل التنبيهات والتجديدات والرسائل بدقة. اضغط على أي نقص لعرض العملاء الذين ينقصهم، ثم افتح ملف العميل لاستكماله.</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="متوسط اكتمال البيانات" value={`${avg}%`} icon={Gauge} tone={avg >= 80 ? "text-emerald-300" : avg >= 50 ? "text-amber-300" : "text-rose-300"} />
        <Kpi label="عملاء بيانات مكتملة" value={all.filter((c) => c.score === 100).length} icon={ClipboardCheck} hint={`من ${all.length}`} />
        <Kpi label="ينقصهم بيانات" value={all.filter((c) => c.score < 100).length} icon={ListChecks} />
        <Kpi label="قيد الاستلام" value={onboarding.length} icon={UserPlus} />
      </div>

      {onboarding.length > 0 && (
        <section className="card space-y-4 p-5">
          <h2 className="font-semibold">عملاء جدد قيد الاستلام</h2>
          <ul className="grid gap-4 lg:grid-cols-2">
            {onboarding.map((c) => <li key={c.id} className="rounded-xl border border-neutral-200 p-3"><OnboardingCard c={c} edit={edit} compact /></li>)}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        <Link href={href({ f: undefined })} className={chip(!f)}>كل النواقص</Link>
        {(Object.keys(QUALITY_FIELDS) as QualityKey[]).map((k) => {
          const n = all.filter((c) => c.missing.includes(k)).length;
          return n ? <Link key={k} href={href({ f: k })} className={chip(f === k)}>{QUALITY_FIELDS[k]} ({n})</Link> : null;
        })}
        <Link href={href({ mine: mine ? undefined : "1" })} className={chip(mine)}>عملائي فقط</Link>
      </div>
      {rows.length === 0 ? <div className="card p-8 text-center text-neutral-500">البيانات مكتملة ✅</div> : (
        <div className="card overflow-x-auto p-0">
          <table className="table min-w-[640px]">
            <thead><tr><th>العميل</th><th className="w-40">الاكتمال</th><th>الناقص</th><th>مدير الحساب</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td><Link href={`/clients/directory/${c.id}`} className="link font-medium">{c.name}</Link></td>
                  <td>
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-100"><div className={`h-full ${bar(c.score)}`} style={{ width: `${c.score}%` }} /></div>
                      <span className="w-9 text-xs tabular-nums">{c.score}%</span>
                    </div>
                  </td>
                  <td className="text-xs text-neutral-600">{c.missing.map((k) => QUALITY_FIELDS[k]).join("، ")}</td>
                  <td>{c.manager ?? <span className="text-rose-600">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
