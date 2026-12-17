import "server-only";
// تذكيرات مركز المهام: صباح يوم الاستحقاق للمكلّف، وعند التأخر للمكلّف ومن أسندها
import { db } from "./db";
import { notify } from "./notifications";
import { taskNumber } from "./tasks";
import { dateKey } from "./time";

export async function taskReminders(today: Date, once: (key: string) => Promise<boolean>) {
  let sent = 0;
  const due = await db.task.findMany({ where: { status: "OPEN", dueAt: { lte: today } }, select: { id: true, number: true, title: true, dueAt: true, assigneeId: true, createdById: true }, take: 2000 });
  for (const t of due) {
    const d = dateKey(t.dueAt!);
    if (t.dueAt!.getTime() === today.getTime()) {
      if (!(await once(`task-due:${t.id}:${d}`))) continue;
      await notify({ to: [t.assigneeId], kind: "TASK", href: `/tasks/${t.id}`, title: `مهمة مستحقة اليوم: ${t.title}`, body: taskNumber(t.number) });
    } else {
      if (!(await once(`task-late:${t.id}:${d}`))) continue;
      await notify({ to: [...new Set([t.assigneeId, t.createdById])], kind: "TASK", href: `/tasks/${t.id}`, title: `مهمة متأخرة: ${t.title}`, body: `${taskNumber(t.number)} · كان موعدها ${d}` });
    }
    sent++;
  }
  return sent;
}
