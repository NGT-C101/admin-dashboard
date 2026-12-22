import { formatDate } from "@/lib/format";
import { dueDays, dueLabel, dueTone } from "@/lib/due";

// تاريخ الموعد بنقطة يتدرج لونها حسب الأيام المتبقية، والتلميح يقول «باقٍ ٣ أيام» أو «متأخر يومان»
export default function DueDate({ date, open = true, className = "" }: { date: Date | null | undefined; open?: boolean; className?: string }) {
  if (!date) return <>—</>;
  if (!open) return <>{formatDate(date)}</>;
  const days = dueDays(date);
  const label = dueLabel(days);
  return (
    <span className={`due-tag ${className}`} data-due={dueTone(days)} title={label}>
      {formatDate(date)}
      <span className="sr-only"> ({label})</span>
    </span>
  );
}
