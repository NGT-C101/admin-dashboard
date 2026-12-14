// اختيار الشركة داخل تبويبات ملف العميل (يظهر فقط إن كان للعميل أكثر من شركة)
import Link from "next/link";
import { Building2 } from "lucide-react";

export default function CompanyPicker({ base, tab, companies, current }: { base: string; tab: string; companies: { id: string; name: string }[]; current: string }) {
  if (companies.length < 2) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="الشركة">
      <Building2 size={16} className="text-[#c9a45c]" aria-hidden="true" />
      {companies.map((c) => (
        <Link key={c.id} href={`${base}?tab=${tab}&co=${c.id}`} scroll={false} role="tab" aria-selected={c.id === current}
          className={`rounded-full border px-3 py-1 text-xs ${c.id === current ? "border-[#c9a45c] bg-[#c9a45c]/15 font-semibold text-[#f3dfa6]" : "border-white/15 text-[#c8d3dc] hover:bg-white/5"}`}>{c.name}</Link>
      ))}
    </div>
  );
}
