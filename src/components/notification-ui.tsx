import { MODULE_COLORS, type ModuleKey } from "@/lib/module-colors";
import { CalendarDays, HeartHandshake, Megaphone, ClipboardList, Clock, FileBadge, Mail, Package, ShoppingCart, Users, Wallet } from "lucide-react";

// أيقونة كل نوع إشعار بلون قسمه
const KINDS: Record<string, { icon: typeof Mail; mod: ModuleKey }> = {
  TRANSACTION: { icon: ClipboardList, mod: "requests" },
  LETTER: { icon: Mail, mod: "letters" },
  PURCHASE: { icon: ShoppingCart, mod: "procurement" },
  CUSTODY: { icon: Package, mod: "assets" },
  LEAVE: { icon: CalendarDays, mod: "leaves" },
  ATTENDANCE: { icon: Clock, mod: "attendance" },
  HR: { icon: FileBadge, mod: "employees" },
  CLIENT: { icon: Users, mod: "clients" },
  ANNOUNCEMENT: { icon: Megaphone, mod: "announcements" },
  PR: { icon: HeartHandshake, mod: "pr" },
  ACCOUNTS: { icon: Wallet, mod: "accounts" },
};

export function KindIcon({ kind }: { kind: string }) {
  const k = KINDS[kind] ?? KINDS.TRANSACTION;
  const Icon = k.icon;
  const c = MODULE_COLORS[k.mod];
  return (
    <span className="size-9 shrink-0 rounded-xl flex items-center justify-center" style={{ background: c.soft, color: c.text }} aria-hidden="true">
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
