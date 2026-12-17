import "server-only";
// تذكير المراجعة الدورية: يوم حلول موعد مراجعة المقال يُبلَّغ كاتبه مرة واحدة (أو المحررون إن لم يعد الكاتب نشطاً)
import { db } from "./db";
import { kbNumber } from "./kb";
import { kbEditors } from "./kb-server";
import { notify } from "./notifications";
import { dateKey } from "./time";

export async function kbReviewReminders(today: Date, once: (key: string) => Promise<boolean>) {
  const due = await db.kbArticle.findMany({
    where: { status: "PUBLISHED", reviewDue: { lte: today } },
    select: { id: true, number: true, reviewDue: true, authorId: true, author: { select: { active: true } } }, take: 500,
  });
  let sent = 0;
  let editors: string[] | null = null;
  for (const a of due) {
    if (!(await once(`kb-review:${a.id}:${dateKey(a.reviewDue!)}`))) continue;
    const to = a.author.active ? [a.authorId] : (editors ??= await kbEditors());
    if (!to.length) continue;
    await notify({ to, kind: "KNOWLEDGE", href: `/kb/${a.id}`, title: `حان موعد مراجعة المقال ${kbNumber(a.number)} في قاعدة المعرفة` });
    sent++;
  }
  return sent;
}
