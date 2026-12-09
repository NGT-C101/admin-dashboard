import "server-only";
import { type CurrentUser, can } from "./auth";
import { db } from "./db";

// يفتح الفعالية: العلاقات العامة، أو فريقها، أو من أُسندت إليه مهمة فيها
export async function canOpenEvent(user: CurrentUser, eventId: string) {
  if (can(user, "pr")) return true;
  const n = await db.prEvent.count({ where: { id: eventId, OR: [{ ownerId: user.id }, { team: { some: { userId: user.id } } }, { tasks: { some: { assigneeId: user.id } } }] } });
  return n > 0;
}

