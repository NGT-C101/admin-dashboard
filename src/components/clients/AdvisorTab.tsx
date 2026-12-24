// تبويب «المستشار الذكي»: توصيات مرتبة بالأولوية من قواعد ثابتة، و«اطلب رأي فوزي» بنسب وأيام فقط
import Link from "next/link";
import { AlertTriangle, ArrowLeft, CheckCircle2, Info, Lightbulb } from "lucide-react";
import FawziAskCard from "@/components/FawziAskCard";
import { advisorOpinion } from "@/app/(dashboard)/clients/fawzi-client-actions";
import { type CurrentUser } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { clientAdvisor } from "@/lib/client-advisor";

const LEVEL = {
  high: { label: "عاجل", icon: AlertTriangle, box: "border-rose-400/40 bg-rose-500/10", chip: "text-rose-300" },
  medium: { label: "مهم", icon: Info, box: "border-amber-400/40 bg-amber-500/10", chip: "text-amber-200" },
  low: { label: "اقتراح", icon: Lightbulb, box: "border-white/10 bg-white/[0.03]", chip: "text-[#b8c4ce]" },
} as const;

export default async function AdvisorTab({ clientId, user }: { clientId: string; user: CurrentUser }) {
  const a = await clientAdvisor(clientId, user);
  const counts = { high: a.recs.filter((r) => r.level === "high").length, medium: a.recs.filter((r) => r.level === "medium").length, low: a.recs.filter((r) => r.level === "low").length };

  return (
    <div className="nx space-y-4">
      <section className="nx-card space-y-4 border-[var(--id-gold)]/25 bg-[#0f1c2b]">
        <div className="flex flex-wrap items-center gap-3">
          <Lightbulb size={22} className="text-[var(--id-gold-hi)]" aria-hidden="true" />
          <div>
            <h2 className="nx-h">المستشار الذكي</h2>
            <p className="text-xs text-[#9fb0bd]">ما يحتاجه هذا العميل الآن، من الامتثال والمالية ورحلة المستثمر والتواصل</p>
          </div>
          <div className="ms-auto flex flex-wrap gap-2 text-sm">
            {(Object.keys(counts) as (keyof typeof counts)[]).map((k) => counts[k] > 0 && (
              <span key={k} className={`rounded-xl border px-3 py-1.5 ${LEVEL[k].box} ${LEVEL[k].chip}`}><b className="nx-num">{counts[k]}</b> {LEVEL[k].label}</span>
            ))}
          </div>
        </div>
        {a.recs.length ? (
          <ol className="space-y-2">
            {a.recs.map((r, i) => {
              const L = LEVEL[r.level];
              return (
                <li key={i} className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${L.box}`}>
                  <L.icon size={18} className={`shrink-0 ${L.chip}`} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white"><span className={`me-1.5 text-[11px] ${L.chip}`}>{L.label}</span>{r.title}</div>
                    <p className="text-xs text-[#c8d3dc]">{r.detail}</p>
                  </div>
                  {r.href && <Link href={r.href} className="inline-flex items-center gap-1 rounded-lg border border-[var(--id-gold)]/50 px-2.5 py-1 text-xs text-[var(--id-gold-hi)] hover:bg-[var(--id-gold)]/10">{r.action}<ArrowLeft size={13} aria-hidden="true" /></Link>}
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500/10 p-5 text-sm text-emerald-300"><CheckCircle2 size={18} /> لا توجد توصيات الآن — ملف العميل في وضع جيد.</p>
        )}
        <p className="text-[11px] text-[#7d8f9c]">التوصيات محسوبة بقواعد ثابتة من بيانات المنصة، بلا ذكاء اصطناعي.</p>
      </section>

      {aiEnabled() && (
        <FawziAskCard
          title="رأي المستشار"
          label="اطلب رأي فوزي"
          busyText="يقرأ فوزي مؤشرات العميل…"
          hint="يُرسل لفوزي نسب وأيام وأعداد فقط، بلا مبالغ ولا أسماء العميل أو شركاته."
          run={advisorOpinion.bind(null, clientId)}
        />
      )}
    </div>
  );
}
