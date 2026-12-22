// «يومك»: ملخص صغير لكل موظف أعلى الرئيسية — معاملاته المتأخرة وما موعده اليوم وغداً، وما ينتظر استلامه، ومهامه
import Link from "next/link";
import { AlarmClock, CalendarClock, CalendarDays, Inbox, ListChecks, Sparkles } from "lucide-react";
import { db } from "@/lib/db";
import { DAY_MS, riyadhToday } from "@/lib/time";
import { dueTaskCount } from "@/lib/task-center";
import { countText } from "@/lib/hr";

export default async function MyDay({ userId, canTx }: { userId: string; canTx: boolean }) {
  const start = riyadhToday();
  const dayStart = new Date(start.getTime() - 3 * 3600000); // منتصف ليل الرياض بتوقيت UTC
  const d1 = new Date(dayStart.getTime() + DAY_MS), d2 = new Date(dayStart.getTime() + 2 * DAY_MS);
  const mine = { assigneeId: userId, stage: { kind: "OPEN" as const }, waitingSince: null };
  const [late, today, tomorrow, awaiting, open, tasks] = await Promise.all([
    canTx ? db.transaction.count({ where: { ...mine, dueDate: { lt: dayStart } } }) : 0,
    canTx ? db.transaction.count({ where: { ...mine, dueDate: { gte: dayStart, lt: d1 } } }) : 0,
    canTx ? db.transaction.count({ where: { ...mine, dueDate: { gte: d1, lt: d2 } } }) : 0,
    canTx ? db.transaction.count({ where: { assigneeId: userId, acceptedAt: null, stage: { kind: "OPEN" } } }) : 0,
    canTx ? db.transaction.count({ where: { assigneeId: userId, stage: { kind: "OPEN" } } }) : 0,
    dueTaskCount(userId, start),
  ]);
  if (!open && !tasks) return null;

  const tx = (n: number) => countText(n, ["معاملة واحدة", "معاملتان", "معاملات", "معاملة"]);
  const items = [
    late > 0 && { tone: "late", Icon: AlarmClock, text: `${tx(late)} متأخرة`, href: "/requests/today" },
    today > 0 && { tone: "today", Icon: CalendarClock, text: `${tx(today)} موعدها اليوم`, href: "/requests/today" },
    tomorrow > 0 && { tone: "soon", Icon: CalendarDays, text: `${tx(tomorrow)} موعدها غداً`, href: "/requests/today" },
    awaiting > 0 && { tone: "info", Icon: Inbox, text: `${tx(awaiting)} بانتظار استلامك`, href: "/requests/today" },
    tasks > 0 && { tone: "info", Icon: ListChecks, text: `${countText(tasks, ["مهمة واحدة", "مهمتان", "مهام", "مهمة"])} مستحقة`, href: "/tasks" },
  ].filter(Boolean) as { tone: string; Icon: typeof AlarmClock; text: string; href: string }[];

  return (
    <section className="myday" aria-label="ملخص يومك">
      <span className="myday-title"><Sparkles size={16} aria-hidden="true" /> يومك</span>
      {items.length === 0
        ? <span className="myday-chip" data-tone="ok">لا شيء متأخر أو مستحق اليوم 👌 {open > 0 && `— لديك ${tx(open)} جارية`}</span>
        : items.map(({ tone, Icon, text, href }) => (
          <Link key={text} href={href} className="myday-chip" data-tone={tone}><Icon size={15} aria-hidden="true" /> {text}</Link>
        ))}
    </section>
  );
}
