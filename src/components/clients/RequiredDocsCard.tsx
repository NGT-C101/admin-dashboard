// جاهزية مستندات خدمة لشركة: المتوفر والناقص والمنتهي + طلب الناقص عبر واتساب
import Link from "next/link";
import { MessageCircle } from "lucide-react";
import Badge from "@/components/ui/Badge";
import { docReadiness } from "@/lib/client-service";
import { DOC_STATE_LABELS, DOC_STATE_STYLES } from "@/lib/client-service-labels";
import { formatDate } from "@/lib/format";
import type { DocType } from "@prisma/client";

export default async function RequiredDocsCard({ companyId, clientId, serviceId, serviceName, required, canRequest, compact }: {
  companyId: string; clientId: string; serviceId: string; serviceName: string; required: DocType[]; canRequest: boolean; compact?: boolean;
}) {
  const items = await docReadiness(companyId, required);
  if (!items.length) return null;
  const missing = items.filter((x) => x.state !== "ok").length;
  return (
    <div className={compact ? "space-y-3" : "card space-y-3 p-5"}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">المستندات المطلوبة{compact ? ` لخدمة «${serviceName}»` : ""}</h2>
        <Badge className={missing ? DOC_STATE_STYLES.missing : DOC_STATE_STYLES.ok}>{missing ? `${missing} ناقص` : "مكتملة"}</Badge>
      </div>
      <ul className="space-y-1.5 text-sm">
        {items.map((x) => (
          <li key={x.type} className="flex flex-wrap items-center gap-2">
            <Badge className={DOC_STATE_STYLES[x.state]}>{DOC_STATE_LABELS[x.state]}</Badge>
            <span>{x.label}</span>
            {x.expiresAt && <span className="text-xs text-neutral-500">{x.state === "expired" ? "انتهى" : "ينتهي"} {formatDate(x.expiresAt)}</span>}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {missing > 0 && canRequest && (
          <a href={`/clients/messages/send?${new URLSearchParams({ kind: "docs", c: clientId, co: companyId, s: serviceId })}`} target="_blank" rel="noopener" className="btn-secondary !px-3 !py-1.5 !text-xs">
            <MessageCircle size={14} /> طلب الناقص عبر واتساب
          </a>
        )}
        <Link href={`/clients/companies/${companyId}?tab=documents`} className="link text-xs">مستندات الشركة</Link>
      </div>
    </div>
  );
}
