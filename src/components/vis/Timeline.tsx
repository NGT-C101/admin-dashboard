// سجل المعاملة كخط زمني رأسي: أيقونة لكل نوع حدث، وفاصل لكل يوم («اليوم»، «أمس»، أو التاريخ)
import {
  AlertTriangle, ArrowLeftRight, CalendarClock, ExternalLink, Flag, Handshake, Hourglass, Landmark, MessageCircle, MessageSquare,
  PackageCheck, Paperclip, Share2, Star, UserPlus, type LucideIcon,
} from "lucide-react";
import type { TxEventType } from "@prisma/client";

const ICONS: Record<TxEventType, LucideIcon> = {
  NOTE: MessageSquare, ASSIGN: UserPlus, ACCEPT: Handshake, EXTENSION: CalendarClock, WARNING: AlertTriangle, DELIVERY: PackageCheck,
  SHARE: Share2, EXTERNAL: ExternalLink, RATING: Star, WAITING: Hourglass, GOV_NOTE: Landmark, HANDOFF: ArrowLeftRight,
};

export function TimelineIcon({ type, external, stage, files, color }: { type: TxEventType; external: boolean; stage: boolean; files: boolean; color: string }) {
  const Icon = type === "NOTE" ? (external ? MessageCircle : stage ? Flag : files ? Paperclip : MessageSquare) : ICONS[type];
  return (
    <span className="tl-ic" style={{ background: color }} aria-hidden="true">
      <Icon size={14} strokeWidth={2.2} />
    </span>
  );
}

const keyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" });
const longFmt = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { timeZone: "Asia/Riyadh", weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const timelineDayKey = (d: Date) => keyFmt.format(d);

export function TimelineDay({ date }: { date: Date }) {
  const k = timelineDayKey(date);
  const today = timelineDayKey(new Date());
  const yesterday = timelineDayKey(new Date(Date.now() - 86_400_000));
  const label = k === today ? "اليوم" : k === yesterday ? "أمس" : longFmt.format(date);
  return <li className="tl-day" aria-hidden={false}><span>{label}</span></li>;
}
