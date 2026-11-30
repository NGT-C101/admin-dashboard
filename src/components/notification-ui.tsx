import { CalendarDays, Megaphone, ClipboardList, Clock, FileBadge, Mail, Package, ShoppingCart, Users } from "lucide-react";

// أيقونة ولون لكل نوع إشعار (تُستخدم في الجرس وصفحة الإشعارات)
const KINDS: Record<string, { icon: typeof Mail; cls: string }> = {
  TRANSACTION: { icon: ClipboardList, cls: "bg-sky-50 text-sky-700" },
  LETTER: { icon: Mail, cls: "bg-violet-50 text-violet-700" },
  PURCHASE: { icon: ShoppingCart, cls: "bg-amber-50 text-amber-700" },
  CUSTODY: { icon: Package, cls: "bg-emerald-50 text-emerald-700" },
  LEAVE: { icon: CalendarDays, cls: "bg-rose-50 text-rose-700" },
  ATTENDANCE: { icon: Clock, cls: "bg-indigo-50 text-indigo-700" },
  HR: { icon: FileBadge, cls: "bg-teal-50 text-teal-700" },
  CLIENT: { icon: Users, cls: "bg-cyan-50 text-cyan-700" },
  ANNOUNCEMENT: { icon: Megaphone, cls: "bg-gold-100 text-gold-700" },
};

export function KindIcon({ kind }: { kind: string }) {
  const k = KINDS[kind] ?? KINDS.TRANSACTION;
  const Icon = k.icon;
  return (
    <span className={`size-9 shrink-0 rounded-xl flex items-center justify-center ${k.cls}`} aria-hidden="true">
      <Icon size={17} />
    </span>
  );
}

// العدد مع تمييزه بالعربية: دقيقة / دقيقتين / 3 دقائق / 11 دقيقة
function count(n: number, [one, two, few, many]: [string, string, string, string]) {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}

export function timeAgo(iso: string, now = Date.now()) {
  const d = new Date(iso);
  const min = Math.floor((now - d.getTime()) / 60_000);
  if (min < 1) return "الآن";
  if (min < 60) return `منذ ${count(min, ["دقيقة", "دقيقتين", "دقائق", "دقيقة"])}`;
  const h = Math.floor(min / 60);
  if (h < 24) return `منذ ${count(h, ["ساعة", "ساعتين", "ساعات", "ساعة"])}`;
  const days = Math.floor(h / 24);
  if (days < 7) return `منذ ${count(days, ["يوم", "يومين", "أيام", "يوماً"])}`;
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { timeZone: "Asia/Riyadh", day: "numeric", month: "long", year: "numeric" }).format(d);
}
