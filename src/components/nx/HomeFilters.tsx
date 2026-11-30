"use client";

// فلاتر «مركز المتابعة»: الفترة والإدارة والجهة (تُحفظ في الرابط)
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Building2, CalendarRange, ChevronDown, Users } from "lucide-react";

type Opt = { value: string; label: string };

export default function HomeFilters({ periods, departments, entities }: { periods: Opt[]; departments: Opt[]; entities: Opt[] }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp.toString());
    if (v) n.set(k, v); else n.delete(k);
    router.replace(`${path}${n.size ? `?${n}` : ""}`, { scroll: false });
  };
  // لكل فلتر لون من ألوان التصميم: ذهبي للفترة، بترولي للإدارة، مرجاني للجهة
  const sel = (k: string, label: string, Icon: typeof Users, opts: Opt[], all?: string, color = "var(--nx-gold)") => (
    <label className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] text-[var(--nx-fg)] shadow-sm transition-colors"
      style={{ borderColor: `color-mix(in srgb, ${color} 55%, transparent)`, background: `linear-gradient(135deg, color-mix(in srgb, ${color} 26%, var(--nx-card)), color-mix(in srgb, ${color} 8%, var(--nx-card)))` }}>
      <span className="grid size-6 place-items-center rounded-full" style={{ background: color, color: "#fff" }} aria-hidden="true"><Icon size={13} /></span>
      <span className="font-display font-bold" style={{ color }}>{label}:</span>
      <span className="relative inline-flex items-center">
        <select value={sp.get(k) ?? ""} onChange={(e) => set(k, e.target.value)} className="max-w-44 cursor-pointer appearance-none bg-transparent pl-5 font-bold outline-none [&>option]:bg-white [&>option]:text-black" aria-label={label}>
          {all !== undefined && <option value="">{all}</option>}
          {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronDown size={14} className="pointer-events-none absolute left-0" style={{ color }} aria-hidden="true" />
      </span>
    </label>
  );
  return (
    <div className="flex flex-wrap gap-2">
      {sel("p", "الفترة", CalendarRange, periods)}
      {departments.length > 0 && sel("d", "الإدارة", Users, departments, "الكل", "var(--nx-teal-3)")}
      {entities.length > 0 && sel("g", "الجهة", Building2, entities, "كل الجهات", "var(--nx-coral)")}
    </div>
  );
}
