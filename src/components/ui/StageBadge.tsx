import type { StageKind } from "@prisma/client";
import { stageColor } from "@/lib/stage-colors";
import { stageIcon, stageTone } from "@/lib/stage-icons";

// شارة المرحلة بلونها (يُختار من الإعدادات ← القوائم والمراحل)
// داخل قسم المعاملات (.tx-zone) تتحول لشارة كحلية بلون معنى المرحلة وأيقونتها
export default function StageBadge({ name, kind, color }: { name: string; kind: StageKind; color?: string | null }) {
  const c = stageColor({ kind, color });
  const Icon = stageIcon({ kind, name });
  return (
    <span className="stage-badge inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs ring-1"
      style={{ background: c.soft, color: c.text, ["--tw-ring-color" as string]: c.ring, ["--st" as string]: stageTone({ kind, name }) ?? c.solid }}>
      {name}
      <Icon size={13} aria-hidden="true" className="stage-ic hidden" />
    </span>
  );
}
