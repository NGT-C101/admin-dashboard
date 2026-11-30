import type { StageKind } from "@prisma/client";
import { stageColor } from "@/lib/stage-colors";

// شارة المرحلة بلونها (يُختار من الإعدادات ← القوائم والمراحل)
export default function StageBadge({ name, kind, color }: { name: string; kind: StageKind; color?: string | null }) {
  const c = stageColor({ kind, color });
  return (
    <span className="inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs ring-1" style={{ background: c.soft, color: c.text, ["--tw-ring-color" as string]: c.ring }}>
      {name}
    </span>
  );
}
