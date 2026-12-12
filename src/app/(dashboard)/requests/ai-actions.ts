"use server";

// «اسأل فوزي»: المساعد الذكي في صفحة المعاملة — تلخيص، مسودة رد للعميل، شرح ملاحظة الجهة، وسؤال حر.
// المساعد يقترح فقط: لا يغيّر شيئاً في المعاملة، والرد للعميل لا يُنشر إلا بعد مراجعة الموظف وتعديله.
import { revalidatePath } from "next/cache";
import { can, requireSection } from "@/lib/auth";
import { aiEnabled, callFawzi } from "@/lib/ai";
import { fawziIdentity } from "@/lib/fawzi-settings";
import { db } from "@/lib/db";
import { FAWZI_RULES, type FawziTx, fawziUsage, loadFawziTx, txContext, txTimeline } from "@/lib/fawzi";
import { txNumber } from "@/lib/format";
import { notify } from "@/lib/notifications";
import { canSeeTx, isParticipant } from "@/lib/transactions";
import { GOV_NOTE_KIND_LABELS } from "@/lib/tx-workflow";
import { FAWZI_DISCLOSURE, type FawziMode } from "@/lib/fawzi-labels";

type AskResult = { text?: string; error?: string; left?: number };

const MAX_QUESTION = 500;
const MAX_REPLY = 3000;

const SYSTEM_BASE = `أنت «فوزي»، المساعد الذكي لموظفي مكتب خدمات حكومية وتعقيب في المملكة العربية السعودية.
تساعد الموظف في متابعة معاملات العملاء لدى الجهات الحكومية، معتمداً فقط على بيانات المعاملة المرفقة بين الوسمين <tx> و</tx>.
لا تذكر أنك نموذج ذكاء اصطناعي ولا تتحدث عن نفسك إلا إذا سُئلت.
${FAWZI_RULES}`;

function prompt(mode: FawziMode, tx: FawziTx, extra: { govNoteId?: string; question?: string; timeline?: string | null }) {
  switch (mode) {
    case "summary":
      return `${txContext(tx)}\n\nلخّص هذه المعاملة لموظف يستلمها الآن في 5 إلى 8 نقاط: ما المطلوب، أين وصلت، ما الذي تم، ما العائق الحالي إن وُجد، والخطوة التالية المقترحة. ثم سطر أخير يبدأ بـ «تنبيه:» إن كان هناك تأخر أو ملاحظة جهة لم تُعالج، وإلا فلا تكتبه.`;
    case "reply":
      return `${txContext(tx)}\n\nاكتب مسودة رسالة قصيرة يرسلها المكتب للعميل «${tx.company.client.name}» يطمئنه فيها على حالة معاملته بصدق: أين وصلت، وما المطلوب منه إن وُجد، دون وعود بمواعيد غير مذكورة في البيانات ودون ذكر تفاصيل داخلية أو أسماء الموظفين أو التعليقات الداخلية. ابدأ بـ «السلام عليكم ورحمة الله وبركاته،» ولا تزد على 90 كلمة. اكتب نص الرسالة فقط.`;
    case "gov": {
      const n = tx.govNotes.find((g) => g.id === extra.govNoteId);
      if (!n) return null;
      return `${txContext(tx)}\n\nالجهة الحكومية سجّلت على هذه المعاملة: (${GOV_NOTE_KIND_LABELS[n.kind]}) «${n.reason}${n.details ? ` — ${n.details}` : ""}».\nاشرح للموظف باختصار: ماذا تعني هذه الملاحظة غالباً، ما المستندات أو التصحيحات المحتملة لمعالجتها، وخطوات مقترحة لإعادة التقديم. نبّه في النهاية إلى ضرورة التحقق من متطلبات الجهة الرسمية.`;
    }
    case "delay":
      return extra.timeline ? `${txContext(tx)}\n${extra.timeline}\n\nحلّل أسباب تأخر هذه المعاملة (أو بطئها) للموظف أو مديره، معتمداً على الأرقام المحسوبة في <timeline> كما هي دون إعادة حسابها:\n1) أين ضاع الوقت: المراحل الأطول وما تجاوز حدّه.\n2) الأسباب المرجّحة من السجل: انتظار العميل، ملاحظات الجهة، التأجيلات، إعادة العمل، تأخر الاستلام أو غياب المتابعة (فرّق بين ما هو بيد المكتب وما هو خارجه).\n3) ثلاث خطوات عملية لتسريعها الآن.\n4) درس واحد لتجنّب التأخير في المعاملات المشابهة.\nكن محدداً ومختصراً، ولا تتهم شخصاً بالاسم؛ تحدث عن العملية.` : null;
    case "ask":
      return extra.question ? `${txContext(tx)}\n\nسؤال الموظف عن هذه المعاملة: ${extra.question}` : null;
  }
}

export async function askFawzi(txId: string, mode: FawziMode, extra: { govNoteId?: string; question?: string } = {}): Promise<AskResult> {
  const user = await requireSection("requests");
  if (!aiEnabled()) return { error: "المساعد الذكي غير مفعّل" };
  if (!["summary", "reply", "gov", "ask", "delay"].includes(mode)) return { error: "طلب غير صحيح" };
  const question = extra.question?.trim().slice(0, MAX_QUESTION);
  if (mode === "ask" && !question) return { error: "اكتب سؤالك أولاً" };

  const tx = await loadFawziTx(String(txId));
  if (!tx || !canSeeTx(user, tx)) return { error: "المعاملة غير موجودة" };
  if (tx.confidential) return { error: "لا يُستخدم المساعد الذكي مع المعاملات السرية" };
  if (mode === "reply" && !can(user, "requests", "EDIT") && !isParticipant(user.id, tx)) return { error: "ليست لديك صلاحية مراسلة العميل في هذه المعاملة" };

  const { text: identity, settings } = await fawziIdentity(user.name);
  if (!settings.enabled) return { error: "المساعد الذكي موقوف حالياً من مدير النظام" };
  const { used } = await fawziUsage(user.id);
  if (used >= settings.dailyLimit) return { error: `وصلت إلى الحد اليومي (${settings.dailyLimit} طلباً). يتجدد غداً.` };

  const timeline = mode === "delay" ? await txTimeline(tx.id) : null;
  const p = prompt(mode, tx, { govNoteId: extra.govNoteId, question, timeline });
  if (!p) return { error: "الملاحظة غير موجودة" };
  const r = await callFawzi(`${SYSTEM_BASE}\n${identity}`, p, { effort: mode === "ask" || mode === "delay" ? "medium" : "low", maxTokens: mode === "reply" ? 1500 : 3000 });
  await db.txAiLog.create({
    data: { transactionId: tx.id, userId: user.id, mode, inputTokens: r.inputTokens ?? 0, outputTokens: r.outputTokens ?? 0, ok: r.ok },
  });
  const left = Math.max(0, settings.dailyLimit - used - 1);
  return r.ok ? { text: r.text, left } : { error: r.error, left };
}

/** نشر رد فوزي (بعد مراجعة الموظف وتعديله) كتعليق خارجي للعميل، مع إفصاح بالمساعدة الآلية */
export async function postFawziReply(txId: string, body: string): Promise<{ error?: string; success?: string }> {
  const user = await requireSection("requests");
  const note = String(body ?? "").trim();
  if (!note) return { error: "نص الرد فارغ" };
  if (note.length > MAX_REPLY) return { error: `الرد أطول من ${MAX_REPLY} حرف` };
  const tx = await db.transaction.findUnique({ where: { id: String(txId) }, include: { participants: { select: { userId: true } } } });
  if (!tx || !canSeeTx(user, tx)) return { error: "المعاملة غير موجودة" };
  if (!can(user, "requests", "EDIT") && !isParticipant(user.id, tx)) return { error: "ليست لديك صلاحية التعليق على هذه المعاملة" };
  const text = `${note}\n\n${FAWZI_DISCLOSURE}`;
  await db.transactionEvent.create({ data: { transactionId: tx.id, note: text, external: true, userId: user.id } });
  await notify({
    to: [tx.assigneeId, ...tx.participants.map((p) => p.userId)], actorId: user.id, kind: "TRANSACTION", href: `/requests/all/${tx.id}`,
    title: `تعليق خارجي جديد من ${user.name} على المعاملة ${txNumber(tx.number)}`, body: note,
  });
  revalidatePath(`/requests/all/${tx.id}`);
  return { success: "تم نشر الرد للعميل" };
}
