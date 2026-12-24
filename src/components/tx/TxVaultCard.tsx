// بيانات الدخول داخل المعاملة: بطاقات منصة جهة المعاملة (والمنصات المرتبطة بها + نفاذ) للشركة وللعميل نفسه
// إدارة العملاء فقط — القيم لا تظهر إلا بزر «إظهار» ويُسجَّل كل إظهار
import Link from "next/link";
import { ExternalLink, KeyRound } from "lucide-react";
import GovLogo from "@/components/clients/GovLogo";
import RevealSecret from "@/components/clients/RevealSecret";
import { db } from "@/lib/db";
import type { GovKey } from "@/lib/gov-logos";
import { lookOf } from "@/lib/vault";

// منصات تُستخدم عادة مع معاملات الجهة نفسها
const RELATED: Partial<Record<GovKey, GovKey[]>> = {
  hrsd: ["hrsd", "qiwa", "mudad", "gosi"], qiwa: ["qiwa", "hrsd", "mudad"], mudad: ["mudad", "qiwa"], gosi: ["gosi", "qiwa"],
  moc: ["moc", "sbc"], sbc: ["sbc", "moc"], misa: ["misa", "sbc"], mim: ["mim"], balady: ["balady", "civil"], civil: ["civil", "balady"],
  zatca: ["zatca"], spl: ["spl"], muqeem: ["muqeem", "absher"], absher: ["absher", "muqeem"], chamber: ["chamber"],
};

export default async function TxVaultCard({ clientId, companyId, gov }: { clientId: string; companyId: string; gov: GovKey | null }) {
  const want = new Set<GovKey>([...(gov ? RELATED[gov] ?? [gov] : []), "nafath"]);
  const all = await db.clientCredential.findMany({
    where: { clientId, OR: [{ companyId }, { companyId: null }] },
    select: { id: true, platform: true, label: true, hint: true, companyId: true, usernameEnc: true, secretEnc: true, phoneEnc: true },
  });
  const rank = (c: (typeof all)[number]) => {
    const g = lookOf(c.platform, c.label).gov;
    return (g === gov ? 0 : g === "nafath" ? 2 : 1) * 2 + (c.companyId ? 0 : 1);
  };
  const cards = all.filter((c) => { const g = lookOf(c.platform, c.label).gov; return !!g && want.has(g); }).sort((a, b) => rank(a) - rank(b)).slice(0, 4);

  return (
    <section className="nx-card space-y-3 border-[var(--id-gold)]/25 bg-[var(--id-navy-900)] text-[#c8d3dc]" aria-labelledby="tx-vault-h">
      <h2 id="tx-vault-h" className="flex items-center gap-2 font-display text-base font-bold text-[#f6e2b0]"><KeyRound size={18} className="text-[var(--id-gold-hi)]" aria-hidden="true" /> بيانات الدخول</h2>
      {cards.length ? (
        <ul className="space-y-3">
          {cards.map((c) => {
            const pf = lookOf(c.platform, c.label);
            const name = c.platform === "OTHER" ? c.label ?? pf.name : pf.name;
            return (
              <li key={c.id} className="space-y-1.5 rounded-xl border border-white/10 p-2.5">
                <div className="flex items-center gap-2">
                  <GovLogo gov={pf.gov} size={34} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-white">{name}</p>
                    <p className="truncate text-[11px] text-[#9fb0bd]">{c.companyId ? "الشركة" : "العميل نفسه"}{c.hint ? ` · ${c.hint}` : ""}</p>
                  </div>
                  {pf.url && <a href={pf.url} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--id-gold)]/40 px-2 py-1 text-[11px] text-[var(--id-gold-hi)] hover:bg-[var(--id-gold)]/10" aria-label={`فتح منصة ${name} في تبويب جديد`}><ExternalLink size={12} aria-hidden="true" /> فتح</a>}
                </div>
                {c.usernameEnc && <RevealSecret id={c.id} field="username" label="اسم المستخدم" />}
                {c.secretEnc && <RevealSecret id={c.id} field="secret" label="كلمة المرور" />}
                {c.phoneEnc && <RevealSecret id={c.id} field="phone" label="الجوال المرتبط" />}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-xs text-[#9fb0bd]">لا توجد بطاقة محفوظة لمنصة هذه الجهة.</p>
      )}
      <p className="flex flex-wrap gap-x-3 text-xs">
        <Link href={`/clients/companies/${companyId}?tab=vault`} className="text-[var(--id-gold-hi)] underline-offset-2 hover:underline">بطاقات الشركة</Link>
        <Link href={`/clients/directory/${clientId}?tab=vault`} className="text-[var(--id-gold-hi)] underline-offset-2 hover:underline">كل بطاقات العميل</Link>
      </p>
      <p className="text-[10px] text-[#7d8f9c]">تختفي القيمة بعد 30 ثانية، ويُسجَّل كل إظهار.</p>
    </section>
  );
}
