// شريط التنبيه المثبّت على العميل (تعليمات مهمة لكل من يتعامل معه)
import Link from "next/link";
import type { ClientAlertLevel } from "@prisma/client";
import { AlertOctagon, AlertTriangle, Info } from "lucide-react";
import { formatDate } from "@/lib/format";

const STYLE: Record<ClientAlertLevel, { box: string; icon: typeof Info; label: string }> = {
  INFO: { box: "border-sky-300 bg-sky-50 text-sky-900", icon: Info, label: "ملاحظة" },
  WARNING: { box: "border-amber-300 bg-amber-50 text-amber-900", icon: AlertTriangle, label: "تنبيه" },
  DANGER: { box: "border-rose-300 bg-rose-50 text-rose-900", icon: AlertOctagon, label: "تنبيه مهم" },
};
export const ALERT_LEVEL_LABELS = { INFO: "ملاحظة (أزرق)", WARNING: "تنبيه (أصفر)", DANGER: "تنبيه مهم (أحمر)" } as const;

export default function ClientAlertBanner({ client, showClient }: {
  client: { id: string; name: string; alertNote: string | null; alertLevel: ClientAlertLevel | null; alertUpdatedAt: Date | null }; showClient?: boolean;
}) {
  if (!client.alertNote) return null;
  const s = STYLE[client.alertLevel ?? "WARNING"];
  const Icon = s.icon;
  return (
    <div role="note" className={`flex items-start gap-3 rounded-2xl border-2 p-4 ${s.box}`}>
      <Icon size={22} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-bold">
          {s.label}{showClient && <> على العميل <Link href={`/clients/directory/${client.id}`} className="underline">{client.name}</Link></>}
          {client.alertUpdatedAt && <span className="font-normal opacity-70"> · {formatDate(client.alertUpdatedAt)}</span>}
        </div>
        <p className="whitespace-pre-line text-sm font-medium">{client.alertNote}</p>
      </div>
    </div>
  );
}
