import Link from "next/link";
import { Cake, PartyPopper, Sparkles } from "lucide-react";
import EmployeeAvatar, { photoUrl } from "@/components/EmployeeAvatar";
import { formatDate } from "@/lib/format";
import type { Occasion } from "@/lib/occasions";

const META = {
  birthday: { icon: Cake, label: "عيد ميلاد", cls: "text-pink-300" },
  anniversary: { icon: PartyPopper, label: "ذكرى التعيين", cls: "text-gold-300" },
  new: { icon: Sparkles, label: "موظف جديد", cls: "text-emerald-300" },
} as const;

const when = (o: Occasion) =>
  o.kind === "new" ? (o.days === 0 ? "التحق اليوم" : `منذ ${-o.days} يوم`) : o.days === 0 ? "اليوم" : o.days === 1 ? "غداً" : `بعد ${o.days} يوم · ${formatDate(o.date)}`;

// شريط مناسبات الموظفين (خلال 30 يوماً)
export default function OccasionsStrip({ items, linkTo = "profile" }: { items: Occasion[]; linkTo?: "profile" | "none" }) {
  if (items.length === 0) return null;
  return (
    <section className="card-dark p-4 space-y-3" aria-label="مناسبات الموظفين">
      <h2 className="font-semibold text-white">مناسبات الفريق <span className="text-xs font-normal text-navy-200">خلال 30 يوماً</span></h2>
      <ul className="flex gap-3 overflow-x-auto pb-1">
        {items.slice(0, 12).map((o, i) => {
          const m = META[o.kind];
          const Icon = m.icon;
          const body = (
            <>
              <EmployeeAvatar name={o.employee.fullName} photo={photoUrl(o.employee)} />
              <div className="min-w-0">
                <div className={`flex items-center gap-1 text-[11px] ${m.cls}`}><Icon size={12} /> {m.label}{o.years ? ` (${o.years} ${o.years <= 10 && o.years > 2 ? "سنوات" : "سنة"})` : ""}</div>
                <div className="truncate text-sm font-semibold text-white">{o.employee.fullName}</div>
                <div className={`text-[11px] ${o.days === 0 ? "font-bold text-gold-300" : "text-navy-200"}`}>{when(o)}</div>
              </div>
            </>
          );
          return (
            <li key={i} className="shrink-0">
              {linkTo === "profile"
                ? <Link href={`/employees/profiles/${o.employee.id}`} className="flex w-60 items-center gap-3 rounded-xl bg-white/5 p-3 hover:bg-white/10">{body}</Link>
                : <div className="flex w-60 items-center gap-3 rounded-xl bg-white/5 p-3">{body}</div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
