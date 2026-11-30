// شارات الخطابات: اتجاه الخطاب (صادر عنابي ⬆ / وارد كحلي ⬇) وحالته — المعتمد والملغى بأسلوب «الختم»
import type { LetterDirection, LetterStatus } from "@prisma/client";
import { STATUS_LABELS, STATUS_STYLES } from "@/lib/letters";

export const DIRECTION_COLOR: Record<LetterDirection, string> = { OUTGOING: "#7d0000", INCOMING: "#1b2e5c" };

export function DirectionBadge({ direction }: { direction: LetterDirection }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: DIRECTION_COLOR[direction] }}>
      {direction === "OUTGOING" ? "⬆ صادر" : "⬇ وارد"}
    </span>
  );
}

export function LetterStatusBadge({ status }: { status: LetterStatus }) {
  if (status === "APPROVED" || status === "CANCELLED") {
    const c = status === "APPROVED" ? "#047857" : "#b91c1c";
    return (
      <span className={`inline-block whitespace-nowrap rounded-md border-2 px-2 py-0.5 text-xs font-extrabold tracking-wide ${status === "APPROVED" ? "-rotate-3" : "rotate-3"}`}
        style={{ borderColor: c, color: c, fontFamily: "var(--font-display)" }}>
        {STATUS_LABELS[status]}
      </span>
    );
  }
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs ring-1 ${STATUS_STYLES[status]}`}>{STATUS_LABELS[status]}</span>;
}
