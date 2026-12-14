"use server";

// «متابعة المنتظرين»: فوزي يكتب في طلب واحد رسالة تذكير مختلفة لكل معاملة متوقفة بانتظار العميل.
// لا يُرسل للمساعد اسم العميل ولا رقمه: يُرسل عنوان المعاملة والخدمة وسبب الانتظار (بعد حذف الأرقام) ومدته فقط،
// والتحية واسم العميل ورابط واتساب تُركّب محلياً. الرسائل مسودات يراجعها الموظف قبل الإرسال.
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { fawziOnce, parseJsonReply, redactNumbers } from "@/lib/fawzi-run";
import { daysSince } from "@/lib/tx-workflow";
import { visibleTxWhere } from "@/lib/transactions";

const MAX = 20;

export async function draftFollowups(ids: string[]): Promise<{ messages?: Record<string, string>; error?: string; left?: number; logId?: string }> {
  const user = await requireSection("requests");
  const list = [...new Set(ids)].slice(0, MAX);
  if (!list.length) return { error: "لا توجد معاملات محددة" };
  const txs = await db.transaction.findMany({
    where: { AND: [visibleTxWhere(user), { id: { in: list }, waitingSince: { not: null }, confidential: false, stage: { kind: "OPEN" } }] },
    select: { id: true, title: true, waitingSince: true, waitingReason: true, stage: { select: { name: true } }, serviceType: { select: { name: true } } },
  });
  if (!txs.length) return { error: "لا توجد معاملات منتظرة يمكن إرسالها للمساعد (المعاملات السرية مستثناة)" };

  const rows = txs.map((t, i) =>
    `${i + 1}) المعاملة: ${redactNumbers(t.title)}${t.serviceType ? ` | الخدمة: ${t.serviceType.name}` : ""} | المرحلة: ${t.stage.name} | بانتظار العميل منذ ${daysSince(t.waitingSince!)} يوم | المطلوب من العميل: ${t.waitingReason ? redactNumbers(t.waitingReason) : "غير محدد"}`);
  const r = await fawziOnce(user, {
    mode: "followups",
    task: "مهمتك كتابة رسائل تذكير مهذبة للعملاء الذين ينتظر المكتب منهم شيئاً لإكمال معاملاتهم.",
    prompt: `<page>\n${rows.join("\n")}\n</page>\n\nاكتب لكل معاملة نص رسالة واتساب قصيرة (من 25 إلى 60 كلمة) تذكّر العميل بلطف بما هو مطلوب منه تحديداً، وتوضح أن المعاملة متوقفة على ذلك، وتعرض المساعدة. اجعل النبرة أكثر إلحاحاً قليلاً كلما طالت مدة الانتظار دون حدة. لا تكتب التحية ولا الختام ولا اسم العميل (تُضاف تلقائياً)، ولا تعد بمواعيد، ولا تخترع مطلوبات؛ وإن كان المطلوب «غير محدد» فاطلب منه التواصل لاستكمال المعاملة.\nأعد JSON فقط بالشكل: [{"n": 1, "message": "…"}]`,
    effort: "low",
    maxTokens: 400 + 220 * txs.length,
  });
  if (r.error) return { error: r.error, left: r.left };
  const arr = parseJsonReply<{ n: number; message: string }[]>(r.text ?? "");
  if (!Array.isArray(arr)) return { error: "لم يُفهم رد المساعد، حاول مرة أخرى", left: r.left };
  const messages: Record<string, string> = {};
  for (const m of arr) {
    const t = txs[Number(m?.n) - 1];
    if (t && typeof m.message === "string" && m.message.trim()) messages[t.id] = m.message.trim().slice(0, 1200);
  }
  return { messages, left: r.left, logId: r.logId };
}
