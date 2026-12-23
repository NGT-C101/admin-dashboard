"use server";

// تسهيلات الموظف: تابِع المعاملة، فكّرني، الملاحظة الخاصة
import { revalidatePath } from "next/cache";
import { can, requireUser, type CurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { txNumber } from "@/lib/format";
import { canSeeTx } from "@/lib/transactions";

type State = { error?: string; success?: string } | undefined;
const ID = /^c[a-z0-9]{20,30}$/;

async function target(user: CurrentUser, type: string, id: string) {
  if (!ID.test(id)) return null;
  if (type === "tx") {
    if (!can(user, "requests")) return null;
    const t = await db.transaction.findUnique({ where: { id }, select: { id: true, number: true, title: true, confidential: true, assigneeId: true, participants: { select: { userId: true } } } });
    return t && canSeeTx(user, t) ? { href: `/requests/all/${t.id}`, title: `${txNumber(t.number)} — ${t.title}` } : null;
  }
  if (type === "client") {
    if (!can(user, "clients") && !can(user, "requests")) return null;
    const c = await db.client.findUnique({ where: { id }, select: { id: true, name: true } });
    return c ? { href: `/clients/directory/${c.id}`, title: c.name } : null;
  }
  return null;
}

export async function toggleFollow(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  const t = await target(user, "tx", id);
  if (!t) return;
  const cur = await db.txFollower.findUnique({ where: { transactionId_userId: { transactionId: id, userId: user.id } } });
  if (cur) await db.txFollower.delete({ where: { id: cur.id } });
  else await db.txFollower.create({ data: { transactionId: id, userId: user.id } });
  revalidatePath(t.href);
}

// وقت الرياض (UTC+3) من «yyyy-mm-ddThh:mm»
const fromRiyadh = (v: string) => new Date(`${v}:00+03:00`);
function riyadhAt(daysAhead: number, hour: number) {
  const now = new Date(Date.now() + 3 * 3600_000);
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysAhead, hour - 3, 0));
  return d;
}

export async function addReminder(_p: State, fd: FormData): Promise<State> {
  const user = await requireUser();
  const t = await target(user, String(fd.get("type") ?? ""), String(fd.get("id") ?? ""));
  if (!t) return { error: "غير متاح" };
  const when = String(fd.get("when") ?? "");
  const at = when === "1h" ? new Date(Date.now() + 3600_000)
    : when === "3h" ? new Date(Date.now() + 3 * 3600_000)
    : when === "tomorrow" ? riyadhAt(1, 9)
    : when === "3d" ? riyadhAt(3, 9)
    : when === "week" ? riyadhAt(7, 9)
    : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(fd.get("at") ?? "")) ? fromRiyadh(String(fd.get("at"))) : null;
  if (!at || Number.isNaN(at.getTime())) return { error: "اختر موعد التذكير" };
  if (at.getTime() < Date.now() + 60_000) return { error: "اختر موعداً في المستقبل" };
  if (at.getTime() > Date.now() + 366 * 86400_000) return { error: "الموعد بعيد جداً" };
  const note = String(fd.get("note") ?? "").trim().slice(0, 200) || null;
  const open = await db.userReminder.count({ where: { userId: user.id, sentAt: null } });
  if (open >= 200) return { error: "لديك تذكيرات كثيرة قادمة — احذف بعضها أولاً" };
  await db.userReminder.create({ data: { userId: user.id, href: t.href, title: t.title.slice(0, 160), note, remindAt: at } });
  revalidatePath(t.href);
  const txt = new Intl.DateTimeFormat("ar-SA-u-nu-latn", { timeZone: "Asia/Riyadh", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(at);
  return { success: `سنذكّرك ${txt}` };
}

export async function cancelReminder(fd: FormData) {
  const user = await requireUser();
  const r = await db.userReminder.findUnique({ where: { id: String(fd.get("id") ?? "") } });
  if (!r || r.userId !== user.id) return;
  await db.userReminder.delete({ where: { id: r.id } });
  revalidatePath(r.href);
}

export async function savePrivateNote(_p: State, fd: FormData): Promise<State> {
  const user = await requireUser();
  const type = String(fd.get("type") ?? ""), id = String(fd.get("id") ?? "");
  const t = await target(user, type, id);
  if (!t) return { error: "غير متاح" };
  const body = String(fd.get("body") ?? "").trim().slice(0, 4000);
  const key = { userId_targetType_targetId: { userId: user.id, targetType: type, targetId: id } };
  if (!body) await db.privateNote.deleteMany({ where: { userId: user.id, targetType: type, targetId: id } });
  else await db.privateNote.upsert({ where: key, create: { userId: user.id, targetType: type, targetId: id, body }, update: { body } });
  revalidatePath(t.href);
  return { success: body ? "حُفظت ملاحظتك" : "حُذفت الملاحظة" };
}
