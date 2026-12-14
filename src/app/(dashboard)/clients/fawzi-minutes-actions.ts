"use server";

// «اسأل فوزي» في تسجيل التواصل: تحويل ما كتبه الموظف أو قاله بصوته عن الاجتماع إلى محضر منظم
// (ملخص، حضور، ما نوقش، بنود عمل بمسؤول وموعد). فوزي يملأ الخانات فقط، والموظف يراجع ويحفظ بنفسه.
import { requireSection } from "@/lib/auth";
import { db } from "@/lib/db";
import { type FawziReply, fawziOnce, parseJsonReply, redactNumbers } from "@/lib/fawzi-run";
import { nameKey } from "@/lib/import-columns";
import { dateKey, riyadhToday } from "@/lib/time";

export type MinutesDraft = {
  summary: string;
  attendees: string;
  minutes: string;
  actions: { title: string; userId: string; due: string }[];
};

const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export async function organizeMinutes(input: { notes: string; clientId?: string }): Promise<FawziReply & { draft?: MinutesDraft }> {
  const user = await requireSection("clients", "EDIT");
  const notes = redactNumbers(String(input.notes ?? "").trim().slice(0, 6000));
  if (notes.length < 20) return { error: "اكتب أو سجّل ما دار في الاجتماع أولاً (جملتان على الأقل)" };
  const [client, users] = await Promise.all([
    input.clientId ? db.client.findUnique({ where: { id: String(input.clientId) }, select: { name: true } }) : null,
    db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const today = riyadhToday();
  const r = await fawziOnce(user, {
    mode: "minutes",
    task: "تنظّم ملاحظات الموظف عن اجتماع أو مكالمة مع عميل في محضر رسمي موجز.",
    prompt: `<page>\nالتاريخ اليوم: ${dateKey(today)} (${DAYS[today.getUTCDay()]})\n${client ? `العميل: ${client.name}\n` : ""}الموظف الذي يسجّل: ${user.name}\nموظفو المكتب: ${users.map((u) => u.name).join("، ")}\n\nملاحظات الموظف عن الاجتماع (قد تكون مكتوبة بالعامية أو من التسجيل الصوتي):\n${notes}\n</page>\n\nأجب بصيغة JSON فقط بهذا الشكل:\n{"summary": "ملخص في جملة أو جملتين بالفصحى", "attendees": "الحضور كما ذُكروا، أو نص فارغ", "minutes": "ما نوقش وما اتُّفق عليه في نقاط قصيرة تبدأ كل منها بـ •", "actions": [{"title": "المطلوب", "owner": "اسم موظف المكتب المسؤول كما في القائمة أو نص فارغ", "due": "YYYY-MM-DD أو نص فارغ"}]}\nبحد أقصى 4 بنود عمل، فقط ما اتُّفق عليه فعلاً. احسب المواعيد النسبية (بكرة، الأسبوع الجاي، الخميس) من تاريخ اليوم. لا تخترع ما لم يُذكر.`,
    maxTokens: 2500,
  });
  if (!r.text) return r;
  type Raw = { summary?: string; attendees?: string; minutes?: string; actions?: { title?: string; owner?: string; due?: string }[] };
  const j = parseJsonReply<Raw>(r.text);
  if (!j) return { ...r, text: undefined, error: "لم يتمكن فوزي من تنظيم المحضر، حاول مرة أخرى" };
  const byName = new Map(users.map((u) => [nameKey(u.name), u.id]));
  const draft: MinutesDraft = {
    summary: String(j.summary ?? "").slice(0, 1000),
    attendees: String(j.attendees ?? "").slice(0, 500),
    minutes: String(j.minutes ?? "").slice(0, 5000),
    actions: (Array.isArray(j.actions) ? j.actions : []).slice(0, 4).flatMap((a) => {
      const title = String(a?.title ?? "").trim().slice(0, 300);
      if (!title) return [];
      const due = /^\d{4}-\d{2}-\d{2}$/.test(String(a?.due ?? "")) ? String(a!.due) : "";
      return [{ title, userId: byName.get(nameKey(String(a?.owner ?? ""))) ?? "", due }];
    }),
  };
  return { ...r, draft };
}
