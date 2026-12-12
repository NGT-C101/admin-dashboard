"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { getBoardSettings, newBoardToken, saveBoardSettings } from "@/lib/board";
import type { FormState } from "@/lib/forms";

// شاشة المكتب: إنشاء/تجديد/إيقاف الرابط وخياراته (مدير النظام)
export async function setBoardLink(fd: FormData) {
  await requireAdmin();
  const s = await getBoardSettings();
  const stop = fd.get("op") === "stop";
  await saveBoardSettings({ ...s, token: stop ? null : newBoardToken(), since: stop ? null : new Date().toISOString() });
  revalidatePath("/leaderboard");
}

export async function saveBoardOptions(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const s = await getBoardSettings();
  await saveBoardSettings({ ...s, showLeaderboard: fd.get("showLeaderboard") === "on", showDue: fd.get("showDue") === "on" });
  revalidatePath("/leaderboard");
  return { success: "حُفظت خيارات الشاشة" };
}
