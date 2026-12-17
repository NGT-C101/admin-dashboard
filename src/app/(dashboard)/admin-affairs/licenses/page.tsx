// تراخيص الشركة واشتراكاتها: ما ينتهي قريباً، التكلفة الشهرية والسنوية، والتجديدات القادمة خلال 90 يوماً
import Link from "next/link";
import { AlertTriangle, BadgeCheck, CalendarClock, Wallet } from "lucide-react";
import type { OrgItemType } from "@prisma/client";
import ActionForm from "@/components/ui/ActionForm";
import Kpi from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { can, requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, formatSAR } from "@/lib/format";
import { countText } from "@/lib/hr";
import { ORG_STATE_LABELS, ORG_STATE_STYLES, ORG_TYPE_LABELS, type OrgState, annualCost, cycleLabel, monthlyCost, orgDaysTo, orgItemNumber, orgState, seatsState } from "@/lib/org-items";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { addBasics } from "./actions";

export const metadata = { title: "تراخيص الشركة واشتراكاتها" };

const STATES: OrgState[] = ["expired", "soon", "nodate", "ok", "cancelled"];

export default async function OrgItemsPage({ searchParams }: { searchParams: Promise<{ type?: string; state?: string }> }) {
  const user = await requireSection("admin-affairs");
  const sp = await searchParams;
  const today = riyadhToday();
  const all = await db.orgItem.findMany({ orderBy: [{ expiryDate: { sort: "asc", nulls: "first" } }, { title: "asc" }], include: { owner: { select: { name: true } } } });
  const rows = all.map((i) => ({ ...i, costN: i.cost === null ? null : Number(i.cost), st: orgState(i, today) }));
  const active = rows.filter((r) => r.st !== "cancelled");
  const monthly = active.reduce((s, r) => s + monthlyCost({ cost: r.costN, everyMonths: r.everyMonths }), 0);
  const in90 = active.filter((r) => r.expiryDate && r.expiryDate >= today && r.expiryDate.getTime() <= today.getTime() + 90 * DAY_MS);
  const due90 = in90.reduce((s, r) => s + (r.costN ?? 0), 0);
  const alerts = active.filter((r) => r.st === "expired" || r.st === "soon").length;
  const byType = new Map<OrgItemType, number>();
  for (const r of active) byType.set(r.type, (byType.get(r.type) ?? 0) + annualCost({ cost: r.costN, everyMonths: r.everyMonths }));
  const shown = rows.filter((r) => (!sp.type || r.type === sp.type) && (sp.state ? r.st === sp.state : r.st !== "cancelled"))
    .sort((x, y) => STATES.indexOf(x.st) - STATES.indexOf(y.st)); // المنتهي ثم القريب ثم الناقص ثم الساري
  const edit = can(user, "admin-affairs", "EDIT");
  const q = (k: "type" | "state", v?: string) => { const p = new URLSearchParams({ ...(sp.type ? { type: sp.type } : {}), ...(sp.state ? { state: sp.state } : {}) }); if (v) p.set(k, v); else p.delete(k); const s = p.toString(); return s ? `?${s}` : "?"; };

  return (
    <div className="space-y-6">
      <PageHeader title="تراخيص الشركة واشتراكاتها" subtitle="السجل التجاري والرخص والشهادات والاشتراكات والتأمين والعقود — بتاريخ الانتهاء والتكلفة والمسؤول"
        crumbs={[{ label: "الشؤون الإدارية" }, { label: "التراخيص والاشتراكات" }]}
        actions={edit ? <Link href="/admin-affairs/licenses/new" prefetch={false} className="btn-primary">بند جديد</Link> : undefined} />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Kpi label="البنود السارية" value={active.length} icon={BadgeCheck} />
        <Kpi label="منتهية أو قريبة الانتهاء" value={alerts} tone={alerts ? "text-rose-300" : "text-white"} icon={AlertTriangle} />
        <Kpi label="التكلفة الشهرية المكافئة" value={formatSAR(monthly)} hint={`سنوياً ${formatSAR(monthly * 12)}`} icon={Wallet} />
        <Kpi label="تجديدات خلال 90 يوماً" value={formatSAR(due90)} hint={in90.length ? countText(in90.length, ["بند واحد", "بندان", "بنود", "بنداً"]) : "لا شيء"} icon={CalendarClock} />
      </div>

      {all.length === 0 && edit && (
        <section className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="text-sm text-neutral-700">ابدأ بالبنود الأساسية لأي منشأة (السجل التجاري، رخصة البلدية، الدفاع المدني، الغرفة، شهادات الزكاة والتأمينات والسعودة، مقيم، قوى، النطاق…) ثم أكمل تواريخها.</p>
          <ActionForm action={addBasics} submitLabel="إضافة البنود الأساسية" resetOnSuccess={false}><span /></ActionForm>
        </section>
      )}

      <div className="flex flex-wrap gap-2 text-sm">
        <Link href={q("type")} prefetch={false} className={`rounded-full px-3 py-1 ${!sp.type ? "bg-navy-900 text-white" : "bg-white ring-1 ring-neutral-200"}`}>كل الأنواع</Link>
        {Object.entries(ORG_TYPE_LABELS).map(([k, l]) => <Link key={k} href={q("type", k)} prefetch={false} className={`rounded-full px-3 py-1 ${sp.type === k ? "bg-navy-900 text-white" : "bg-white ring-1 ring-neutral-200"}`}>{l}</Link>)}
        <span className="mx-1 border-s border-neutral-300" />
        {STATES.map((s) => <Link key={s} href={q("state", sp.state === s ? undefined : s)} prefetch={false} className={`rounded-full px-3 py-1 ${sp.state === s ? "bg-navy-900 text-white" : "bg-white ring-1 ring-neutral-200"}`}>{ORG_STATE_LABELS[s]}</Link>)}
      </div>

      <section className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>البند</th><th>النوع</th><th>الانتهاء</th><th>الدورة والتكلفة</th><th>المسؤول</th></tr></thead>
          <tbody>
            {shown.map((r) => {
              const seats = seatsState(r.seats, r.seatsUsed);
              return (
                <tr key={r.id} className={r.st === "cancelled" ? "opacity-50" : ""}>
                  <td>
                    <Link href={`/admin-affairs/licenses/${r.id}`} prefetch={false} className="link font-semibold">{r.title}</Link>
                    <span className="block text-xs text-neutral-500"><span dir="ltr">{orgItemNumber(r.number)}</span>{r.provider ? ` · ${r.provider}` : ""}{r.autoRenew ? " · تجديد تلقائي" : ""}</span>
                    {seats === "over" && <span className="mt-1 inline-block rounded-full bg-rose-50 px-2 py-0.5 text-[11px] text-rose-700">مستخدمون أكثر من المشترك به</span>}
                    {seats === "idle" && <span className="mt-1 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800">مقاعد غير مستخدمة: {r.seats! - r.seatsUsed!}</span>}
                  </td>
                  <td className="text-sm">{ORG_TYPE_LABELS[r.type]}</td>
                  <td className="text-sm">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] ${ORG_STATE_STYLES[r.st]}`}>{ORG_STATE_LABELS[r.st]}{r.st === "soon" && r.expiryDate ? ` · ${orgDaysTo(r.expiryDate, today)} يوماً` : ""}</span>
                    {r.expiryDate && <span className="block text-xs text-neutral-500">{formatDate(r.expiryDate)}</span>}
                  </td>
                  <td className="text-sm">{cycleLabel(r.everyMonths)}{r.costN !== null && <span className="block tabular-nums text-xs text-neutral-600">{formatSAR(r.costN)}</span>}</td>
                  <td className="text-sm">{r.owner?.name ?? <span className="text-neutral-400">—</span>}</td>
                </tr>
              );
            })}
            {shown.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-neutral-500">لا توجد بنود{sp.type || sp.state ? " بهذه التصفية" : " بعد"}.</td></tr>}
          </tbody>
        </table>
      </section>

      {byType.size > 0 && (
        <section className="card p-5">
          <h2 className="mb-3 text-base font-bold">التكلفة السنوية حسب النوع</h2>
          <ul className="divide-y divide-neutral-100 text-sm">
            {[...byType.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([t, v]) => (
              <li key={t} className="flex justify-between py-2"><span>{ORG_TYPE_LABELS[t]}</span><span className="tabular-nums font-semibold">{formatSAR(v)}</span></li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-neutral-500">للبنود الدورية التي لها تكلفة فقط.</p>
        </section>
      )}
    </div>
  );
}
