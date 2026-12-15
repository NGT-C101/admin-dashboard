import {
  Building2, ClipboardList, Cpu, Crown, FolderOpen, Headset, Megaphone, MessagesSquare, Scale, Target, Users, Wallet, type LucideIcon,
} from "lucide-react";

// أيقونة القسم الإداري من مفتاحها المحفوظ (lib/org)
const MAP: Record<string, LucideIcon> = {
  headset: Headset, wallet: Wallet, target: Target, megaphone: Megaphone, crown: Crown, users: Users,
  messages: MessagesSquare, clipboard: ClipboardList, folder: FolderOpen, building: Building2, scale: Scale, cpu: Cpu,
};
export const orgIcon = (key: string): LucideIcon => MAP[key] ?? Building2;
