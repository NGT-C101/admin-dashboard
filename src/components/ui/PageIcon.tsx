"use client";

// أيقونة رأس الصفحة: أيقونة الصفحة الفرعية من القائمة (نفس أيقونات القائمة الجانبية)، وإلا أيقونة القسم
import { usePathname } from "next/navigation";
import {
  BookUser, Bot, Building2, ClipboardList, Clock, Fingerprint, FolderOpen, Handshake, History, LayoutDashboard, ListChecks,
  Megaphone, Search, Settings, Trophy, UserCircle, Users, Wallet, Bell, Crown, Layers, Network, type LucideIcon,
} from "lucide-react";
import { subIconOrNull } from "@/lib/nav-icons";

const TOP: Record<string, LucideIcon> = {
  employees: Users, attendance: Clock, clients: Handshake, requests: ClipboardList, "admin-affairs": FolderOpen,
  accounts: Wallet, pr: Megaphone, me: UserCircle, directory: BookUser, announcements: Megaphone, leaderboard: Trophy,
  notifications: Bell, search: Search, account: UserCircle, executive: Crown, "fawzi-guide": Bot, "": LayoutDashboard, sections: Layers, org: Network,
};
const SETTINGS: Record<string, LucideIcon> = { users: Settings, company: Building2, lists: ListChecks, fawzi: Bot, audit: History };

export default function PageIcon({ size = 28 }: { size?: number }) {
  const [, sec = "", sub = ""] = usePathname().split("/");
  let Icon: LucideIcon = TOP[sec] ?? LayoutDashboard;
  if (sec === "settings") Icon = SETTINGS[sub] ?? Settings;
  else if (sec === "attendance" && sub === "mine") Icon = Fingerprint;
  else if (sub) Icon = subIconOrNull(sec, sub) ?? Icon;
  return <Icon size={size} strokeWidth={1.6} aria-hidden="true" />;
}
