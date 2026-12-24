// تبويبات ملف العميل بالأيقونات (هوية قسم العملاء): الأساسية ظاهرة، والباقي تحت «المزيد»
import Link from "next/link";
import TabScroll from "./v2/TabScroll";
import {
  Archive, ArrowLeftRight, BadgeCheck, Building2, ChevronDown, FileText, FolderOpen, HeartPulse, Home, IdCard, Layers,
  Lightbulb, MessageSquareText, MoreHorizontal, Route, BriefcaseBusiness, Wallet, ShieldCheck, Users, GitBranch, FileSignature, Globe,
} from "lucide-react";

const ICONS = {
  home: Home, basic: FileText, identity: IdCard, health: HeartPulse, licenses: BadgeCheck, journey: Route, archive: Archive, finance: Wallet,
  advisor: Lightbulb, vault: Layers, documents: FolderOpen, transactions: ArrowLeftRight, projects: BriefcaseBusiness, notes: MessageSquareText, companies: Building2,
  compliance: ShieldCheck, workers: Users, branches: GitBranch, contracts: FileSignature, portal: Globe,
} as const;
export type ClientTab = { key: string; label: string; count?: number; icon?: keyof typeof ICONS };

export default function ClientTabs({ base, current, main, more, home = "overview", label = "أقسام ملف العميل" }: { base: string; current: string; main: ClientTab[]; more: ClientTab[]; home?: string; label?: string }) {
  const href = (k: string) => (k === home ? base : `${base}?tab=${k}`);
  const inMore = more.find((t) => t.key === current);
  return (
    <div className="relative">
      <TabScroll current={current} />
      <nav className="cl-tabs" aria-label={label}>
        {main.map((t) => {
          const Icon = t.icon ? ICONS[t.icon] : null;
          const on = t.key === current;
          return (
            <Link key={t.key} href={href(t.key)} scroll={false} aria-current={on ? "page" : undefined} className={`cl-tab ${on ? "is-on" : ""}`}>
              {Icon && <Icon size={19} strokeWidth={1.8} aria-hidden="true" />}{t.label}
              {t.count !== undefined && <span className="cl-count nx-num">{t.count}</span>}
            </Link>
          );
        })}
        {more.length > 0 && (
          <details className="group static">
            <summary className={`cl-tab cursor-pointer list-none ${inMore ? "is-on" : ""}`}>
              <MoreHorizontal size={19} aria-hidden="true" />{inMore ? inMore.label : "المزيد"}<ChevronDown size={14} className="transition group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="absolute end-0 z-30 mt-1 w-60 rounded-xl border border-[var(--id-gold)]/25 bg-[#101d38] p-1 shadow-2xl">
              {more.map((t) => {
                const Icon = t.icon ? ICONS[t.icon] : null;
                return (
                  <Link key={t.key} href={href(t.key)} scroll={false} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${t.key === current ? "bg-white/10 text-[var(--id-gold-hi)]" : "text-[#dbe4ea] hover:bg-white/5"}`}>
                    {Icon && <Icon size={16} aria-hidden="true" />}<span className="flex-1">{t.label}</span>
                    {t.count !== undefined && <span className="rounded-full bg-white/10 px-1.5 text-[11px] tabular-nums">{t.count}</span>}
                  </Link>
                );
              })}
            </div>
          </details>
        )}
      </nav>
    </div>
  );
}
