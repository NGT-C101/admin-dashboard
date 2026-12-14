// تبويبات ملف العميل بالأيقونات: الأساسية ظاهرة، والباقي تحت «المزيد»
import Link from "next/link";
import { Archive, BadgeCheck, ChevronDown, Fingerprint, HeartPulse, Home, IdCard, Lightbulb, MoreHorizontal, Route, Wallet } from "lucide-react";

export type ClientTab = { key: string; label: string; count?: number; icon?: "home" | "basic" | "identity" | "health" | "licenses" | "journey" | "archive" | "finance" | "advisor" };
const ICONS = { home: Home, basic: IdCard, identity: Fingerprint, health: HeartPulse, licenses: BadgeCheck, journey: Route, archive: Archive, finance: Wallet, advisor: Lightbulb } as const;

export default function ClientTabs({ base, current, main, more }: { base: string; current: string; main: ClientTab[]; more: ClientTab[] }) {
  const href = (k: string) => (k === main[0].key ? base : `${base}?tab=${k}`);
  const inMore = more.find((t) => t.key === current);
  return (
    <nav className="relative flex flex-wrap items-center gap-1 rounded-2xl border border-[#c9a45c]/20 bg-[#0f1f30] p-1.5" aria-label="أقسام ملف العميل">
      {main.map((t) => {
        const Icon = t.icon ? ICONS[t.icon] : null;
        const on = t.key === current;
        return (
          <Link key={t.key} href={href(t.key)} scroll={false} aria-current={on ? "page" : undefined}
            className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm transition ${on ? "bg-gradient-to-b from-[#3a3020] to-[#2a2316] font-semibold text-[#f3dfa6] shadow-[inset_0_-2px_0_#c9a45c]" : "text-[#c8d3dc] hover:bg-white/5 hover:text-white"}`}>
            {Icon && <Icon size={16} aria-hidden="true" />}{t.label}
            {t.count !== undefined && <span className="rounded-full bg-white/10 px-1.5 text-[11px] tabular-nums">{t.count}</span>}
          </Link>
        );
      })}
      <details className="group relative">
        <summary className={`flex cursor-pointer list-none items-center gap-1.5 rounded-xl px-3 py-2 text-sm ${inMore ? "bg-gradient-to-b from-[#3a3020] to-[#2a2316] font-semibold text-[#f3dfa6] shadow-[inset_0_-2px_0_#c9a45c]" : "text-[#c8d3dc] hover:bg-white/5"}`}>
          <MoreHorizontal size={16} aria-hidden="true" />{inMore ? inMore.label : "المزيد"}<ChevronDown size={14} className="transition group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="absolute start-0 z-30 mt-1 w-56 rounded-xl border border-[#c9a45c]/25 bg-[#13263a] p-1 shadow-2xl">
          {more.map((t) => (
            <Link key={t.key} href={href(t.key)} scroll={false} className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm ${t.key === current ? "bg-white/10 text-[#f3dfa6]" : "text-[#dbe4ea] hover:bg-white/5"}`}>
              {t.label}{t.count !== undefined && <span className="rounded-full bg-white/10 px-1.5 text-[11px] tabular-nums">{t.count}</span>}
            </Link>
          ))}
        </div>
      </details>
    </nav>
  );
}
