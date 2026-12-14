// «اسأل فوزي»: طلب واحد من أي صفحة (خطاب، ملخص عميل، محضر، …) بنفس الضوابط:
// تشغيل/إيقاف المدير، الحد اليومي لكل موظف، تسجيل الاستخدام، وحذف الأرقام الحساسة قبل الإرسال.
import "server-only";
import { aiEnabled, callFawzi } from "@/lib/ai";
import type { CurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { FAWZI_RULES, fawziUsage, redactNumbers } from "@/lib/fawzi";
import { fawziIdentity } from "@/lib/fawzi-settings";

export type FawziReply = { text?: string; error?: string; left?: number; logId?: string };

export { redactNumbers } from "@/lib/fawzi";

/** شخصية فوزي العامة + مهمة الصفحة + هوية المكتب + القواعد الثابتة */
export const fawziSystem = (task: string, identity: string) =>
  `أنت «فوزي»، المساعد الذكي لموظفي مكتب خدمات حكومية وتعقيب واستشارات إدارية في المملكة العربية السعودية. ${task}\n${identity}\n${FAWZI_RULES}`;

export async function fawziOnce(user: CurrentUser, o: {
  mode: string; // يُسجَّل في سجل الاستخدام (letter, client-brief, minutes, …)
  task: string; // وصف مهمة فوزي في هذه الصفحة (جزء من تعليمات النظام)
  prompt: string; // البيانات + الطلب
  effort?: "low" | "medium";
  maxTokens?: number;
  transactionId?: string | null;
}): Promise<FawziReply> {
  if (!aiEnabled()) return { error: "المساعد الذكي غير مفعّل على هذا الخادم" };
  const { text: identity, settings } = await fawziIdentity(user.name);
  if (!settings.enabled) return { error: "المساعد الذكي موقوف حالياً من مدير النظام" };
  const { used, budgetError } = await fawziUsage(user.id);
  if (budgetError) return { error: budgetError };
  if (used >= settings.dailyLimit) return { error: `وصلت إلى الحد اليومي (${settings.dailyLimit} طلباً). يتجدد غداً.`, left: 0 };

  const r = await callFawzi(fawziSystem(o.task, identity), redactNumbers(o.prompt), { effort: o.effort ?? "low", maxTokens: o.maxTokens ?? 3000 });
  const log = await db.txAiLog.create({
    data: { transactionId: o.transactionId ?? null, userId: user.id, mode: o.mode, inputTokens: r.inputTokens ?? 0, outputTokens: r.outputTokens ?? 0, ok: r.ok },
  });
  const left = Math.max(0, settings.dailyLimit - used - 1);
  return r.ok ? { text: r.text, left, logId: log.id } : { error: r.error, left };
}

/** قراءة رد مطلوب بصيغة JSON (قد يحيطه فوزي بنص أو بعلامات ```) */
export function parseJsonReply<T>(text: string): T | null {
  const m = text.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!m) return null;
  try { return JSON.parse(m[0]) as T; } catch { return null; }
}
