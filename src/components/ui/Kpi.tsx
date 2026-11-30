// بطاقة مؤشر كحلية موحّدة (نفس نمط المعاملات والحضور)
export default function Kpi({ label, value, tone = "text-white", hint, icon: Icon }: {
  label: string; value: React.ReactNode; tone?: string; hint?: string; icon?: React.ComponentType<{ size?: number; className?: string }>;
}) {
  return (
    <div className="card-dark p-4 flex items-center gap-3">
      {Icon && <span className="size-11 shrink-0 rounded-xl bg-white/10 flex items-center justify-center text-gold-300" aria-hidden="true"><Icon size={20} /></span>}
      <div className="min-w-0">
        <div className={`stat-value truncate text-xl sm:text-2xl ${tone}`}>{value}</div>
        <div className="font-display text-[13px] font-bold leading-snug text-white/90 sm:text-sm">{label}</div>
        {hint && <div className="text-[11px] text-navy-300 mt-0.5">{hint}</div>}
      </div>
    </div>
  );
}
