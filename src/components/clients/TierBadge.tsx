import type { ServiceTier } from "@prisma/client";
import { Crown } from "lucide-react";
import { TIER_LABELS, TIER_STYLES } from "@/lib/client-sla";

// شارة مستوى خدمة العميل (ذهبي/فضي/عادي)
export default function TierBadge({ tier, short }: { tier: ServiceTier; short?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${TIER_STYLES[tier]}`} title="مستوى الخدمة">
      {tier !== "STANDARD" && <Crown className="size-3" aria-hidden="true" />}
      {short ? TIER_LABELS[tier] : `مستوى ${TIER_LABELS[tier]}`}
    </span>
  );
}
