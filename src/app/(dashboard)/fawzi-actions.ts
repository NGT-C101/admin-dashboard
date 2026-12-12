"use server";

// «اسأل فوزي» العام: محادثة من الزر العائم في كل صفحات المنصة.
// يعرف أقسام المنصة المتاحة للمستخدم فقط، ويقرأ المعاملة المفتوحة أمامه (بصلاحياته) — ولا يغيّر أي شيء.
import { can, canAccess, requireUser } from "@/lib/auth";
import { type FawziTurn, FAWZI_DAILY_LIMIT, aiEnabled, callFawzi } from "@/lib/ai";
import { db } from "@/lib/db";
import { FAWZI_RULES, fawziUsage, loadFawziTx, txContext } from "@/lib/fawzi";
import { formatDate } from "@/lib/format";
import { SECTIONS } from "@/lib/nav";
import { canSeeTx } from "@/lib/transactions";

const MAX_TURNS = 12; // آخر 12 رسالة تكفي للسياق وتضبط التكلفة
const MAX_USER_CHARS = 1500;
const MAX_ASSISTANT_CHARS = 4000;

type ChatResult = { text?: string; error?: string; left?: number };

export async function chatFawzi(history: FawziTurn[], path: string): Promise<ChatResult> {
  const user = await requireUser();
  if (!aiEnabled()) return { error: "المساعد الذكي غير مفعّل" };

  // تنظيف المحادثة القادمة من المتصفح: أدوار صحيحة ومتناوبة، تبدأ وتنتهي برسالة المستخدم، بأطوال محدودة
  if (!Array.isArray(history) || history.length === 0) return { error: "اكتب سؤالك أولاً" };
  let turns: FawziTurn[] = history.slice(-MAX_TURNS).flatMap((t) =>
    t && (t.role === "user" || t.role === "assistant") && typeof t.content === "string" && t.content.trim()
      ? [{ role: t.role, content: t.content.trim().slice(0, t.role === "user" ? MAX_USER_CHARS : MAX_ASSISTANT_CHARS) }]
      : [],
  );
  while (turns.length && turns[0].role !== "user") turns = turns.slice(1);
  if (!turns.length || turns[turns.length - 1].role !== "user") return { error: "اكتب سؤالك أولاً" };
  if (turns.some((t, i) => i > 0 && t.role === turns[i - 1].role)) return { error: "تعذّر قراءة المحادثة، ابدأ محادثة جديدة" };

  const { used } = await fawziUsage(user.id);
  if (used >= FAWZI_DAILY_LIMIT) return { error: `وصلت إلى الحد اليومي (${FAWZI_DAILY_LIMIT} طلباً). يتجدد غداً.`, left: 0 };

  // خريطة الأقسام المتاحة لهذا المستخدم فقط (ليدلّه على مكان الصفحات)
  const sections = SECTIONS.filter((s) => canAccess(user, s));
  const map = sections.map((s) => `• ${s.title} (/${s.slug}): ${s.subs.map((u) => `${u.title} (/${s.slug}/${u.slug})`).join("، ")}`).join("\n");

  // سياق الصفحة الحالية
  const cleanPath = String(path ?? "").split(/[?#]/)[0].slice(0, 200);
  const seg = cleanPath.split("/").filter(Boolean);
  const section = sections.find((s) => s.slug === seg[0]);
  const sub = section?.subs.find((u) => u.slug === seg[1]);
  let page = `المستخدم الآن في: ${section ? `${section.title}${sub ? ` ← ${sub.title}` : ""}` : seg.length ? cleanPath : "الرئيسية"}`;
  let txId: string | null = null;
  const m = cleanPath.match(/^\/requests\/all\/([a-z0-9]{10,40})$/);
  if (m && can(user, "requests", "VIEW")) {
    const tx = await loadFawziTx(m[1]);
    if (tx && canSeeTx(user, tx)) {
      if (tx.confidential) page += "\nالمعاملة المفتوحة أمامه سرية؛ لا تتوفر لك بياناتها، فاعتذر بلطف إن سأل عنها.";
      else { page += `\nالمعاملة المفتوحة أمامه الآن:\n${txContext(tx)}`; txId = tx.id; }
    }
  }

  const system = `أنت «فوزي»، المساعد الذكي داخل منصة الإدارة الداخلية لمكتب خدمات حكومية وتعقيب في المملكة العربية السعودية.
تساعد موظفي المكتب في عملهم اليومي: صياغة الرسائل والخطابات والردود على العملاء، شرح الإجراءات الحكومية بشكل عام، تنظيم المهام، الإجابة عن أسئلة الموارد البشرية والإدارة بشكل عام، وإرشادهم إلى مكان الصفحات في المنصة.
اسم المستخدم: ${user.name}. تاريخ اليوم: ${formatDate(new Date())}.
لا تملك صلاحية الاطلاع على بيانات المنصة (العملاء، الموظفين، الرواتب، المعاملات…) إلا ما يُرفق لك بين الوسمين <page> و</page>؛ فإن سُئلت عن بيانات غير مرفقة فقل إنك لا تراها وأرشد المستخدم إلى الصفحة المناسبة.
لا تستطيع تنفيذ أي إجراء في المنصة (إنشاء أو تعديل أو حذف أو إرسال)؛ أنت تقترح وتصيغ فقط، والموظف ينفّذ بنفسه.
عند الإرشاد إلى صفحة اذكر اسمها ومسارها كما في الخريطة أدناه حرفياً (مثل /requests/all) ليظهر للمستخدم رابطاً، ولا تخترع مسارات غير موجودة فيها.
خريطة الأقسام المتاحة لهذا المستخدم:
${map || "• لا توجد أقسام متاحة"}
• حسابي وتغيير كلمة المرور (/account)
<page>
${page}
</page>
${FAWZI_RULES}`;

  const r = await callFawzi(system, turns, { effort: "medium", maxTokens: 3000 });
  await db.txAiLog.create({
    data: { transactionId: txId, userId: user.id, mode: "chat", inputTokens: r.inputTokens ?? 0, outputTokens: r.outputTokens ?? 0, ok: r.ok },
  });
  const left = FAWZI_DAILY_LIMIT - used - 1;
  return r.ok ? { text: r.text, left } : { error: r.error, left };
}
