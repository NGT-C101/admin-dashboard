import Link from "next/link";
import { Building2, ShieldAlert, ShieldCheck, TimerReset } from "lucide-react";
import { ScoreRing } from "@/components/clients/ComplianceSection";
import Badge from "@/components/ui/Badge";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import SearchBox from "@/components/ui/SearchBox";
import { arIn, arLookup } from "@/lib/ar-search";
import { requireSection } from "@/lib/auth";
import { ITEM_STATE_STYLES, companyItems, complianceScore } from "@/lib/compliance";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { riyadhToday } from "@/lib/time";

export const metadata = { title: "الامتثال النظامي" };
type SP = { f?: string; q?: string; mine?: string };
const FILTERS: [string, string][] = [["issues", "بحاجة لإجراء"], ["expired", "بها بنود منتهية"], ["low", "مؤشر أقل من 50%"], ["all", "كل الشركات"]];

export default async function CompliancePage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireSection("clients");
  const sp = await searchParams;
  const q = sp.q?.trim();
  const today = riyadhToday();
  const f = FILTERS.some(([k]) => k === sp.f) ? sp.f! : "issues";
  const mine = sp.mine === "1";
  const ar = await arLookup(q, ["Company", "Client"]);
  const companies = await db.company.findMany({
    where: {
      client: { archivedAt: null, ...(mine ? { accountManagerId: user.id } : {}) },
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { crNumber: { contains: q } }, ...arIn(ar, "Company", "id"), { client: { name: { contains: q, mode: "insensitive" } } }, ...arIn(ar, "Client", "clientId")] } : {}),
    },
    select: { id: true, name: true, crNumber: true, crExpiry: true, client: { select: { id: true, name: true } }, compliance: true },
    take: 2000,
  });
  const all = companies.map((c) => {
    const items = companyItems(c, c.compliance, today);
    const issues = items.filter((i) => i.state === "expired" || i.state === "soon");
    return {
      c, items, score: complianceScore(items.map((i) => i.state)),
      expired: items.filter((i) => i.state === "expired"), soon: items.filter((i) => i.state === "soon"),
      missing: items.filter((i) => i.state === "missing").length, issues,
    };
  });
  const rows = all.filter((r) => f === "all" ? true : f === "expired" ? r.expired.length > 0 : f === "low" ? (r.score ?? 0) < 50 : r.issues.length > 0 || r.missing > 0)
    .sort((a, b) => (a.score ?? -1) - (b.score ?? -1) || b.expired.length - a.expired.length);
  const scored = all.filter((r) => r.score != null);
  const avg = scored.length ? Math.round(scored.reduce((n, r) => n + r.score!, 0) / scored.length) : null;
  const href = (o: Partial<SP>) => {
    const u = new URLSearchParams(Object.entries({ f, q, mine: mine ? "1" : undefined, ...o }).filter(([, v]) => v) as [string, string][]);
    return `/clients/compliance?${u}`;
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الامتثال النظامي" crumbs={[{ label: "العملاء", href: "/clients/directory" }, { label: "الامتثال النظامي" }]} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="متوسط مؤشر الامتثال" value={avg == null ? "—" : `${avg}%`} icon={ShieldCheck} tone={avg == null ? "text-white" : avg >= 80 ? "text-emerald-300" : avg >= 50 ? "text-gold-300" : "text-rose-300"} hint={`عبر ${all.length} شركة`} />
        <Kpi label="شركات بها بنود منتهية" value={all.filter((r) => r.expired.length).length} icon={ShieldAlert} tone="text-rose-300" />
        <Kpi label="بنود تنتهي خلال 30 يوماً" value={all.reduce((n, r) => n + r.soon.length, 0)} icon={TimerReset} tone="text-gold-300" />
        <Kpi label="شركات بيانات امتثالها ناقصة" value={all.filter((r) => r.missing >= 3).length} icon={Building2} hint="ثلاثة بنود أو أكثر غير مسجّلة" />
      </div>
      <div className="flex flex-wrap gap-2">
        {FILTERS.map(([k, l]) => (
          <Link key={k} href={href({ f: k })} className={`rounded-full px-3 py-1.5 text-sm border ${f === k ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>{l}</Link>
        ))}
        <Link href={href({ mine: mine ? undefined : "1" })} className={`rounded-full px-3 py-1.5 text-sm border ${mine ? "bg-gold-500 border-gold-500 text-navy-950 font-semibold" : "border-white/20 text-navy-100 hover:bg-white/10"}`}>عملائي فقط</Link>
      </div>
      <SearchBox placeholder="اسم الشركة أو العميل أو رقم السجل" defaultValue={q}>
        <input type="hidden" name="f" value={f} />{mine && <input type="hidden" name="mine" value="1" />}
      </SearchBox>
      <div className="card overflow-x-auto p-0">
        {rows.length === 0 ? <p className="p-8 text-center text-neutral-500">لا توجد شركات ضمن هذا الفلتر ✅</p> : (
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-xs text-neutral-500">
              <tr><th className="p-3 text-start">الشركة</th><th className="p-3">المؤشر</th><th className="p-3 text-start">منتهية</th><th className="p-3 text-start">تنتهي قريباً</th><th className="p-3 text-start">غير مسجّلة</th></tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {rows.map((r) => (
                <tr key={r.c.id}>
                  <td className="p-3">
                    <Link href={`/clients/companies/${r.c.id}?tab=compliance`} className="font-semibold link">{r.c.name}</Link>
                    <div className="text-xs text-neutral-500">{r.c.client.name}</div>
                  </td>
                  <td className="p-3"><div className="flex justify-center"><ScoreRing score={r.score} size="sm" /></div></td>
                  <td className="p-3"><div className="flex flex-wrap gap-1">{r.expired.map((i) => <Badge key={i.key} className={ITEM_STATE_STYLES.expired}>{i.title}</Badge>)}{!r.expired.length && <span className="text-neutral-400">—</span>}</div></td>
                  <td className="p-3"><div className="flex flex-wrap gap-1">{r.soon.map((i) => <Badge key={i.key} className={ITEM_STATE_STYLES.soon}>{i.title} · {formatDate(i.view!.expiryDate!)}</Badge>)}{!r.soon.length && <span className="text-neutral-400">—</span>}</div></td>
                  <td className="p-3 text-neutral-600">{r.missing || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
