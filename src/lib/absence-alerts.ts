// معاملات الموظفين الغائبين اليوم: الجارية التي موعدها اليوم أو غداً أو تأخرت، مع البديل المقترح من التوزيع التلقائي
// تظهر في «يومي» لمديرهم المباشر ولمن يدير المعاملات، ويُرسل لهم إشعار واحد يومياً
import "server-only";
import { pickBest } from "@/lib/assign";
import { can, type CurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDate, txNumber } from "@/lib/format";
import { sectionUsers, notify } from "@/lib/notifications";
import { absentEmployeeIds } from "@/lib/presence";
import { DAY_MS, dateKey, riyadhToday } from "@/lib/time";

export type AbsentTx = {
  id: string; number: number; title: string; dueDate: Date | null;
  assignee: { id: string; name: string }; managerUserId: string | null; substitute: string | null;
};

export async function absentTransactions(): Promise<AbsentTx[]> {
  const users = await db.user.findMany({
    where: { active: true, employee: { isNot: null } },
    select: { id: true, name: true, employee: { select: { id: true, hireDate: true, manager: { select: { userId: true } } } } },
  });
  const absent = await absentEmployeeIds(users.map((u) => u.employee!));
  const away = users.filter((u) => absent.has(u.employee!.id));
  if (!away.length) return [];
  const tomorrow = new Date(riyadhToday().getTime() + DAY_MS);
  const txs = await db.transaction.findMany({
    where: { assigneeId: { in: away.map((u) => u.id) }, stage: { kind: "OPEN" }, waitingSince: null, dueDate: { lte: tomorrow } },
    orderBy: { dueDate: "asc" }, take: 60,
    select: { id: true, number: true, title: true, dueDate: true, assigneeId: true, serviceTypeId: true },
  });
  const subs = new Map<string, string | null>();
  for (const st of new Set(txs.map((t) => t.serviceTypeId ?? ""))) subs.set(st, (await pickBest(db, st || null))?.name ?? null);
  return txs.map((t) => {
    const u = away.find((x) => x.id === t.assigneeId)!;
    const sub = subs.get(t.serviceTypeId ?? "") ?? null;
    return { id: t.id, number: t.number, title: t.title, dueDate: t.dueDate, assignee: { id: u.id, name: u.name },
      managerUserId: u.employee!.manager?.userId ?? null, substitute: sub && sub !== u.name ? sub : null };
  });
}

/** ما يخص هذا المستخدم: مدير مباشر للغائب، أو يدير المعاملات */
export function absentFor(user: CurrentUser, list: AbsentTx[]) {
  const all = can(user, "requests", "MANAGE");
  return list.filter((t) => t.assignee.id !== user.id && (all || t.managerUserId === user.id));
}

export const absentLine = (t: AbsentTx) =>
  `${t.assignee.name} غائب اليوم — ${t.dueDate ? `الموعد ${formatDate(t.dueDate)}` : "بلا موعد"}${t.substitute ? ` — البديل المقترح: ${t.substitute}` : ""}`;

/** إشعار يومي واحد لكل مدير (يُستدعى من المؤقت كل 10 دقائق ولا يرسل إلا بعد اكتمال شرط الغياب) */
export async function absenceAlerts(once: (key: string) => Promise<boolean>) {
  const list = await absentTransactions();
  if (!list.length) return 0;
  const managers = await sectionUsers("requests", "MANAGE");
  const byUser = new Map<string, AbsentTx[]>();
  for (const t of list) for (const u of new Set([...managers, t.managerUserId].filter((x): x is string => !!x && x !== t.assignee.id))) byUser.set(u, [...(byUser.get(u) ?? []), t]);
  const day = dateKey(riyadhToday());
  let sent = 0;
  for (const [userId, items] of byUser) {
    if (!(await once(`absent-tx:${day}:${userId}`))) continue;
    const names = [...new Set(items.map((t) => t.assignee.name))];
    await notify({
      to: [userId], kind: "TRANSACTION", href: "/requests/today",
      title: `${items.length === 1 ? "معاملة" : `${items.length} معاملات`} قريبة الموعد لموظف غائب اليوم (${names.slice(0, 2).join("، ")}${names.length > 2 ? "…" : ""})`,
      body: items.slice(0, 3).map((t) => `• ${txNumber(t.number)} — ${t.title}${t.substitute ? ` (البديل المقترح: ${t.substitute})` : ""}`).join("\n"),
    });
    sent++;
  }
  return sent;
}
