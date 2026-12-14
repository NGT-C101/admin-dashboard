"use server";

// «اسأل فوزي» في صفحة الشكوى: مسودة رد اعتذار ومعالجة للعميل، وتحليل سبب الشكوى وإجراءات منع تكرارها.
// فوزي يقترح فقط: الموظف يراجع الرد ويعدّله ويرسله بنفسه.
import { can, requireSection } from "@/lib/auth";
import { aiEnabled, callFawzi } from "@/lib/ai";
import { complaintCode, COMPLAINT_SEVERITY_LABELS, COMPLAINT_STATUS_LABELS } from "@/lib/client-service-labels";
import { db } from "@/lib/db";
import { FAWZI_RULES, clip, fawziUsage, loadFawziTx, txContext } from "@/lib/fawzi";
import { fawziIdentity } from "@/lib/fawzi-settings";
import { formatDate } from "@/lib/format";
import { canSeeTx } from "@/lib/transactions";
import { DAY_MS } from "@/lib/time";

export type ComplaintMode = "reply" | "cause";

export async function askFawziComplaint(id: string, mode: ComplaintMode): Promise<{ text?: string; error?: string; left?: number }> {
  const user = await requireSection("clients");
  if (!aiEnabled()) return { error: "المساعد الذكي غير مفعّل" };
  if (mode !== "reply" && mode !== "cause") return { error: "طلب غير صحيح" };
  const c = await db.clientComplaint.findUnique({
    where: { id: String(id) },
    include: { client: { select: { id: true, name: true, vip: true } }, assignee: { select: { name: true } } },
  });
  if (!c) return { error: "الشكوى غير موجودة" };

  const { text: identity, settings } = await fawziIdentity(user.name);
  if (!settings.enabled) return { error: "المساعد الذكي موقوف حالياً من مدير النظام" };
  const { used, budgetError } = await fawziUsage(user.id);
  if (budgetError) return { error: budgetError };
  if (used >= settings.dailyLimit) return { error: `وصلت إلى الحد اليومي (${settings.dailyLimit} طلباً). يتجدد غداً.` };

  const [company, history] = await Promise.all([
    c.companyId ? db.company.findUnique({ where: { id: c.companyId }, select: { name: true } }) : null,
    db.clientComplaint.findMany({
      where: { clientId: c.clientId, id: { not: c.id }, createdAt: { gte: new Date(Date.now() - 365 * DAY_MS) } },
      select: { subject: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 5,
    }),
  ]);
  // المعاملة المرتبطة: فقط إن كان المستخدم يراها وليست سرية
  let tx = "";
  if (c.transactionId && can(user, "requests", "VIEW")) {
    const t = await loadFawziTx(c.transactionId);
    if (t && canSeeTx(user, t) && !t.confidential) tx = `\nالمعاملة المرتبطة بالشكوى:\n${txContext(t)}`;
  }
  const L = [
    `الشكوى ${complaintCode(c.number)}: ${c.subject}`,
    c.details ? `التفاصيل: ${clip(c.details, 2000)}` : "",
    `العميل: ${c.client.name}${c.client.vip ? " (عميل مميز)" : ""}${company ? ` — المنشأة: ${company.name}` : ""}`,
    `الأهمية: ${COMPLAINT_SEVERITY_LABELS[c.severity]} — الحالة: ${COMPLAINT_STATUS_LABELS[c.status]}${c.channel ? ` — وردت عبر: ${c.channel}` : ""}`,
    `تاريخ التسجيل: ${formatDate(c.createdAt)}${c.dueAt ? ` — موعد الحل: ${formatDate(c.dueAt)}` : ""}`,
    c.resolution ? `ما تم لحلها حتى الآن: ${clip(c.resolution, 1500)}` : "لم يُسجَّل حل بعد.",
    history.length ? `شكاوى أخرى للعميل خلال سنة (${history.length}): ${history.map((h) => `«${h.subject}» (${formatDate(h.createdAt)}، ${COMPLAINT_STATUS_LABELS[h.status]})`).join("؛ ")}` : "لا شكاوى أخرى للعميل خلال سنة.",
  ].filter(Boolean).join("\n");

  const ask = mode === "reply"
    ? `اكتب مسودة رسالة من المكتب للعميل «${c.client.name}» رداً على شكواه: ابدأ بـ «السلام عليكم ورحمة الله وبركاته،»، ثم اعتذار صادق ومحدد دون مبالغة، ثم ما تم أو ما سيتم لمعالجتها (اعتماداً على البيانات فقط؛ إن لم يُسجَّل حل فاذكر أن الفريق يعمل عليها وسيتواصل معه دون وعد بموعد غير مذكور)، ثم شكر على ملاحظته. لا تذكر أسماء الموظفين ولا تفاصيل داخلية، ولا تُلقِ اللوم على العميل أو الجهة الحكومية. لا تزد على 110 كلمات. اكتب نص الرسالة فقط.`
    : `حلّل هذه الشكوى لمدير الخدمة: 1) السبب الجذري المرجّح (ما هو بيد المكتب وما هو خارجه)، 2) إجراءات تصحيحية فورية لإرضاء العميل، 3) إجراء وقائي يمنع تكرارها في الخدمة نفسها، 4) هل العميل معرض للفقد ولماذا (من تاريخ شكاواه وأهميته). كن مختصراً وعملياً، ولا تتهم شخصاً بالاسم.`;

  const r = await callFawzi(
    `أنت «فوزي»، المساعد الذكي لموظفي مكتب خدمات حكومية وتعقيب في المملكة العربية السعودية، تساعد في معالجة شكاوى العملاء باحترافية.\n${identity}\n${FAWZI_RULES}`,
    `<tx>\n${L}${tx}\n</tx>\n\n${ask}`,
    { effort: mode === "cause" ? "medium" : "low", maxTokens: mode === "reply" ? 1500 : 3000 },
  );
  await db.txAiLog.create({
    data: { transactionId: c.transactionId, userId: user.id, mode: `complaint-${mode}`, inputTokens: r.inputTokens ?? 0, outputTokens: r.outputTokens ?? 0, ok: r.ok },
  });
  const left = Math.max(0, settings.dailyLimit - used - 1);
  return r.ok ? { text: r.text, left } : { error: r.error, left };
}
