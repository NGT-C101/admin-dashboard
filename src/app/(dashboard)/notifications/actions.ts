"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

// تعليم إشعار واحد كمقروء (لصاحبه فقط)
export async function markNotificationRead(id: string) {
  const user = await requireUser({ allowPasswordChange: true });
  await db.notification.updateMany({ where: { id, userId: user.id, readAt: null }, data: { readAt: new Date() } });
}

// تعليم كل إشعارات المستخدم كمقروءة
export async function markAllNotificationsRead() {
  const user = await requireUser({ allowPasswordChange: true });
  await db.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
  revalidatePath("/notifications");
}
