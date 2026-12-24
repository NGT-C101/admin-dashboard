// تبويبات صفحة المعاملة (روابط بالخادم، تمرير أفقي على الجوال)
import Link from "next/link";
import { ClipboardCheck, FileText, FolderOpen, History, LayoutDashboard, Route } from "lucide-react";

export type TxTabKey = "overview" | "path" | "quality" | "docs" | "log" | "gov";
const ICONS = { overview: LayoutDashboard, path: Route, quality: ClipboardCheck, docs: FolderOpen, log: History, gov: FileText } as const;

export default function TxTabs({ base, current, tabs }: { base: string; current: TxTabKey; tabs: { key: TxTabKey; label: string; count?: number; alert?: boolean }[] }) {
  return (
    <nav className="nx flex gap-1 overflow-x-auto rounded-2xl border border-[var(--id-gold)]/20 tx-tabs bg-[var(--id-navy-850)] p-1.5" aria-label="أقسام المعاملة">
      {tabs.map((t) => {
        const Icon = ICONS[t.key];
        const on = t.key === current;
        return (
          <Link key={t.key} href={t.key === "overview" ? base : `${base}?tab=${t.key}`} scroll={false} aria-current={on ? "page" : undefined}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm transition ${on ? "bg-[image:var(--id-gold-grad)] font-bold text-[var(--id-gold-on)] shadow-[0_4px_14px_rgba(var(--id-gold-deep-rgb),0.3)]" : "text-[var(--id-text-2)] hover:bg-white/5 hover:text-white"}`}>
            <Icon size={16} aria-hidden="true" />{t.label}
            {t.count !== undefined && t.count > 0 && <span className={`nx-num rounded-full px-1.5 text-[11px] ${t.alert ? "bg-[#e76624] text-white" : "bg-white/10"}`}>{t.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
