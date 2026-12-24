"use client";

// قائمة فلترة تنتقل مباشرة عند التغيير (نموذج GET يحافظ على بقية المعايير)
export default function GetSelect({ name, value, options, keep, label, className }: {
  name: string; value: string; options: [string, string][]; keep: Record<string, string | undefined>; label: string; className?: string;
}) {
  return (
    <form method="get" className={className}>
      {Object.entries(keep).filter(([, v]) => v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <select name={name} defaultValue={value} aria-label={label} onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="w-full rounded-xl border border-[var(--id-gold)]/40 bg-[#0d1b2a]/80 px-3 py-2 text-sm text-[#eef2f1] outline-none focus:border-[var(--id-gold-hi)]">
        {options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <noscript><button className="mt-1 text-xs underline">عرض</button></noscript>
    </form>
  );
}
