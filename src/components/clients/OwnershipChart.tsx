// هيكل الملكية: الشركة الأم ← الشركاء بنسبهم وقيمة حصصهم ← الشركة السعودية
import { Building2, Globe2, User } from "lucide-react";
import { CURRENCIES } from "@/lib/clients";
import { formatDate } from "@/lib/format";

type Owner = { id: string; name: string; kind: "PERSON" | "COMPANY"; country: string | null; share: number; isParent: boolean; capital: number | null; currency: string };
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

function Donut({ pct }: { pct: number }) {
  const r = 22, c = 2 * Math.PI * r;
  return (
    <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true" className="shrink-0 -rotate-90">
      <circle cx="28" cy="28" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="7" />
      <circle cx="28" cy="28" r={r} fill="none" className="fx-ring" stroke="url(#gold)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(Math.min(100, pct) / 100) * c} ${c}`} />
      <defs><linearGradient id="gold" x1="0" x2="1"><stop offset="0" stopColor="#e7cf95" /><stop offset="1" stopColor="#c9a45c" /></linearGradient></defs>
    </svg>
  );
}

export default function OwnershipChart({ company, owners }: {
  company: { name: string; legalForm: string | null; crNumber: string | null; capital: number | null; foundedAt: Date | null };
  owners: Owner[];
}) {
  const parent = owners.find((o) => o.isParent);
  const partners = owners.filter((o) => !o.isParent);
  const total = owners.reduce((s, o) => s + o.share, 0);
  const line = "mx-auto h-6 w-px bg-gradient-to-b from-[var(--id-gold)] to-[var(--id-gold)]/40";
  return (
    <div className="space-y-0">
      {parent && (
        <>
          <div className="mx-auto max-w-xl rounded-2xl border border-[var(--id-gold)]/60 bg-gradient-to-b from-[#1d2b3c] to-[#132232] p-4 text-center shadow-[0_0_24px_rgba(201,164,92,0.12)]">
            <div className="flex items-center justify-center gap-2 text-[var(--id-gold-hi)]"><Globe2 size={18} aria-hidden="true" /><b>الشركة الأم</b></div>
            <div className="mt-1 text-lg font-bold text-white">{parent.name}</div>
            <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-[#c8d3dc]">
              <span>نسبة الملكية: <b className="text-white">{parent.share}%</b></span>
              {parent.capital != null && <span>رأس المال: <b className="nx-num text-white">{fmt(parent.capital)}</b> {CURRENCIES[parent.currency] ?? parent.currency}</span>}
              {parent.country && <span>دولة التأسيس: <b className="text-white">{parent.country}</b></span>}
            </div>
          </div>
          {partners.length > 0 && <div className={line} />}
        </>
      )}
      {partners.length > 0 && (
        <div className="relative">
          {partners.length > 1 && <div className="absolute inset-x-[12%] top-0 h-px bg-[var(--id-gold)]/60" />}
          <div className="grid gap-3 pt-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
            {partners.map((o, i) => (
              <div key={o.id} className="rounded-2xl border border-[var(--id-gold)]/40 bg-[#132232] p-3.5">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full border border-[var(--id-gold)]/60 bg-[#1d2b3c] text-[var(--id-gold-hi)]">{o.kind === "COMPANY" ? <Building2 size={18} /> : <User size={18} />}</span>
                  <div className="min-w-0">
                    <div className="text-xs text-[#c9b48a]">الشريك {["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"][i] ?? i + 1}</div>
                    <div className="truncate font-semibold text-white">{o.name}</div>
                    {o.country && <div className="text-[11px] text-[#9fb0bd]">{o.country}</div>}
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <div><div className="text-[11px] text-[#9fb0bd]">نسبة الملكية</div><div className="nx-num text-2xl font-bold text-[var(--id-gold-hi)]">{o.share}%</div></div>
                  <Donut pct={o.share} />
                  <div className="text-left"><div className="text-[11px] text-[#9fb0bd]">قيمة الحصة</div><div className="nx-num font-semibold text-white">{company.capital != null ? fmt((company.capital * o.share) / 100) : "—"}</div><div className="text-[10px] text-[#9fb0bd]">ريال سعودي</div></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {(parent || partners.length > 0) && <div className={line} />}
      <div className="mx-auto max-w-2xl rounded-2xl border border-emerald-400/50 bg-gradient-to-b from-[#123528] to-[#0e2a20] p-4 text-center">
        <div className="text-[#9fe0bf]">الشركة السعودية</div>
        <div className="text-lg font-bold text-white">{company.name}</div>
        {company.legalForm && <div className="text-xs text-[#b9d9c9]">({company.legalForm})</div>}
        <div className="mt-2 grid grid-cols-3 gap-2 border-t border-white/10 pt-2 text-xs text-[#b9d9c9]">
          <div>رقم السجل التجاري<div dir="ltr" className="nx-num font-semibold text-white">{company.crNumber ?? "—"}</div></div>
          <div>رأس المال<div className="nx-num font-semibold text-white">{company.capital != null ? `${fmt(company.capital)} ريال` : "—"}</div></div>
          <div>تاريخ التأسيس<div className="font-semibold text-white">{company.foundedAt ? formatDate(company.foundedAt) : "—"}</div></div>
        </div>
      </div>
      {owners.length > 0 && Math.abs(total - 100) > 0.01 && (
        <p className="mt-3 rounded-lg bg-amber-500/15 p-2 text-center text-xs text-amber-200">مجموع نسب الملكية المسجّلة {Math.round(total * 100) / 100}% — يجب أن يكون 100%.</p>
      )}
    </div>
  );
}
