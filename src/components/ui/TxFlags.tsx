// شارات المعاملة الموحدة: السرية (سوداء) والتأخير (حمراء) — قرارات استبيان الألوان
import { Lock } from "lucide-react";
import { DAY_MS } from "@/lib/time";

export function ConfidentialBadge() {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#1f1a17] px-2 py-0.5 text-[11px] font-semibold text-white align-middle">
      <Lock size={11} aria-hidden="true" /> سرية
    </span>
  );
}

const daysLate = (due: Date) => Math.max(1, Math.floor((Date.now() - due.getTime()) / DAY_MS));
const daysText = (n: number) => (n === 1 ? "يوماً واحداً" : n === 2 ? "يومين" : n <= 10 ? `${n} أيام` : `${n} يوماً`);

export function OverdueBadge({ due }: { due: Date }) {
  return (
    <span className="inline-flex whitespace-nowrap rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white align-middle">
      متأخرة {daysText(daysLate(due))}
    </span>
  );
}
