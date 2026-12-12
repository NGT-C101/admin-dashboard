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
  const num = (k: string, min: number, max: number, def: number) => {
    const v = Number(String(fd.get(k) ?? "").trim());
    return Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : def;
  };
  const on = (k: string) => fd.get(k) === "on";
  await saveBoardSettings({
    ...s,
    showLeaderboard: on("showLeaderboard"), showDue: on("showDue"), showCollection: on("showCollection"), showPhotos: on("showPhotos"),
    showComments: on("showComments"), showOccasions: on("showOccasions"), showPrayer: on("showPrayer"),
    slideSeconds: num("slideSeconds", 5, 120, 15), monthlyTarget: num("monthlyTarget", 0, 100000, 0),
  });
  revalidatePath("/leaderboard");
  return { success: "حُفظت خيارات الشاشة" };
}
