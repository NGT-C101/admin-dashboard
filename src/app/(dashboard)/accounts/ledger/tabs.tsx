import Link from "next/link";

// تبويبات «القيود والقوائم المالية»
const TABS = [
  { href: "/accounts/ledger", label: "ميزان المراجعة" },
  { href: "/accounts/ledger/balance-sheet", label: "المركز المالي وقائمة الدخل" },
  { href: "/accounts/ledger/journal", label: "دفتر اليومية" },
  { href: "/accounts/ledger/accounts", label: "شجرة الحسابات" },
];
export default function LedgerTabs({ active, query = "" }: { active: string; query?: string }) {
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      {TABS.map((t) => <Link key={t.href} href={t.href + query} className={t.href === active ? "btn-primary !py-1.5" : "btn-secondary !py-1.5"}>{t.label}</Link>)}
    </div>
  );
}

export const cls = (c: number) => (c < 0 ? "text-rose-700" : "");
/** مبلغ بالهللات بصيغة 1,234.50 (السالب بين قوسين) */
export function amt(c: number, blankZero = true) {
  if (blankZero && c === 0) return "";
  const s = (Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return c < 0 ? `(${s})` : s;
}
