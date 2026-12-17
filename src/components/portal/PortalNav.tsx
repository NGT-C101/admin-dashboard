"use client";

// تبويبات بوابة العميل (تمرير أفقي على الجوال)
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { CalendarClock, FileChartColumn, FileSignature, FileText, Gift, Home, Layers, MessageSquare, Send, ShieldCheck } from "lucide-react";

type Labels = { home: string; transactions: string; invoices: string; licenses: string; request: string; booking: string; report: string; messages: string; agreements: string; referrals: string; aria: string };
const TABS = [
  { path: "", key: "home", Icon: Home },
  { path: "/transactions", key: "transactions", Icon: Layers },
  { path: "/invoices", key: "invoices", Icon: FileText },
  { path: "/agreements", key: "agreements", Icon: FileSignature },
  { path: "/licenses", key: "licenses", Icon: ShieldCheck },
  { path: "/request", key: "request", Icon: Send },
  { path: "/booking", key: "booking", Icon: CalendarClock },
  { path: "/report", key: "report", Icon: FileChartColumn },
  { path: "/messages", key: "messages", Icon: MessageSquare },
  { path: "/referrals", key: "referrals", Icon: Gift },
] as const;

export default function PortalNav({ token, unread, pending = 0, referrals = true, labels }: { token: string; unread: number; pending?: number; referrals?: boolean; labels: Labels }) {
  const pathname = usePathname();
  const ref = useRef<HTMLElement>(null);
  // على الجوال: إظهار التبويب الحالي إن كان خارج الشاشة
  useEffect(() => { ref.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [pathname]);
  const base = `/portal/${token}`;
  const active = (p: string) => (p === "" ? pathname === base : pathname.startsWith(base + p) || (p === "/transactions" && pathname.startsWith(`${base}/tx/`)));
  return (
    <nav ref={ref} aria-label={labels.aria} className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
      {TABS.filter((x) => referrals || x.path !== "/referrals").map(({ path, key, Icon }) => (
        <Link key={path} href={base + path} aria-current={active(path) ? "page" : undefined}
          className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition ${active(path) ? "bg-[#d4a548] text-[#0d1a3d]" : "text-white/85 hover:bg-white/10"}`}>
          <Icon size={16} aria-hidden="true" /> {labels[key]}
          {path === "/messages" && unread > 0 && <span className="rounded-full bg-rose-600 px-1.5 text-[11px] leading-5 text-white">{unread}</span>}
          {path === "/agreements" && pending > 0 && <span className="rounded-full bg-rose-600 px-1.5 text-[11px] leading-5 text-white">{pending}</span>}
        </Link>
      ))}
    </nav>
  );
}
