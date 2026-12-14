"use server";

// «اسأل فوزي» في المراسلات: كتابة نص الخطاب الصادر، واقتراح إحالة الخطاب الوارد.
// فوزي يقترح فقط: الخطاب الصادر يمر بالمراجعة والاعتماد كالمعتاد، والإحالة يعتمدها الموظف بنفسه.
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { clip } from "@/lib/fawzi";
import { type FawziReply, fawziOnce, parseJsonReply, redactNumbers } from "@/lib/fawzi-run";
import { SECTION } from "@/lib/letters";

export async function draftLetterBody(input: { party: string; subject: string; points: string; clientId?: string; current?: string }): Promise<FawziReply> {
  const user = await requireSection(SECTION, "EDIT");
  const party = String(input.party ?? "").trim().slice(0, 200);
  const subject = String(input.subject ?? "").trim().slice(0, 300);
  const points = redactNumbers(String(input.points ?? "").trim().slice(0, 2000));
  const current = redactNumbers(String(input.current ?? "").trim().slice(0, 4000));
  if (!party || !subject) return { error: "اكتب الجهة الموجّه إليها الخطاب وموضوعه أولاً" };
  const client = input.clientId ? await db.client.findUnique({ where: { id: String(input.clientId) }, select: { name: true } }) : null;

  const L = [
    `الجهة الموجّه إليها الخطاب: ${party}`,
    `الموضوع: ${subject}`,
    client ? `الخطاب بشأن العميل: ${client.name}` : "",
    points ? `النقاط المطلوبة في الخطاب (من الموظف):\n${points}` : "",
    current ? `النص الحالي (حسّنه ولا تغيّر معناه):\n${clip(current, 4000)}` : "",
  ].filter(Boolean).join("\n");
  return fawziOnce(user, {
    mode: "letter",
    task: "تكتب الخطابات الرسمية الصادرة من المكتب إلى الجهات الحكومية والشركات بالأسلوب الإداري السعودي المعتاد.",
    prompt: `<page>\n${L}\n</page>\n\nاكتب نص الخطاب فقط (بدون الترويسة والتاريخ والرقم، فالمنصة تضيفها): ابدأ بـ «السلام عليكم ورحمة الله وبركاته، وبعد:» ثم مقدمة موجزة تذكر الموضوع، ثم فقرات الطلب أو الإفادة بوضوح وتهذيب، ثم الختام «وتقبلوا خالص التحية والتقدير،». لا تخترع أرقام سجلات أو هويات أو تواريخ أو مبالغ؛ ضع مكان أي معلومة لازمة غير مذكورة خانة بين قوسين مثل [رقم السجل التجاري]. لا تزد على 220 كلمة.`,
    maxTokens: 2000,
  });
}

export type IncomingSuggestion = { assigneeId: string | null; assigneeName: string | null; action: string; urgency: string; reason: string };

export async function suggestIncomingRouting(letterId: string): Promise<FawziReply & { suggestion?: IncomingSuggestion }> {
  const user = await requireSection(SECTION, "EDIT");
  const l = await db.letter.findUnique({ where: { id: String(letterId) }, include: { client: { select: { name: true } } } });
  if (!l || l.direction !== "INCOMING") return { error: "الخطاب غير موجود" };
  // الموظفون المتاحون للإحالة: الاسم والمسمى والإدارة فقط
  const users = await db.user.findMany({
    where: { active: true },
    select: { id: true, name: true, employee: { select: { jobTitle: true, orgDepartment: true } } },
    orderBy: { name: "asc" },
  });
  const staff = users.map((u, i) => `${i + 1}. ${u.name}${u.employee ? ` — ${u.employee.jobTitle}${u.employee.orgDepartment ? ` (${u.employee.orgDepartment})` : ""}` : ""}`).join("\n");
  const L = [
    `الجهة المرسلة: ${l.party}`,
    `الموضوع: ${l.subject}`,
    l.client ? `العميل المرتبط: ${l.client.name}` : "",
    l.body ? `ملخص الخطاب: ${redactNumbers(clip(l.body, 2500))}` : "لا يوجد ملخص مكتوب للخطاب.",
  ].filter(Boolean).join("\n");
  const r = await fawziOnce(user, {
    mode: "letter-route",
    task: "تساعد في فرز الخطابات الواردة: من يتولاها وما المطلوب ومدى الاستعجال.",
    prompt: `<page>\n${L}\n</page>\n\nالموظفون المتاحون:\n${staff}\n\nأجب بصيغة JSON فقط بهذا الشكل: {"staff": رقم الموظف الأنسب من القائمة أو null إن لم يتضح, "action": "المطلوب عمله باختصار (جملة أو جملتان)", "urgency": "عاجل" أو "عادي", "reason": "سبب اختيار الموظف في جملة"}. اختر حسب المسمى والإدارة وطبيعة الخطاب.`,
    maxTokens: 800,
  });
  if (!r.text) return r;
  const j = parseJsonReply<{ staff?: number | null; action?: string; urgency?: string; reason?: string }>(r.text);
  if (!j) return { ...r, text: undefined, error: "لم يتمكن فوزي من صياغة اقتراح واضح، حاول مرة أخرى" };
  const u = typeof j.staff === "number" ? users[j.staff - 1] : undefined;
  return {
    ...r,
    suggestion: { assigneeId: u?.id ?? null, assigneeName: u?.name ?? null, action: String(j.action ?? ""), urgency: String(j.urgency ?? ""), reason: String(j.reason ?? "") },
  };
}
